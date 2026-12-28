import { Folder, StickyNote } from "lucide-react"
import type { Folder as FolderData } from "@/lib/data/folders"
import { pathTo } from "@/lib/folder-tree"
import { MY_NOTES } from "@/lib/my-notes"

interface Props {
  /** Undefined while they are not loaded. */
  folders: FolderData[] | undefined
  folderId: string | null
  onOpen: () => void
}

/** Says which folder the open note is in, such as "Work › Trips". */
export function NoteLocation({ folders, folderId, onOpen }: Props) {
  if (!folders) return null
  const names = pathTo(folders, folderId).map(({ name }) => name)
  // The note's folder is not in the tree, so there is nothing right to say.
  if (folderId !== null && names.length === 0) return null

  const Icon = folderId === null ? StickyNote : Folder
  const outer = names.slice(0, -1).join(" › ")
  return (
    <button
      className="hidden min-w-0 items-center rounded-md px-1.5 py-1 text-xs font-medium hover:bg-muted md:flex"
      title={names.join(" › ") || MY_NOTES}
      onClick={onOpen}
    >
      <Icon className="mr-1.5 size-3.5 shrink-0" />
      {outer && (
        <>
          {/* Without enough room, this gets shorter before the folder's own name does. */}
          <span className="min-w-3 shrink-[1000000] truncate">{outer}</span>
          <span className="shrink-0 whitespace-pre"> › </span>
        </>
      )}
      <span className="truncate">{names.at(-1) ?? MY_NOTES}</span>
    </button>
  )
}
