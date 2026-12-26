/**
 * The Content Security Policy: what a page may load, run and connect to.
 *
 * With a nonce, only scripts that carry it may run, so injected text cannot
 * become code. Pages built in advance cannot carry a new nonce for each visit,
 * so without one, inline scripts are allowed.
 */
export function contentSecurityPolicy(supabaseUrl: string, nonce?: string): string {
  const scripts = nonce ? `'nonce-${nonce}' 'strict-dynamic'` : "'unsafe-inline'"
  // React needs eval for its error messages while developing, never in production.
  const development = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""
  return [
    "default-src 'self'",
    `script-src 'self' ${scripts}${development}`,
    // The editor adds its styles while running.
    "style-src 'self' 'unsafe-inline'",
    // Notes can embed images from any website.
    "img-src 'self' https: data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${new URL(supabaseUrl).origin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}
