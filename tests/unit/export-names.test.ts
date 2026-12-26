import { expect, it } from "vitest"
import { exportPaths, uniqueNames } from "@/lib/export-names"
import type { Folder, Note } from "@/lib/types"

const files = (...names: string[]) =>
  uniqueNames(names.map((name) => ({ name, extension: ".md" })))
const note = (id: number, title: string, folder: number | null = null): Note => ({
  id, title, folder, content: "", pinned: false, created_at: "",
})
const folder = (id: number, name: string, parent_id: number | null = null): Folder => ({
  id, name, parent_id, created_at: "",
})
const paths = (notes: Note[], folders: Folder[]) => exportPaths(notes, folders).map((e) => e.path)

it("numbers repeated names, ignoring case", () => {
  expect(files("Work", "work", "WORK")).toEqual(["Work.md", "work (2).md", "WORK (3).md"])
})
it("does not reuse a title that looks like a generated one", () => {
  expect(files("A", "A", "A (2)")).toEqual(["A.md", "A (3).md", "A (2).md"])
})
it("replaces names that are unsafe or empty", () => {
  expect(files("a/b", "..", "", ".")).toEqual([
    "a_b.md", "Untitled.md", "Untitled (2).md", "Untitled (3).md",
  ])
})
it("shortens very long names and keeps them apart", () => {
  const [a, b] = files("é".repeat(500), "é".repeat(500))
  expect(Buffer.byteLength(b)).toBeLessThan(255)
  expect(a).not.toBe(b)
})
it("keeps folders with the same name apart, and a folder apart from a note", () => {
  expect(
    paths([note(1, "A", 1), note(2, "A", 2), note(3, "x")], [folder(1, "Work"), folder(2, "Work"), folder(3, "x.md")])
  ).toEqual(["Work/A.md", "Work (2)/A.md", "x (2).md"])
})
it("exports notes from folders that are in a loop or have no parent", () => {
  expect(
    paths(
      [note(1, "Loop", 1), note(2, "Orphan", 3), note(3, "Gone", 99)],
      [folder(1, "A", 2), folder(2, "B", 1), folder(3, "C", 98)]
    ).sort()
  ).toEqual(["Gone.md", "Loop.md", "Orphan.md"])
})
