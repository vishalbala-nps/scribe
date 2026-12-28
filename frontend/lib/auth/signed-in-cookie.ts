/**
 * A cookie that only says "somebody is signed in here", not who. The server then
 * opens the dashboard instead of the landing page. It gives access to nothing:
 * the API only accepts the token of Firebase.
 *
 * This file does not use Firebase, because proxy.ts needs it on the server.
 */
export const SIGNED_IN_COOKIE = "signed-in"

/** 400 days, the most that Chrome allows. Every visit starts them again. */
const MAX_AGE = 400 * 24 * 60 * 60

export function rememberSignedIn(isSignedIn: boolean) {
  const maxAge = isSignedIn ? MAX_AGE : 0
  document.cookie = `${SIGNED_IN_COOKIE}=1; Path=/; Max-Age=${maxAge}; SameSite=Lax`
}
