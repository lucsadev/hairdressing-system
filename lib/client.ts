import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Single shared client: auth session, query builder and realtime all read the
// same auth state (a second client would connect without the access token).
export const client: SupabaseClient = createClient(BASE_URL, ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  }
})
