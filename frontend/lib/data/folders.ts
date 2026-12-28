/** Folders in the API. No other file asks the API for folders. */
import { api, isMissing, required, send } from "@/lib/api"
import type { components } from "@/lib/api/schema"

/** "noteCount" leaves out the notes in its subfolders. */
export type Folder = components["schemas"]["FolderSummary"]
/** All folders by name. Its "noteCount" is the number of all notes. */
export type FolderList = components["schemas"]["FolderList"]

/** The most characters of a name. The API refuses more. */
export const MAX_NAME_LENGTH = 255

export async function listFolders(signal?: AbortSignal): Promise<FolderList> {
  return required(await send(api.GET("/api/v1/folders", { signal })))
}

/** At the top level if "parentId" is null. */
export async function createFolder(
  name: string,
  parentId: string | null
): Promise<Folder> {
  return required(
    await send(api.POST("/api/v1/folders", { body: { name, parentId } }))
  )
}

export async function renameFolder(id: string, name: string): Promise<Folder> {
  return required(
    await send(
      api.PATCH("/api/v1/folders/{id}", {
        params: { path: { id } },
        body: { name },
      })
    )
  )
}

/** To the top level if "parentId" is null. */
export async function moveFolder(
  id: string,
  parentId: string | null
): Promise<Folder> {
  return required(
    await send(
      api.PUT("/api/v1/folders/{id}/parent", {
        params: { path: { id } },
        body: { parentId },
      })
    )
  )
}

/** With everything in it. */
export async function deleteFolder(id: string): Promise<void> {
  try {
    await send(api.DELETE("/api/v1/folders/{id}", { params: { path: { id } } }))
  } catch (error) {
    // Already deleted, for example on another device.
    if (!isMissing(error)) throw error
  }
}
