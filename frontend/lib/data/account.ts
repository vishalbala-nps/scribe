/** What the API does with a whole account. */
import { api, required, send, sendSlowly } from "@/lib/api"

/** A zip with all notes. Fails if the download breaks off, so it is never half. */
export async function exportNotes(): Promise<Blob> {
  // The API description calls every file a "string".
  const zip: unknown = required(
    await send(
      api.GET("/api/v1/export", { parseAs: "blob", fetch: sendSlowly })
    )
  )
  return zip as Blob
}

/** Deletes the person at Firebase and in the database, with all notes and folders. */
export async function deleteAccount(): Promise<void> {
  await send(api.DELETE("/api/v1/account"))
}
