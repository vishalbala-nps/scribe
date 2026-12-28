/**
 * The notes in no folder are shown as "My Notes". It is only a name: the "folderId" of
 * these notes is null.
 */
export const MY_NOTES = "My Notes"

/**
 * Where a list is chosen, null already means "all notes". So there, and in the API's
 * list of notes, this word stands for My Notes.
 */
export const ROOT = "root"

/** What a list calls the folder of a note. */
export const listOf = (folderId: string | null) => folderId ?? ROOT

/** Where a new note goes while this list is open. All Notes and Starred are no places. */
export const folderFor = (list: string | null) => (list === ROOT ? null : list)
