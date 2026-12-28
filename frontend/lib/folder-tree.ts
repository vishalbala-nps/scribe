import type { Folder } from "@/lib/data/folders"

export interface FolderNode extends Folder {
  children: FolderNode[]
}

/** Puts folders into each other. Those next to each other keep their order. */
export function buildTree(folders: Folder[]): FolderNode[] {
  const nodes = new Map<string, FolderNode>(
    folders.map((folder) => [folder.id, { ...folder, children: [] }])
  )
  const top: FolderNode[] = []
  for (const node of nodes.values()) {
    const parent = node.parentId === null ? null : nodes.get(node.parentId)
    // Without its parent, a folder is better at the top than nowhere.
    ;(parent?.children ?? top).push(node)
  }
  return top
}

/** A folder and the folders it is in, the outermost first. */
export function pathTo(folders: Folder[], id: string | null): Folder[] {
  const path: Folder[] = []
  let current = folders.find((folder) => folder.id === id)
  // The API allows no loops. If there was one, this would never end.
  while (current && !path.includes(current)) {
    path.unshift(current)
    const parentId: string | null = current.parentId
    current = folders.find((folder) => folder.id === parentId)
  }
  return path
}

/** The IDs of a folder and of everything inside it, at any depth. */
export function idsWithin(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id])
  // Grows on the way, until the last folder has nothing inside.
  for (const outer of ids) {
    for (const { id, parentId } of folders) {
      if (parentId === outer) ids.add(id)
    }
  }
  return ids
}

/** For example "“Work”, 2 subfolders and 14 notes". */
export function whatIsDeleted(folder: Folder, all: Folder[]): string {
  const ids = idsWithin(all, folder.id)
  const notes = all
    .filter(({ id }) => ids.has(id))
    .reduce((sum, { noteCount }) => sum + noteCount, 0)
  const parts = [`“${folder.name}”`]
  for (const [number, what] of [
    [ids.size - 1, "subfolder"],
    [notes, "note"],
  ] as const) {
    if (number > 0) parts.push(`${number} ${what}${number === 1 ? "" : "s"}`)
  }
  const last = parts.pop()
  return parts.length > 0 ? `${parts.join(", ")} and ${last}` : `${last}`
}
