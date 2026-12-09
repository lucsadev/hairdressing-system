import { client } from './client'

const COOKIE_NAME = 'supabase-token'
const CREDENTIALS_KEY = 'krear_auth_credentials'

let sessionToken: string | null = null
let refreshToken: string | null = null

export const getSessionToken = () => sessionToken

// Cookie readable by proxy.ts on the server (access token only — the refresh
// token is kept in memory / sessionStorage and is not sent on every request).
export const setAuthCookie = (token: string | null) => {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  if (token) {
    const value = encodeURIComponent(JSON.stringify({ access: token }))
    document.cookie = `${COOKIE_NAME}=${value}; path=/; max-age=86400; SameSite=Strict${secure}`
  } else {
    document.cookie = `${COOKIE_NAME}=; path=/; max-age=0${secure}`
  }
}

// In-memory fallback for when localStorage is unavailable (private mode,
// quota exceeded, SecurityError) — mirrors the legacy facade.
let storedCredentials: { email: string; password: string } | null = null

// Load credentials from localStorage on module init
if (typeof window !== 'undefined') {
  try {
    const saved = localStorage.getItem(CREDENTIALS_KEY)
    if (saved) storedCredentials = JSON.parse(saved) as { email: string; password: string }
  } catch (err) {
    console.error('Failed to load stored credentials:', err)
  }
}

// Store for email/password to re-authenticate silently when the session ends.
export const storeCredentials = (email: string, password: string) => {
  storedCredentials = { email, password }
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CREDENTIALS_KEY, JSON.stringify({ email, password }))
  } catch (err) {
    console.error('Failed to save credentials:', err)
  }
}

export const clearCredentials = () => {
  storedCredentials = null
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(CREDENTIALS_KEY)
  } catch (err) {
    console.error('Failed to clear credentials:', err)
  }
}

export const hasStoredCredentials = (): boolean => {
  if (storedCredentials !== null) return true
  if (typeof localStorage === 'undefined') return false
  try {
    return !!localStorage.getItem(CREDENTIALS_KEY)
  } catch (err) {
    console.error('Failed to read stored credentials:', err)
    return false
  }
}

const getStoredCredentials = (): { email: string; password: string } | null => {
  if (storedCredentials) return storedCredentials
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(CREDENTIALS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { email: string; password: string }
    storedCredentials = parsed
    return parsed
  } catch (err) {
    console.error('Failed to load stored credentials:', err)
    return null
  }
}

// Activate an existing token on the client (used by the auth store right after
// sign-in, and by the silent re-auth flow).
export const setSessionToken = (token: string | null, refresh?: string | null) => {
  sessionToken = token
  if (refresh !== undefined) refreshToken = refresh
  setAuthCookie(token)
  const access = token
  const refreshToUse = refreshToken
  if (access && refreshToUse) {
    // Skip the redundant setSession round-trip when the shared client already
    // established this exact session (signInWithPassword/signUp just ran).
    void (async () => {
      try {
        const { data } = await client.auth.getSession()
        if (data.session?.access_token === access) return
      } catch {
        // No usable session on the client — fall through to setSession.
      }
      try {
        await client.auth.setSession({ access_token: access, refresh_token: refreshToUse })
      } catch (err) {
        console.error('Failed to set session on shared client:', err)
      }
    })()
  }
}

export const reauthenticate = async (): Promise<boolean> => {
  const creds = getStoredCredentials()
  if (!creds) return false

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: creds.email,
      password: creds.password
    })

    if (!error && data?.session) {
      setSessionToken(data.session.access_token, data.session.refresh_token)
      return true
    }

    console.error('Silent re-auth failed:', error)
    clearCredentials()
    return false
  } catch (err) {
    console.error('Silent re-auth failed:', err)
    clearCredentials()
    return false
  }
}

export const getClient = () => client

type AuthUser = { id: string; email?: string; email_confirmed_at?: string | null }

interface AuthResponse {
  data: { user?: AuthUser | null; accessToken?: string | null; session?: unknown }
  error: Error | null
}

const toError = (err: unknown, fallback: string): Error =>
  err instanceof Error && err.message ? err : new Error(fallback)

// Auth facade: mirrors the shape the app's stores expect
// ({ data: { user }, error }, { data: { user, accessToken }, error }).
export const auth = {
  signUp: async ({ email, password }: { email: string; password: string }): Promise<AuthResponse> => {
    try {
      const { data, error } = await client.auth.signUp({ email, password })
      if (error) return { data: {}, error: new Error(error.message) }
      const accessToken = data.session?.access_token ?? null
      // signUp never adopts the session — callers decide (register flow already does it in authStore).
      return { data: { user: data.user ?? undefined, accessToken }, error: null }
    } catch (err) {
      return { data: {}, error: toError(err, 'Signup failed') }
    }
  },

  signInWithPassword: async ({ email, password }: { email: string; password: string }): Promise<AuthResponse> => {
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password })
      if (error) return { data: {}, error: new Error(error.message) }
      const accessToken = data.session?.access_token ?? null
      if (accessToken) setSessionToken(accessToken, data.session?.refresh_token)
      return { data: { user: data.user ?? undefined, accessToken }, error: null }
    } catch (err) {
      return { data: {}, error: toError(err, 'Signin failed') }
    }
  },

  signOut: async (): Promise<void> => {
    try {
      await client.auth.signOut()
    } finally {
      sessionToken = null
      refreshToken = null
      setAuthCookie(null)
    }
  },

  getCurrentUser: async (): Promise<{ data: { user?: AuthUser | null }; error: Error | null }> => {
    try {
      const { data, error } = await client.auth.getUser()
      if (error) return { data: {}, error: new Error(error.message) }
      return { data: { user: data.user ?? null }, error: null }
    } catch (err) {
      return { data: {}, error: toError(err, 'Failed to get user') }
    }
  }
}

// Query facade: same surface as the previous SDK `database` object.
export const database = {
  from: (table: string) => client.from(table)
}

export { realtime } from './realtime'
