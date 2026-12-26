// Addresses used by the browser tests. Everything is on this computer.
export const APP_URL = "http://localhost:3100"
export const FAKE_SUPABASE_URL = "http://127.0.0.1:54329"

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"])

/** @param {string} url */
export function isLocal(url) {
  return LOCAL_HOSTS.has(new URL(url).hostname)
}

if (!isLocal(FAKE_SUPABASE_URL)) {
  throw new Error("The browser tests may only use a Supabase address on this computer.")
}

// Real environment variables win over .env files in Next.js, so these replace
// whatever project the local .env files point to.
export const fakeEnv = {
  NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key",
}
