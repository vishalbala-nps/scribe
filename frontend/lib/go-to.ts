/**
 * Loads another page completely, for its own security policy (see FullPageLink).
 * The page before is not kept in the history: "back" would only lead here again.
 *
 * The promise never ends, so a button stays busy until the new page is there.
 */
export function goTo(path: "/" | "/dashboard" | "/dashboard?unsent") {
  window.location.replace(path)
  return new Promise<never>(() => {})
}
