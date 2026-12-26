import { describe, expect, it } from "vitest"
import { buildFolderTree, folderPath } from "@/lib/tree"
import type { Folder } from "@/lib/types"

function folder(id: number, name: string, parent_id: number | null): Folder {
  return { id, name, parent_id, created_at: "2026-01-01T00:00:00Z" }
}

describe("buildFolderTree", () => {
  it("returns an empty tree when there are no folders", () => {
    expect(buildFolderTree([])).toEqual([])
  })

  it("nests folders at any depth, even when a child is listed first", () => {
    const tree = buildFolderTree([
      folder(3, "Grandchild", 2),
      folder(2, "Child", 1),
      folder(1, "Parent", null),
    ])

    expect(tree.map((n) => n.name)).toEqual(["Parent"])
    expect(tree[0].children.map((n) => n.name)).toEqual(["Child"])
    expect(tree[0].children[0].children.map((n) => n.name)).toEqual([
      "Grandchild",
    ])
  })

  it("keeps siblings in the order they were given", () => {
    const tree = buildFolderTree([
      folder(1, "A", null),
      folder(2, "B", null),
      folder(4, "A2", 1),
      folder(3, "A1", 1),
    ])

    expect(tree.map((n) => n.name)).toEqual(["A", "B"])
    expect(tree[0].children.map((n) => n.name)).toEqual(["A2", "A1"])
  })

  it("does not change the folders it is given", () => {
    const folders = [folder(1, "A", null), folder(2, "B", 1)]
    const before = structuredClone(folders)
    buildFolderTree(folders)
    expect(folders).toEqual(before)
  })
})

describe("folderPath", () => {
  it("lists the folders from the outside in", () => {
    const folders = [folder(1, "Work", null), folder(2, "Trips", 1)]
    expect(folderPath(folders, 2).map((f) => f.name)).toEqual(["Work", "Trips"])
    expect(folderPath(folders, null)).toEqual([])
  })

  it("ends when folders are in a loop", () => {
    const folders = [folder(1, "A", 2), folder(2, "B", 1)]
    expect(folderPath(folders, 1).map((f) => f.name)).toEqual(["B", "A"])
  })
})
