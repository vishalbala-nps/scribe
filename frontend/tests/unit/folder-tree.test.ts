import { expect, it } from "vitest"
import type { Folder } from "@/lib/data/folders"
import { buildTree, idsWithin, pathTo, whatIsDeleted } from "@/lib/folder-tree"

const folder = (
  id: string,
  parentId: string | null = null,
  noteCount = 0
): Folder => ({ id, name: `F${id}`, parentId, noteCount })
const names = (folders: Folder[]) => folders.map(({ name }) => name)

it("puts folders into each other at any depth, in the order they were given", () => {
  const given = [
    folder("3", "2"),
    folder("2", "1"),
    folder("1"),
    folder("4", "1"),
    folder("0"),
  ]
  const before = structuredClone(given)
  const tree = buildTree(given)
  expect(names(tree)).toEqual(["F1", "F0"])
  expect(names(tree[0].children)).toEqual(["F2", "F4"])
  expect(names(tree[0].children[0].children)).toEqual(["F3"])
  expect(given).toEqual(before)
  expect(buildTree([])).toEqual([])
})
it("shows a folder at the top if its parent is not there", () => {
  expect(names(buildTree([folder("1", "gone")]))).toEqual(["F1"])
})
it("gives the way to a folder from the outside in", () => {
  const folders = [folder("1"), folder("2", "1"), folder("3", "2")]
  expect(names(pathTo(folders, "3"))).toEqual(["F1", "F2", "F3"])
  expect(pathTo(folders, null)).toEqual([])
  expect(pathTo(folders, "gone")).toEqual([])
})
it("ends when folders are in a loop", () => {
  const folders = [folder("1", "2"), folder("2", "1")]
  expect(names(pathTo(folders, "1"))).toEqual(["F2", "F1"])
  expect([...idsWithin(folders, "1")].sort()).toEqual(["1", "2"])
})
it("finds everything inside a folder, and nothing next to it", () => {
  const folders = [folder("3", "2"), folder("2", "1"), folder("1"), folder("4")]
  expect([...idsWithin(folders, "1")].sort()).toEqual(["1", "2", "3"])
  expect([...idsWithin(folders, "4")]).toEqual(["4"])
})
it("says what a deletion takes with it", () => {
  const folders = [
    folder("1", null, 1),
    folder("2", "1", 3),
    folder("3", "2"),
    folder("4", null, 9),
    folder("5"),
    folder("6", null, 1),
  ]
  expect(whatIsDeleted(folders[0], folders)).toBe(
    "“F1”, 2 subfolders and 4 notes"
  )
  expect(whatIsDeleted(folders[1], folders)).toBe(
    "“F2”, 1 subfolder and 3 notes"
  )
  expect(whatIsDeleted(folders[4], folders)).toBe("“F5”")
  expect(whatIsDeleted(folders[5], folders)).toBe("“F6” and 1 note")
})
