import { createClient } from "@/lib/supabase/server"
import { fetchNotesAndFolders } from "@/lib/notes"

/** Throws if the notes cannot be loaded, so an outage never looks empty. */
export default async function getNotes() {
  return fetchNotesAndFolders(await createClient())
}
