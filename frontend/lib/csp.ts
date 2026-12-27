/**
 * The Content Security Policy: what a page may load, run and connect to.
 *
 * With a nonce, only scripts that carry it may run, so injected text cannot
 * become code. Pages built in advance cannot carry a new nonce for each visit,
 * so without one, inline scripts are allowed.
 */
export function contentSecurityPolicy(nonce?: string): string {
  const scripts = nonce
    ? `'nonce-${nonce}' 'strict-dynamic'`
    : "'unsafe-inline'"
  // React needs eval for its error messages while developing, never in production.
  const development =
    process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""
  return [
    "default-src 'self'",
    `script-src 'self' ${scripts}${development}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}
