import { FullPageLink } from "@/components/full-page-link"

/** The bar at the top. Its children are shown on the right. */
export function TitleBar({
  home = "/",
  children,
}: {
  /** Where the name leads to. */
  home?: string
  children?: React.ReactNode
}) {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-3">
      <FullPageLink href={home} className="px-2 font-semibold tracking-tight">
        Scribe
      </FullPageLink>
      {children}
    </header>
  )
}
