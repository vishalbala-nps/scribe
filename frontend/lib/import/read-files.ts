/** Turns chosen files into notes. Nothing here asks the API. */
import { MAX_NAME_LENGTH } from "@/lib/data/folders"
import { MAX_CONTENT_BYTES, MAX_TITLE_LENGTH } from "@/lib/data/notes"

export interface NoteToImport {
  /** The names of the folders it is in, the outermost first. */
  folders: string[]
  title: string
  content: string
}

/** A file that is left out, and why. */
export interface ImportProblem {
  file: string
  reason: string
}

export interface FilesRead {
  notes: NoteToImport[]
  problems: ImportProblem[]
}

export const NOT_MARKDOWN = "not an .md file"
export const TOO_LARGE = "too large"

export const isMarkdown = (name: string) => /\.md$/i.test(name)
const isZip = (name: string) => /\.zip$/i.test(name)

/** A file gives one note, and a zip one for each .md file in it. */
export async function readFiles(files: File[]): Promise<FilesRead> {
  const result: FilesRead = { notes: [], problems: [] }
  for (const file of files) {
    try {
      if (isZip(file.name)) {
        // Only here, because most people never need it.
        const { MAX_ZIP_BYTES, readZip } = await import("./read-zip")
        if (file.size > MAX_ZIP_BYTES) throw new ImportError(TOO_LARGE)
        const zip = readZip(new Uint8Array(await file.arrayBuffer()))
        result.notes.push(...zip.notes)
        result.problems.push(...zip.problems)
      } else {
        if (!isMarkdown(file.name)) throw new ImportError(NOT_MARKDOWN)
        if (file.size > MAX_CONTENT_BYTES) throw new ImportError(TOO_LARGE)
        const bytes = new Uint8Array(await file.arrayBuffer())
        result.notes.push(toNote([file.name], bytes))
      }
    } catch (error) {
      const reason =
        error instanceof ImportError ? error.message : "cannot be read"
      result.problems.push({ file: file.name, reason })
    }
  }
  return result
}

/** Its message is the reason that people see. */
export class ImportError extends Error {}

/** The last name of the path is the file, and the others are its folders. */
export function toNote(path: string[], bytes: Uint8Array): NoteToImport {
  const name = path.at(-1)!.replace(/\.md$/i, "").normalize("NFC").trim()
  return {
    folders: path.slice(0, -1).map((name) => cut(name, MAX_NAME_LENGTH)),
    title: cut(name, MAX_TITLE_LENGTH),
    content: toText(bytes),
  }
}

function toText(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    throw new ImportError("not a text file")
  }
  // Not every database can keep this character, and no text needs it.
  if (text.includes("\0")) throw new ImportError("not a text file")
  return text
}

/** Without leaving half of an emoji at the end. */
const cut = (text: string, length: number) =>
  text.length > length
    ? text.slice(0, length).replace(/[\ud800-\udbff]$/, "")
    : text
