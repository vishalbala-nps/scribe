import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useCallback, useMemo, useState } from "react"
import { isMissing, problemOf } from "@/lib/api"
import {
  createFolder,
  deleteFolder,
  type Folder,
  type FolderList,
  listFolders,
  moveFolder,
  renameFolder,
} from "@/lib/data/folders"
import { buildTree, idsWithin, pathTo } from "@/lib/folder-tree"

const FOLDERS = ["folders"]

const notesIn = (folders: Folder[]) =>
  folders.reduce((sum, { noteCount }) => sum + noteCount, 0)

/**
 * Asks the API for all folders and their numbers of notes again. An answer that is
 * already on its way can be too old, so it is not used.
 */
export function reloadFolders(client: QueryClient): Promise<void> {
  void client.cancelQueries({ queryKey: FOLDERS })
  return client.invalidateQueries({ queryKey: FOLDERS })
}

/** All folders, which of them are unfolded, and everything that changes them. */
export function useFolders(openId: string | null) {
  const client = useQueryClient()
  const { data, isError, refetch } = useQuery({
    queryKey: FOLDERS,
    queryFn: ({ signal }) => listFolders(signal),
  })
  const all = data?.folders
  const tree = useMemo(() => buildTree(all ?? []), [all])
  const names = useMemo(
    () => new Map(all?.map(({ id, name }) => [id, name])),
    [all]
  )

  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const unfold = (ids: string[]) =>
    setUnfolded((before) => new Set([...before, ...ids]))
  /** The folder that was open when the tree was last unfolded for it. */
  const [shownId, setShownId] = useState<string | null>(null)
  if (all && openId !== shownId) {
    setShownId(openId)
    // Also after a reload, the open folder can be seen in the tree.
    unfold(
      pathTo(all, openId)
        .slice(0, -1)
        .map(({ id }) => id)
    )
  }

  /** Shows a change at once, and then what the API says. */
  const change = useCallback(
    (how: (list: FolderList) => FolderList) => {
      void client.cancelQueries({ queryKey: FOLDERS })
      client.setQueryData<FolderList>(FOLDERS, (list) => list && how(list))
      void reloadFolders(client)
    },
    [client]
  )

  /** If the API knows something that the tree does not, that is loaded again. */
  async function attempt<T>(action: Promise<T>): Promise<T> {
    try {
      return await action
    } catch (error) {
      if (isMissing(error) || problemOf(error) === "folder-cycle") {
        void reloadFolders(client)
      }
      throw error
    }
  }

  return {
    /** Undefined as long as nothing is known, so this is not "no folders". */
    list: all,
    tree,
    noteCount: data?.noteCount,
    /** How many notes are in no folder. */
    myNoteCount: data && data.noteCount - notesIn(data.folders),
    /** Nothing could be loaded. */
    hasFailed: isError && !data,
    tryAgain: () => void refetch(),
    nameOf: (id: string | null) => (id === null ? undefined : names.get(id)),

    unfolded,
    toggle: (id: string) =>
      setUnfolded((before) => {
        const after = new Set(before)
        if (!after.delete(id)) after.add(id)
        return after
      }),

    create: async (name: string, parentId: string | null) => {
      const folder = await attempt(createFolder(name, parentId))
      change((list) => ({ ...list, folders: [...list.folders, folder] }))
      if (all) unfold(pathTo(all, parentId).map(({ id }) => id))
    },
    rename: async (id: string, name: string) => {
      const folder = await attempt(renameFolder(id, name))
      change((list) => ({
        ...list,
        folders: list.folders.map((old) => (old.id === id ? folder : old)),
      }))
    },
    move: async (id: string, parentId: string | null) => {
      const folder = await attempt(moveFolder(id, parentId))
      change((list) => ({
        ...list,
        folders: list.folders.map((old) => (old.id === id ? folder : old)),
      }))
      if (all) unfold(pathTo(all, parentId).map(({ id }) => id))
    },
    /** Gives the IDs of all folders that are gone now. */
    remove: async (id: string) => {
      const gone = idsWithin(all ?? [], id)
      await deleteFolder(id)
      change(({ folders, noteCount }) => ({
        folders: folders.filter((folder) => !gone.has(folder.id)),
        // Otherwise, these notes would count as notes in no folder for a moment.
        noteCount:
          noteCount - notesIn(folders.filter((folder) => gone.has(folder.id))),
      }))
      return gone
    },
    reload: () => void reloadFolders(client),
    /** Whether the folder still exists, asked just now. */
    exists: async (id: string) => {
      await reloadFolders(client)
      const list = client.getQueryData<FolderList>(FOLDERS)
      return !!list?.folders.some((folder) => folder.id === id)
    },
  }
}

export type Folders = ReturnType<typeof useFolders>
