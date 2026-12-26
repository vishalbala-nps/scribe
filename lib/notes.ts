import type { SupabaseClient } from "@supabase/supabase-js"
import type { NotePatch, SaveResult } from "@/lib/autosave/autosave"
import type { Folder, Note } from "@/lib/types"

/** The most rows Supabase returns in one answer. */
const PAGE_SIZE = 1000
const SAVE_TIMEOUT = 30_000

/** A row from the database, where title and content can be null. */
type NoteRow = Omit<Note, "title" | "content"> & {
  title: string | null
  content: string | null
}

export function toNote(row: NoteRow): Note {
  return { ...row, title: row.title ?? "", content: row.content ?? "" }
}

/** Reads every row the user has. Throws if any page fails. */
export async function fetchAllRows<T extends { id: number }>(
  supabase: SupabaseClient,
  table: "Notes" | "Folders"
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    // Pages continue after the last id, so rows that are added or removed
    // meanwhile cannot make another row be skipped.
    const { data, count, error } = await supabase
      .from(table)
      .select("*", { count: "exact" })
      .gt("id", rows.at(-1)?.id ?? 0)
      .order("id")
      .limit(PAGE_SIZE)
    if (error) throw new Error(`Could not load ${table}`, { cause: error })
    rows.push(...(data as T[]))
    if (data.length === 0 || (count !== null && data.length >= count)) return rows
  }
}

/** All notes (newest first) and folders (by name). Throws on any error. */
export async function fetchNotesAndFolders(
  supabase: SupabaseClient
): Promise<{ notes: Note[]; folders: Folder[] }> {
  const [noteRows, folders] = await Promise.all([
    fetchAllRows<NoteRow>(supabase, "Notes"),
    fetchAllRows<Folder>(supabase, "Folders"),
  ])
  const time = (note: Note) => new Date(note.created_at).getTime()
  return {
    notes: noteRows.map(toNote).sort((a, b) => time(b) - time(a)),
    folders: folders.sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** Saves edits of one note, and finds out why if no note was changed. */
export async function saveNote(
  supabase: SupabaseClient,
  userId: string,
  id: number,
  patch: NotePatch,
  savedAt: string
): Promise<SaveResult> {
  const { data, error, status } = await supabase
    .from("Notes")
    .update({ ...patch, created_at: savedAt })
    .eq("id", id)
    .select("id")
    .abortSignal(AbortSignal.timeout(SAVE_TIMEOUT))
  if (error) return status === 401 ? "signed-out" : "failed"
  if (data.length > 0) return "saved"

  // Changing no row is not an error for Supabase. Either the note is gone, or
  // this is no longer the same user's session and the note is hidden.
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (auth.user) return auth.user.id === userId ? "missing" : "signed-out"
  return authError?.name === "AuthRetryableFetchError" ? "failed" : "signed-out"
}
