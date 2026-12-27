import { FullPageLink } from "@/components/full-page-link"

/** The bar at the top. Its children are shown on the right. */
export function TitleBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-3">
      <FullPageLink href="/" className="px-2 font-semibold tracking-tight">
        Scribe
      </FullPageLink>
      {children}
    </header>
  )
}
