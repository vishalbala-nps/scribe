import { createBrowserClient } from "@supabase/ssr"

// Browsers refuse more than 64 KB of keepalive requests at the same time.
const KEEPALIVE_LIMIT = 60_000

/**
 * Lets small saves finish even if the tab is closed while they are under way.
 * A larger save is sent normally and stops with the tab.
 */
async function fetchWithKeepalive(input: RequestInfo | URL, init?: RequestInit) {
  const small =
    init?.method === "PATCH" &&
    typeof init.body === "string" &&
    new Blob([init.body]).size <= KEEPALIVE_LIMIT
  if (small) {
    try {
      return await fetch(input, { ...init, keepalive: true })
    } catch (error) {
      // Several small saves together can also pass the limit.
      if (init.signal?.aborted || !navigator.onLine) throw error
    }
  }
  return fetch(input, init)
}

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: fetchWithKeepalive } }
  )
}
