import { ThemeProvider } from "@/components/theme-provider"

/** Pages that are built once and are the same for everyone. */
export default function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <ThemeProvider>{children}</ThemeProvider>
}
