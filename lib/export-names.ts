import { buildFolderTree } from "@/lib/tree"
import type { Folder, FolderNode, Note } from "@/lib/types"

/** Most systems refuse names over 255 bytes. This leaves room for a suffix. */
const MAX_NAME_BYTES = 200

function sanitize(name: string) {
  let safe = name
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_")
    .trim()
  if (/^\.*$/.test(safe)) safe = "Untitled"
  while (Buffer.byteLength(safe) > MAX_NAME_BYTES) {
    safe = [...safe].slice(0, -1).join("")
  }
  return safe
}

/** Windows and macOS treat these as the same name. */
const comparable = (name: string) => name.normalize("NFC").toLowerCase()

/**
 * Names that can sit in one folder together. The first use of a name keeps it.
 * Later ones get " (2)", " (3)" and so on, skipping names that exist anyway.
 */
export function uniqueNames(items: { name: string; extension: string }[]): string[] {
  const wanted = items.map(({ name, extension }) => ({ base: sanitize(name), extension }))
  const original = new Set(wanted.map(({ base, extension }) => comparable(base + extension)))
  const used = new Set<string>()
  return wanted.map(({ base, extension }) => {
    let name = base + extension
    for (let n = 2; used.has(comparable(name)); n++) {
      const candidate = `${base} (${n})${extension}`
      if (!original.has(comparable(candidate))) name = candidate
    }
    used.add(comparable(name))
    return name
  })
}

/** A path for every note. No two notes ever get the same path. */
export function exportPaths(notes: Note[], folders: Folder[]): { path: string; note: Note }[] {
  const byFolder = Map.groupBy(notes, (note) => note.folder)
  const result: { path: string; note: Note }[] = []

  function add(prefix: string, children: FolderNode[], notesHere: Note[]) {
    const names = uniqueNames([
      ...children.map(({ name }) => ({ name, extension: "" })),
      ...notesHere.map(({ title }) => ({ name: title, extension: ".md" })),
    ])
    children.forEach((folder, i) => {
      add(`${prefix}${names[i]}/`, folder.children, byFolder.get(folder.id) ?? [])
    })
    notesHere.forEach((note, i) => {
      result.push({ path: prefix + names[children.length + i], note })
    })
  }

  // Folders in a loop, or whose parent is missing, are not part of the tree.
  // Their notes go to the top level, so that the export has every note.
  const tree = buildFolderTree(folders)
  const reachable = new Set<number | null>([null])
  const visit = (nodes: FolderNode[]) => {
    for (const node of nodes) {
      reachable.add(node.id)
      visit(node.children)
    }
  }
  visit(tree)
  add("", tree, notes.filter((note) => note.folder === null || !reachable.has(note.folder)))
  return result
}
