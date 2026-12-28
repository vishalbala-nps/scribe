import { isMissing } from "@/lib/api"
import type { Autosave } from "@/lib/autosave/autosave"
import type { Folder } from "@/lib/data/folders"
import {
  FOLDER_GONE,
  FOLDERS_CHANGED,
  folderMessage,
} from "@/lib/folder-messages"
import { idsWithin } from "@/lib/folder-tree"
import type { Folders } from "@/lib/use-folders"
import type { Notes } from "@/lib/use-notes"

export interface NoteToMove {
  id: string
  title: string
  folderId: string | null
}

/**
 * Moves notes and folders, from the menu and with the mouse. Null as the goal means
 * "in no folder". Both give a message if it did not work.
 */
export function useMove(notes: Notes, folders: Folders, autosave: Autosave) {
  async function moveNote(
    note: NoteToMove,
    to: string | null
  ): Promise<string | null> {
    if (note.folderId === to) return null
    try {
      await notes.move(note.id, to)
      return null
    } catch (error) {
      if (!isMissing(error)) return folderMessage(error)
      // The API does not say which of the two is gone.
      if (to !== null && !(await folders.exists(to))) return FOLDER_GONE
      // Unsaved text of it is offered as a new note when saving finds out.
      if (!autosave.textOf(note.id)) notes.forget(note.id)
      return "This note does not exist any more."
    }
  }

  async function moveFolder(
    folder: Folder,
    to: string | null
  ): Promise<string | null> {
    if (folder.parentId === to) return null
    // Not offered, unless another device has moved the goal in here meanwhile.
    if (to !== null && idsWithin(folders.list ?? [], folder.id).has(to)) {
      return FOLDERS_CHANGED
    }
    try {
      await folders.move(folder.id, to)
      return null
    } catch (error) {
      return folderMessage(error)
    }
  }

  return { moveNote, moveFolder }
}
