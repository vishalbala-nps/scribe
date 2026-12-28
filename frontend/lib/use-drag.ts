import { type DragEvent, useState } from "react"
import type { Folder } from "@/lib/data/folders"
import type { NoteSummary } from "@/lib/data/notes"

export type Dragged =
  { kind: "note"; note: NoteSummary } | { kind: "folder"; folder: Folder }

/**
 * What is being dragged. The browser tells nobody before it is dropped, and there is
 * only one mouse, so it is simply kept here.
 */
let dragged: Dragged | null = null

/** With a finger, a long press opens the menu instead. */
const hasMouse = () => window.matchMedia("(pointer: fine)").matches

/** For an element that can be dragged. */
export const dragProps = (what: Dragged) => ({
  draggable: hasMouse(),
  onDragStart: (event: DragEvent) => {
    dragged = what
    event.dataTransfer.effectAllowed = "move"
    // Firefox drags nothing without data. This type means nothing to the editor or
    // to other programs, so nothing is inserted there.
    event.dataTransfer.setData("application/x-scribe", what.kind)
  },
  onDragEnd: () => {
    dragged = null
  },
})

/** For the folders that something can be dropped on. Null means "in no folder". */
export function useDropTargets(
  onDrop: (what: Dragged, folderId: string | null) => void,
  canDrop: (what: Dragged, folderId: string | null) => boolean
) {
  /** Undefined if the mouse is over none of them. */
  const [over, setOver] = useState<string | null | undefined>()

  const dropProps = (folderId: string | null) => ({
    onDragOver: (event: DragEvent) => {
      // For example a file from the desktop.
      if (!dragged || !canDrop(dragged, folderId)) return
      // Says that something can be dropped here. Otherwise, the browser allows no drop.
      event.preventDefault()
      event.dataTransfer.dropEffect = "move"
      setOver(folderId)
    },
    onDragLeave: (event: DragEvent) => {
      // Moving on to the icon inside is not leaving.
      if (event.currentTarget.contains(event.relatedTarget as Node | null))
        return
      setOver((now) => (now === folderId ? undefined : now))
    },
    onDrop: (event: DragEvent) => {
      setOver(undefined)
      if (!dragged) return
      event.preventDefault()
      onDrop(dragged, folderId)
      dragged = null
    },
  })

  return { over, dropProps }
}
