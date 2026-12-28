import { DeleteFolderDialog } from "@/components/dashboard/delete-folder-dialog"
import { FolderNameDialog } from "@/components/dashboard/folder-name-dialog"
import { MoveDialog } from "@/components/dashboard/move-dialog"
import type { Folder } from "@/lib/data/folders"
import { MY_NOTES } from "@/lib/my-notes"
import type { Folders } from "@/lib/use-folders"
import type { NoteToMove, useMove } from "@/lib/use-move"

/** What somebody is being asked about. */
export type FolderQuestion =
  | { about: "new-folder"; parent: Folder | null }
  | { about: "rename" | "move" | "delete"; folder: Folder }
  | { about: "move-note"; note: NoteToMove }

/** The questions about folders, and moving a note into one. */
export function FolderDialogs({
  question,
  folders,
  move: { moveNote, moveFolder },
  onDelete,
  onClose,
}: {
  question: FolderQuestion
  folders: Folders
  move: ReturnType<typeof useMove>
  onDelete: (folder: Folder) => void
  onClose: () => void
}) {
  switch (question.about) {
    case "new-folder": {
      const { parent } = question
      return (
        <FolderNameDialog
          title="New Folder"
          description={
            parent
              ? `The new folder will be inside “${parent.name}”.`
              : "Enter a name for the new folder."
          }
          button="Create"
          onSave={(name) => folders.create(name, parent?.id ?? null)}
          onClose={onClose}
        />
      )
    }
    case "rename": {
      const { id, name } = question.folder
      return (
        <FolderNameDialog
          title="Rename Folder"
          description="Enter a new name for this folder."
          button="Rename"
          name={name}
          onSave={(name) => folders.rename(id, name)}
          onClose={onClose}
        />
      )
    }
    case "move": {
      const { folder } = question
      return (
        <MoveDialog
          title="Move folder"
          name={folder.name}
          none="Top level"
          from={folder.parentId}
          moving={folder.id}
          folders={folders}
          onMove={(to) => moveFolder(folder, to)}
          onClose={onClose}
        />
      )
    }
    case "move-note": {
      const { note } = question
      return (
        <MoveDialog
          title="Move note"
          name={note.title || "No Title"}
          none={MY_NOTES}
          from={note.folderId}
          folders={folders}
          onMove={(to) => moveNote(note, to)}
          onClose={onClose}
        />
      )
    }
    case "delete":
      return (
        <DeleteFolderDialog
          folder={question.folder}
          all={folders.list ?? []}
          onDelete={() => onDelete(question.folder)}
          onCancel={onClose}
        />
      )
  }
}
