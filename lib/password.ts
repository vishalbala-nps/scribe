// Supabase has its own minimum length, set in its dashboard. Keep both the same.
export const MIN_PASSWORD_LENGTH = 10

/** What is wrong with a new password, or null if it can be used. */
export function passwordProblem(password: string, confirmation: string): string | null {
  if (password !== confirmation) return "Passwords do not match"
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
  }
  return null
}

/**
 * People who only sign in with Google have no password in Scribe, and cannot set
 * one. Someone who signed up by email and later used Google has both.
 */
export function hasPassword(user: { identities?: { provider: string }[] }): boolean {
  return user.identities?.some(({ provider }) => provider === "email") ?? true
}
