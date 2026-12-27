import { Folder, Star } from "lucide-react"
import { cn } from "@/lib/utils"
import type { View } from "@/lib/use-address"

const VIEWS = [
  { view: "all", label: "All Notes", Icon: Folder },
  { view: "starred", label: "Starred", Icon: Star },
] as const

/** The panel on the left. On phones, it slides over the list. */
export function FolderPanel({
  open,
  view,
  onSelect,
  onClose,
}: {
  open: boolean
  view: View
  onSelect: (view: View) => void
  onClose: () => void
}) {
  return (
    <>
      {open && (
        <div
          className="absolute inset-0 z-40 bg-black/30 md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        // A closed panel is still there for its animation, but cannot be used.
        inert={!open}
        className={cn(
          "absolute inset-y-0 left-0 z-50 flex w-52 shrink-0 flex-col overflow-hidden border-r border-border bg-background",
          "transition-transform duration-200 ease-in-out md:relative md:inset-auto md:z-auto md:bg-muted/30 md:transition-[width]",
          !open && "-translate-x-full md:w-0 md:translate-x-0 md:border-r-0"
        )}
      >
        <nav className="flex-1 space-y-1 overflow-y-auto p-2 pt-3">
          {VIEWS.map(({ view: each, label, Icon }) => (
            <button
              key={each}
              aria-current={view === each ? "true" : undefined}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                view === each
                  ? "bg-primary/10 font-semibold text-primary"
                  : "font-medium hover:bg-muted/60"
              )}
              onClick={() => onSelect(each)}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
      </aside>
    </>
  )
}
