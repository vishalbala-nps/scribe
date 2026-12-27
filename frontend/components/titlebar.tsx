import { FullPageLink } from "@/components/full-page-link"

/** The bar at the top. Its children are shown on the right. */
export function TitleBar({
  home = "/",
  start,
  children,
}: {
  /** Where the name leads to. */
  home?: string
  /** Shown before the name. */
  start?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-3">
      <div className="flex items-center gap-1">
        {start}
        <FullPageLink href={home} className="px-2 font-semibold tracking-tight">
          Scribe
        </FullPageLink>
      </div>
      {children}
    </header>
  )
}
