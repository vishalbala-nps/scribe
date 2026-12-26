import { headers } from "next/headers"
import { ThemeProvider } from "@/components/theme-provider"

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Without the nonce from proxy.ts, the browser blocks the script that sets dark
  // mode before the page is drawn.
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return <ThemeProvider nonce={nonce}>{children}</ThemeProvider>
}
