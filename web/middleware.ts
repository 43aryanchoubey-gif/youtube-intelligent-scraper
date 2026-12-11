import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const AUTH_PAGES = ['/login', '/register']
const PUBLIC_PATHS = [
  '/login', '/register', '/onboarding',
  '/api/auth',
  '/api/videos/missing-transcripts',
  '/api/transcripts/bookmarklet',
  '/bookmarklet',
]

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const session = request.cookies.get('yt-session')

  // Logged-in users visiting login/register get sent straight to dashboard
  if (session?.value && AUTH_PAGES.some(p => pathname.startsWith(p))) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  const isPublic = PUBLIC_PATHS.some(p => pathname.startsWith(p))
  if (isPublic) return NextResponse.next()

  if (!session?.value) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$|\\.netlify).*)'],
}
