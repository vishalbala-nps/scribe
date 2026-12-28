import { ChevronDown, Folder, FolderOpen } from "lucide-react"
import { Fragment, type ReactNode } from "react"
import type { FolderNode } from "@/lib/folder-tree"
import { cn } from "@/lib/utils"

interface Props {
  nodes: FolderNode[]
  selectedId: string | null
  /** The IDs of the folders whose subfolders are shown. */
  unfolded: ReadonlySet<string>
  onToggle: (id: string) => void
  onSelect: (id: string) => void
  /** Shown at the right end of a row. */
  detail?: (node: FolderNode) => ReactNode
  /** Puts something around a row, such as a menu. */
  wrap?: (node: FolderNode, row: ReactNode) => ReactNode
}

/** Scrolls up or down to the chosen folder, if it is out of sight. */
function showRow(row: HTMLElement | null) {
  const box = row?.closest(".overflow-y-auto")
  if (!row || !box) return
  const { top, bottom } = row.getBoundingClientRect()
  const view = box.getBoundingClientRect()
  if (top < view.top || bottom > view.bottom) {
    box.scrollTop += top - view.top - view.height / 2
  }
}

/** Folders inside each other, in the panel and for choosing one. */
export function FolderTree({
  depth = 0,
  ...props
}: Props & { depth?: number }) {
  const { nodes, selectedId, unfolded, onToggle, onSelect, detail } = props
  const { wrap = (_, row) => row } = props

  return nodes.map((node) => {
    const isSelected = node.id === selectedId
    const isUnfolded = unfolded.has(node.id) && node.children.length > 0
    const Icon = isSelected && isUnfolded ? FolderOpen : Folder
    const row = (
      <div
        ref={isSelected ? showRow : undefined}
        style={{ paddingLeft: depth * 16 }}
        className={cn(
          "flex w-full items-center rounded-lg pr-2 text-sm transition-colors",
          isSelected
            ? "bg-primary/10 font-medium text-primary"
            : "hover:bg-muted/60"
        )}
      >
        <button
          type="button"
          aria-label={`Subfolders of ${node.name}`}
          aria-expanded={isUnfolded}
          className={cn(
            "shrink-0 p-2 md:p-1.5",
            node.children.length === 0 && "invisible"
          )}
          onClick={() => onToggle(node.id)}
        >
          <ChevronDown
            className={cn(
              "size-3.5 text-muted-foreground transition-transform duration-150 md:size-3",
              !isUnfolded && "-rotate-90"
            )}
          />
        </button>
        <button
          type="button"
          aria-current={isSelected ? "true" : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left md:py-1.5"
          onClick={() => onSelect(node.id)}
        >
          <Icon className="size-4 shrink-0" />
          <span className="flex-1 truncate">{node.name}</span>
          {detail?.(node)}
        </button>
      </div>
    )
    return (
      <Fragment key={node.id}>
        {wrap(node, row)}
        {isUnfolded && (
          <FolderTree {...props} nodes={node.children} depth={depth + 1} />
        )}
      </Fragment>
    )
  })
}
