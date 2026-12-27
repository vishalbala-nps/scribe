import { expect, it } from "vitest"
import type { NoteSummary } from "@/lib/data/notes"
import { groupByDate, shortTime } from "@/lib/note-dates"

// Times without a zone are local, so the result is the same on every computer.
const now = new Date("2026-03-10T15:00:00")

it("shows the time today, then Yesterday, then the date", () => {
  expect(shortTime("2026-03-10T09:05:00", now)).toBe("9:05 AM")
  expect(shortTime("2026-03-10T00:00:00", now)).toBe("12:00 AM")
  expect(shortTime("2026-03-09T23:59:00", now)).toBe("Yesterday")
  expect(shortTime("2026-03-08T12:00:00", now)).toBe("Mar 8")
})

it("puts notes under the heading of their last edit", () => {
  const notes = [
    "2026-03-11T01:00:00", // The clock of this computer is behind.
    "2026-03-10T00:00:00",
    "2026-03-09T00:00:00",
    "2026-03-03T00:00:00",
    "2026-03-02T23:59:00",
    "2020-01-01T00:00:00",
  ].map((updatedAt) => ({ updatedAt }) as NoteSummary)
  const groups = groupByDate(notes, now)
  expect(groups.map(({ label, notes }) => [label, notes.length])).toEqual([
    ["Today", 2],
    ["Yesterday", 1],
    ["Previous 7 Days", 1],
    ["Previous 30 Days", 1],
    ["Older", 1],
  ])
  expect(groupByDate(notes.slice(5), now).map((g) => g.label)).toEqual([
    "Older",
  ])
})
