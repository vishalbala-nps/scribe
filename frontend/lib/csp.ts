import { FIREBASE_EMULATOR, setting } from "@/lib/settings"

/** What a page needs besides Scribe itself. */
export type PageNeeds = {
  firebase?: boolean
  google?: boolean
  api?: boolean
  /** Notes can contain images from any website. */
  images?: boolean
}

const FIREBASE = FIREBASE_EMULATOR
  ? [FIREBASE_EMULATOR]
  : // The first signs people in, the second renews their token.
    [
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
    ]

/**
 * The Content Security Policy: what a page may load, run and connect to.
 *
 * With a nonce, only scripts that carry it may run, and what these load, so
 * injected text cannot become code. Pages built in advance cannot carry a new
 * nonce for each visit, so without one, inline scripts are allowed.
 */
export function contentSecurityPolicy(
  nonce?: string,
  { firebase, google, api, images }: PageNeeds = {}
): string {
  const scripts = nonce
    ? `'nonce-${nonce}' 'strict-dynamic'`
    : "'unsafe-inline'"
  // React needs eval for its error messages while developing, never in production.
  const development =
    process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""

  const connect = ["'self'"]
  if (firebase) connect.push(...FIREBASE)
  if (api) connect.push(new URL(setting("NEXT_PUBLIC_API_URL")).origin)
  // A hidden frame that tells the page what happened in Google's window.
  const frame = google
    ? (FIREBASE_EMULATOR ??
      `https://${setting("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN")}`)
    : "'none'"

  return [
    "default-src 'self'",
    `script-src 'self' ${scripts}${development}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' ${images ? "https: data: blob:" : "data:"}`,
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${frame}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}
