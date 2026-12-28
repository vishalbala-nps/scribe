import { unzipSync } from "fflate"
import { MAX_CONTENT_BYTES } from "@/lib/data/notes"
import {
  type FilesRead,
  ImportError,
  isMarkdown,
  NOT_MARKDOWN,
  toNote,
  TOO_LARGE,
} from "./read-files"

export const MAX_ZIP_BYTES = 50_000_000
export const MAX_ZIP_NOTES = 10_000
/** A small zip can unpack to something so large that the browser stops working. */
const MAX_UNPACKED_BYTES = 200_000_000

/** The notes in a zip such as the one from "Download all notes". */
export function readZip(zip: Uint8Array): FilesRead {
  const result: FilesRead = { notes: [], problems: [] }
  const leaveOut = (file: string, reason: string) => {
    result.problems.push({ file, reason })
  }
  /** The path of each note, by its name in the zip. */
  const paths = new Map<string, string[]>()
  let unpackedBytes = 0

  /** Decides from the list of contents, before a file is unpacked. */
  function isWanted(entry: { name: string; originalSize: number }): boolean {
    const name = readable(entry.name)
    const path = pathOf(name)
    // Folders have entries of their own. macOS adds a folder with notes for itself.
    if (/[/\\]$/.test(name) || path[0] === "__MACOSX") return false
    if (path.at(-1) === ".DS_Store") return false
    if (path.length === 0 || !isMarkdown(name)) {
      leaveOut(name, NOT_MARKDOWN)
      return false
    }
    if (entry.originalSize > MAX_CONTENT_BYTES) {
      leaveOut(name, TOO_LARGE)
      return false
    }
    if (paths.has(entry.name)) {
      leaveOut(name, "twice in the zip")
      return false
    }
    paths.set(entry.name, path)
    unpackedBytes += entry.originalSize
    if (paths.size > MAX_ZIP_NOTES)
      throw new ImportError("more than 10,000 notes")
    if (unpackedBytes > MAX_UNPACKED_BYTES)
      throw new ImportError("too large when unpacked")
    return true
  }

  let files: Record<string, Uint8Array>
  try {
    // Gives each file only as much room as the zip says that it needs.
    files = unzipSync(zip, { filter: isWanted })
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw new ImportError("cannot be opened")
  }

  for (const [name, path] of paths) {
    try {
      result.notes.push(toNote(path, files[name]))
    } catch (error) {
      if (!(error instanceof ImportError)) throw error
      leaveOut(readable(name), error.message)
    }
  }
  return result
}

/**
 * The names of the folders and of the file. There are no real files here, so a name
 * such as "../../x.md" is not dangerous. It only makes no sense as a folder.
 */
const pathOf = (name: string) =>
  name
    .split(/[/\\]/)
    .map((part) => part.normalize("NFC").trim())
    .filter((part) => part !== "" && part !== "." && part !== "..")

/**
 * macOS writes names in UTF-8 but does not say so. The library then takes each byte
 * for one letter, which would make "Ã¶" of "ö".
 */
function readable(name: string): string {
  if (!/[\x80-\xff]/.test(name) || /[^\0-\xff]/.test(name)) return name
  try {
    const bytes = Uint8Array.from(name, (letter) => letter.charCodeAt(0))
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return name
  }
}
