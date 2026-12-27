import { headers } from "next/headers"
import { ThemeProvider } from "@/components/theme-provider"

/**
 * The pages where people type a password or are signed in. Reading the headers
 * makes the server render them for each visit, so that each visit gets its own
 * nonce. A new page also has to be added to the list in proxy.ts.
 */
export default async function WithNonceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Without the nonce from proxy.ts, the browser blocks the script that sets
  // dark mode before the page is drawn.
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return <ThemeProvider nonce={nonce}>{children}</ThemeProvider>
}
