import { expect, it } from "vitest"
import { initialsOf } from "@/lib/initials"

it.each([
  ["Ada", "A"],
  ["ada lovelace", "AL"],
  ["  Ada   King Lovelace ", "AK"],
  ["ada@example.test", "A"],
  ["🎉 Party", "🎉P"],
  ["👩‍💻 Ada", "👩‍💻A"],
  ["", ""],
])("%s gives %s", (name, initials) => {
  expect(initialsOf(name)).toBe(initials)
})
