import {
  FilePlus,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react"
import { Fragment, type ReactNode, useRef } from "react"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const ACTIONS = [
  { action: "new-note", label: "New Note", Icon: FilePlus },
  { action: "new-folder", label: "New Folder", Icon: FolderPlus },
  { action: "rename", label: "Rename", Icon: Pencil },
  { action: "move", label: "Move to…", Icon: FolderInput },
  { action: "delete", label: "Delete", Icon: Trash2 },
] as const

export type FolderAction = (typeof ACTIONS)[number]["action"]
type OnAction = (action: FolderAction) => void
/** My Notes is not a real folder, so nothing else can be done with it. */
const ACTIONS_OF_MY_NOTES = ACTIONS.filter(
  ({ action }) => action === "new-note" || action === "new-folder"
)

/**
 * A closed menu gives the focus back to where it was opened. Not after "New Note",
 * because then the title of the note is typed next.
 */
function useMenu(onAction: OnAction) {
  const keepsFocus = useRef(false)
  return {
    select: (action: FolderAction) => {
      keepsFocus.current = action === "new-note"
      onAction(action)
    },
    onCloseAutoFocus: (event: Event) => {
      if (keepsFocus.current) event.preventDefault()
      keepsFocus.current = false
    },
  }
}

/** Opens the menu of a folder with a right click, or a long press on a phone. */
export function FolderContextMenu({
  isMyNotes = false,
  onAction,
  children,
}: {
  isMyNotes?: boolean
  onAction: OnAction
  children: ReactNode
}) {
  const { select, onCloseAutoFocus } = useMenu(onAction)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-44" onCloseAutoFocus={onCloseAutoFocus}>
        {(isMyNotes ? ACTIONS_OF_MY_NOTES : ACTIONS).map(
          ({ action, label, Icon }) => (
            <Fragment key={action}>
              {action === "delete" && <ContextMenuSeparator />}
              <ContextMenuItem
                onSelect={() => select(action)}
                variant={action === "delete" ? "destructive" : "default"}
                className="gap-2"
              >
                <Icon className="size-4" />
                {label}
              </ContextMenuItem>
            </Fragment>
          )
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The same menu behind a button, for phones, where the panel is closed. */
export function FolderMenuButton({ onAction }: { onAction: OnAction }) {
  const { select, onCloseAutoFocus } = useMenu(onAction)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground md:hidden"
          aria-label="Folder menu"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-44"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {ACTIONS.map(({ action, label, Icon }) => (
          <Fragment key={action}>
            {action === "delete" && <DropdownMenuSeparator />}
            <DropdownMenuItem
              onSelect={() => select(action)}
              variant={action === "delete" ? "destructive" : "default"}
              className="gap-2"
            >
              <Icon className="size-4" />
              {label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
