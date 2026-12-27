// Firebase has its own minimum length, set in its console. Keep both the same.
export const MIN_PASSWORD_LENGTH = 10

/** What is wrong with a new password, or null if it can be used. */
export function passwordProblem(
  password: string,
  confirmation: string
): string | null {
  if (password !== confirmation) return "The passwords are not the same."
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  return null
}
