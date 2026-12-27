import { NextResponse, type NextRequest } from "next/server"
import { contentSecurityPolicy } from "@/lib/csp"

/** Pages that the server renders for each visit. Only they can have a nonce. */
const WITH_NONCE = new Set(["/"])

/** Adds the Content Security Policy to every page. */
export function proxy(request: NextRequest) {
  const nonce = WITH_NONCE.has(request.nextUrl.pathname)
    ? btoa(crypto.randomUUID())
    : undefined
  const policy = contentSecurityPolicy(nonce)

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
