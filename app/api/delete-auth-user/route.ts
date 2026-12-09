import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Deletes a Supabase Auth user (admin-only).
// Flow: bearer token -> validate token -> caller's profile must be ADMIN ->
// admin.deleteUser via the server-only service role key.
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      return NextResponse.json({ error: 'Missing bearer token' }, { status: 401 })
    }

    // User-scoped client: validates the token and reads profiles with the
    // caller's own permissions (token validation + ADMIN role check are the
    // controls; profiles RLS with the protect_profile_role trigger guards
    // role changes).
    const userClient = createClient(BASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    })

    const { data: userData, error: userError } = await userClient.auth.getUser(token)
    if (userError || !userData?.user) {
      console.error('[delete-auth-user] Token validation failed:', userError?.message ?? 'no user returned')
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 })
    }

    const { data: profile, error: profileError } = await userClient
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .single()

    if (profileError || profile?.role !== 'ADMIN') {
      console.error(
        '[delete-auth-user] Caller is not admin:',
        profileError?.message ?? `role=${profile?.role ?? 'none'}`
      )
      return NextResponse.json({ error: 'Admin role required' }, { status: 403 })
    }

    const body: unknown = await request.json().catch(() => null)
    const userId = (body as { userId?: unknown } | null)?.userId
    if (typeof userId !== 'string' || !userId) {
      return NextResponse.json({ error: 'userId (string) is required' }, { status: 400 })
    }

    if (userId === userData.user.id) {
      return NextResponse.json({ error: 'Cannot delete your own user' }, { status: 400 })
    }

    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!serviceRoleKey) {
      console.error('[delete-auth-user] SUPABASE_SERVICE_ROLE_KEY is missing or empty; cannot delete auth users.')
      return NextResponse.json(
        { error: 'Server is not configured to delete auth users (missing SUPABASE_SERVICE_ROLE_KEY)' },
        { status: 500 }
      )
    }

    const adminClient = createClient(BASE_URL, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    })

    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId)
    if (deleteError) {
      // Logged server-side only — do not echo raw provider errors to clients.
      console.error('[delete-auth-user] admin.deleteUser failed:', deleteError.message)
      return NextResponse.json({ error: 'Failed to delete auth user' }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[delete-auth-user] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
