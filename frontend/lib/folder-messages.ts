import { problemOf } from "@/lib/api"
import { MAX_NAME_LENGTH } from "@/lib/data/folders"

export const FOLDER_GONE = "This folder does not exist any more."
export const FOLDER_LOOP =
  "A folder cannot be moved into itself or one of its subfolders."

/** What to show when something with a folder did not work. */
export function folderMessage(error: unknown): string {
  switch (problemOf(error)) {
    case "not-found":
      return FOLDER_GONE
    case "folder-cycle":
      return FOLDER_LOOP
    case "name-required":
      return "Enter a name."
    case "name-too-long":
      return `A name can have at most ${MAX_NAME_LENGTH} characters.`
    case "offline":
      return "No connection. Check your internet and try again."
    default:
      return "Something went wrong. Please try again."
  }
}
