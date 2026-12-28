import { useEffect, useRef, useState } from "react"
import { ApiError, problemOf } from "@/lib/api"
import { createFolder, type Folder, listFolders } from "@/lib/data/folders"
import { createNote } from "@/lib/data/notes"
import { folderMessage } from "@/lib/folder-messages"
import {
  type ImportProblem,
  type NoteToImport,
  readFiles,
  TOO_LARGE,
} from "@/lib/import/read-files"

export interface Import {
  /** "paused" is after "Stop", or after an error. The rest can still be imported. */
  step: "asking" | "running" | "paused" | "done"
  /** The folder that everything goes into. Null means "in no folder". */
  into: string | null
  notes: NoteToImport[]
  /** How many of the notes had their turn. */
  handled: number
  imported: number
  problems: ImportProblem[]
  error: string | null
}

/**
 * Finds the folder for a path such as ["Work", "Trips"] inside "into". Creates what is
 * not there yet.
 */
function folderFinder(folders: Folder[], into: string | null) {
  if (into !== null && !folders.some(({ id }) => id === into))
    throw new ApiError("not-found")
  const known = [...folders]
  return async (path: string[]): Promise<string | null> => {
    let parentId = into
    for (const name of path) {
      let folder = known.find(
        (one) => one.parentId === parentId && one.name === name
      )
      if (!folder) {
        folder = await createFolder(name, parentId)
        known.push(folder)
      }
      parentId = folder.id
    }
    return parentId
  }
}

/**
 * Imports files. The browser reads and unpacks them. The API only gets normal requests
 * for new folders and notes, one after the other, so it is always clear what is already
 * there.
 */
export function useImport({
  onOne,
  onImported,
}: {
  /** For a single file, which needs no question. */
  onOne: (note: NoteToImport, into: string | null) => Promise<unknown>
  /** Something was added, so the lists on screen are too old. */
  onImported: () => void
}) {
  const [current, setCurrent] = useState<Import | null>(null)
  const [isReading, setIsReading] = useState(false)
  const stopped = useRef(false)

  // For example, Scribe is now used in another tab.
  useEffect(() => () => void (stopped.current = true), [])

  const isRunning = current?.step === "running"
  useEffect(() => {
    if (!isRunning) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [isRunning])

  async function choose(files: File[], into: string | null) {
    setIsReading(true)
    const { notes, problems } = await readFiles(files)
    if (files.length === 1 && notes.length === 1 && problems.length === 0) {
      const [note] = notes
      if (note.folders.length === 0) {
        await onOne(note, into)
        setIsReading(false)
        return
      }
    }
    setIsReading(false)
    setCurrent({
      step: "asking",
      into,
      notes,
      handled: 0,
      imported: 0,
      problems,
      error: null,
    })
  }

  /** Starts, or continues where it stopped. */
  async function run(start: Import) {
    let now = start
    const change = (values: Partial<Import>) => {
      now = { ...now, ...values }
      setCurrent(now)
    }
    stopped.current = false
    change({ step: "running", error: null })
    try {
      // Asked again each time, because folders can be gone or already created.
      const { folders } = await listFolders()
      const folderFor = folderFinder(folders, now.into)
      while (now.handled < now.notes.length && !stopped.current) {
        const { folders, title, content } = now.notes[now.handled]
        const folderId = await folderFor(folders)
        try {
          await createNote({ title, content, folderId })
          change({ handled: now.handled + 1, imported: now.imported + 1 })
        } catch (error) {
          // The others can still be imported. All other errors would hit them too.
          if (problemOf(error) !== "too-long") throw error
          const file = `${[...folders, title].join("/")}.md`
          change({
            handled: now.handled + 1,
            problems: [...now.problems, { file, reason: TOO_LARGE }],
          })
        }
      }
    } catch (error) {
      change({ error: folderMessage(error) })
    }
    change({ step: now.handled < now.notes.length ? "paused" : "done" })
    onImported()
  }

  return {
    current,
    isReading,
    choose,
    run,
    stop: () => {
      stopped.current = true
    },
    close: () => setCurrent(null),
  }
}
