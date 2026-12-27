import { headers } from "next/headers"
import { ThemeProvider } from "@/components/theme-provider"

/**
 * People type their password on this page. Reading the headers makes the server
 * render it for each visit, so that each visit gets its own nonce.
 */
export default async function LandingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Without the nonce from proxy.ts, the browser blocks the script that sets
  // dark mode before the page is drawn.
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return <ThemeProvider nonce={nonce}>{children}</ThemeProvider>
}
