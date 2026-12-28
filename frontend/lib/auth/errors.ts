import { FirebaseError } from "firebase/app"

/** Its message is written for people, and can be shown as it is. */
export class AuthError extends Error {}

const UNKNOWN = "Something went wrong. Please try again."
const WRONG = "The email or password is wrong."
const BAD_LINK = "This link has expired or was already used."

/** By Firebase's code, without "auth/" in front. */
const MESSAGES: Record<string, string> = {
  "network-request-failed": "No connection. Check your internet and try again.",
  // All the same, so nobody can find out who has an account.
  "invalid-credential": WRONG,
  "wrong-password": WRONG,
  "user-not-found": WRONG,
  "invalid-email": "This is not a valid email address.",
  "user-disabled": "This account has been disabled.",
  "email-already-in-use":
    "There is already an account with this email. Sign in instead.",
  "weak-password": "Please choose a stronger password.",
  "password-does-not-meet-requirements": "Please choose a stronger password.",
  "too-many-requests":
    "Too many attempts. Please wait a few minutes and try again.",
  "popup-blocked":
    "Your browser blocked Google's window. Please try again. If that does not help, allow pop-ups for this page.",
  "account-exists-with-different-credential":
    "There is already an account with this email. Sign in with your password.",
  "user-mismatch":
    "This is another Google account. Please choose the one you are signed in with.",
  "expired-action-code": BAD_LINK,
  "invalid-action-code": BAD_LINK,
}

export function codeOf(error: unknown): string {
  return error instanceof FirebaseError ? error.code.replace("auth/", "") : ""
}

/** Never contains the text of Firebase's own error. */
export function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error
  return new AuthError(MESSAGES[codeOf(error)] ?? UNKNOWN)
}

/** What to show for any error. */
export function messageOf(error: unknown): string {
  return error instanceof AuthError ? error.message : UNKNOWN
}
