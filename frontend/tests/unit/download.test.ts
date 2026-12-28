import { expect, it } from "vitest"
import { fileNameOf } from "@/lib/download"

it.each([
  ["Plan", "Plan.md"],
  ["a.b", "a.b.md"],
  ["1/2: what?", "1_2_ what_.md"],
  ["../../etc", ".._.._etc.md"],
  ["", "Untitled.md"],
  ["  ", "Untitled.md"],
  ["..", "Untitled.md"],
  ["half \ud83c", "half _.md"],
  ["\u00f6".repeat(150), "\u00f6".repeat(100) + ".md"],
])("the file of the note %j is called %j", (title, name) => {
  expect(fileNameOf(title)).toBe(name)
})
