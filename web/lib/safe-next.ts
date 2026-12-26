const FALLBACK = "/dashboard"

/**
 * Where to go after a sign-in link. `next` comes from the address, so anyone can
 * write a link with their own value. Only pages of this website are accepted.
 */
export function safeNext(next: string | null, origin: string): URL {
  const fallback = new URL(FALLBACK, origin)
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return fallback
  }
  // Browsers drop tabs and line breaks from addresses, so "/<tab>/evil.com" gets
  // past the checks above. Parsing it the way they do catches that.
  const url = new URL(next, origin)
  return url.origin === origin ? url : fallback
}
