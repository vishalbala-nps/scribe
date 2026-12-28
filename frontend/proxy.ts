import { NextResponse, type NextRequest } from "next/server"
import { contentSecurityPolicy, type PageNeeds } from "@/lib/csp"

/**
 * Pages that the server renders for each visit, in app/(with-nonce). Only they can
 * have a nonce. Next to each is what it may connect to.
 */
const WITH_NONCE = new Map<string, PageNeeds>([
  ["/", { firebase: true, google: true }],
  // Google: whoever has no password confirms with it before deleting the account.
  ["/dashboard", { firebase: true, google: true, api: true, images: true }],
  ["/auth/action", { firebase: true, api: true }],
])

/** Adds the Content Security Policy to every page. */
export function proxy(request: NextRequest) {
  const needs = WITH_NONCE.get(request.nextUrl.pathname)
  const nonce = needs && btoa(crypto.randomUUID())
  const policy = contentSecurityPolicy(nonce, needs)

  // Next.js reads the nonce from this header and adds it to its own scripts.
  const headers = new Headers(request.headers)
  headers.set("Content-Security-Policy", policy)
  // Never take over a nonce that the visitor sent.
  if (nonce) headers.set("x-nonce", nonce)
  else headers.delete("x-nonce")

  const response = NextResponse.next({ request: { headers } })
  response.headers.set("Content-Security-Policy", policy)
  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
