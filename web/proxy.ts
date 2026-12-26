import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { contentSecurityPolicy } from "@/lib/csp"

type SetAllCookies = NonNullable<Parameters<typeof createServerClient>[2]["cookies"]["setAll"]>

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Next.js reads the nonce from the request header and adds it to its scripts.
  // Only the dashboard is rendered per request, so only it can have one.
  const nonce = /^\/dashboard(\/|$)/.test(pathname) ? btoa(crypto.randomUUID()) : undefined
  const policy = contentSecurityPolicy(process.env.NEXT_PUBLIC_SUPABASE_URL!, nonce)
  request.headers.set("Content-Security-Policy", policy)
  if (nonce) request.headers.set("x-nonce", nonce)

  // Checking the session can refresh it. The new cookies must reach the browser
  // with every kind of answer, because the old ones no longer work.
  const refreshed: Parameters<SetAllCookies>[0] = []
  const cacheHeaders: Record<string, string> = {}

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          refreshed.push(...cookiesToSet)
          Object.assign(cacheHeaders, headers)
        },
      },
    }
  )

  function respond(response: NextResponse) {
    refreshed.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
    Object.entries(cacheHeaders).forEach(([name, value]) => response.headers.set(name, value))
    response.headers.set("Content-Security-Policy", policy)
    return response
  }

  // Verifies the token's signature. This does not notice a session that was ended
  // on another device: the dashboard page asks Supabase about that.
  const { data } = await supabase.auth.getClaims()
  const isSignedIn = Boolean(data?.claims)

  // Unauthenticated users can only access public routes
  const isPublicRoute = pathname === "/" || pathname.startsWith("/auth") || pathname.startsWith("/verify-email") || pathname === "/privacy" || pathname === "/terms" || /^\/google[a-z0-9]+\.html$/.test(pathname)

  if (!isSignedIn && !isPublicRoute) {
    return respond(NextResponse.redirect(new URL("/", request.url)))
  }

  // Authenticated users shouldn't see the landing page
  if (isSignedIn && pathname === "/") {
    return respond(NextResponse.redirect(new URL("/dashboard", request.url)))
  }

  return respond(NextResponse.next({ request }))
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
