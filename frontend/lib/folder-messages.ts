import { problemOf } from "@/lib/api"
import { MAX_NAME_LENGTH } from "@/lib/data/folders"

export const FOLDER_GONE = "This folder does not exist any more."
/** Moving a folder into its own subfolder is not offered, so the tree was too old. */
export const FOLDERS_CHANGED =
  "Your folders were changed on another device. Please choose again."

/** What to show when something with a folder did not work. */
export function folderMessage(error: unknown): string {
  switch (problemOf(error)) {
    case "not-found":
      return FOLDER_GONE
    case "folder-cycle":
      return FOLDERS_CHANGED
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
