import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Routes that require ADMIN role — must stay in sync with
// components/ProtectedRoute.tsx (all verified to exist under app/dashboard/).
const ADMIN_ROUTES = [
  '/dashboard/users',
  '/dashboard/staff',
  '/dashboard/services',
  '/dashboard/cash-register',
  '/dashboard/cash-history',
  '/dashboard/suppliers',
  '/dashboard/orders'
]

// Public routes (no auth required)
const PUBLIC_ROUTES = ['/', '/login', '/register']

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow public routes
  if (PUBLIC_ROUTES.includes(pathname)) {
    return NextResponse.next()
  }

  // Check if route requires admin
  const requiresAdmin = ADMIN_ROUTES.some(route => pathname.startsWith(route))

  if (!requiresAdmin) {
    // Allow other routes (like /dashboard which shows appointments)
    return NextResponse.next()
  }

  // Get auth token from cookie or header
  const cookieRaw = request.cookies.get('supabase-token')?.value
  let cookieToken: string | undefined
  if (cookieRaw) {
    try {
      cookieToken = JSON.parse(decodeURIComponent(cookieRaw)).access
    } catch {
      cookieToken = cookieRaw
    }
  }

  const token = cookieToken ||
    request.headers.get('authorization')?.replace('Bearer ', '')

  if (!token) {
    // Not authenticated - redirect to login
    return NextResponse.redirect(new URL('/login', request.url))
  }

  try {
    // Validate the token against Supabase Auth
    const client = createClient(BASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    })

    const { data, error } = await client.auth.getUser(token)

    if (error || !data?.user) {
      // Invalid token - redirect to login
      return NextResponse.redirect(new URL('/login', request.url))
    }

    // For ADMIN routes, the profile role is checked on the frontend
    return NextResponse.next()

  } catch (err) {
    console.error('Auth middleware error:', err)
    return NextResponse.redirect(new URL('/login', request.url))
  }
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/login',
    '/register'
  ]
}
