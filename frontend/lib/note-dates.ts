import type { NoteSummary } from "@/lib/data/notes"

/** Midnight at the start of a day, in the time zone of the browser. */
function startOfDay(date: Date, daysAgo = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysAgo)
}

/** For the list: a time today, "Yesterday", or a date. */
export function shortTime(time: string, now = new Date()): string {
  const date = new Date(time)
  if (date >= startOfDay(now)) {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })
  }
  if (date >= startOfDay(now, 1)) return "Yesterday"
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export const longTime = (time: string) =>
  new Date(time).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })

/** Puts notes under headings by their last edit. Leaves out empty headings. */
export function groupByDate(notes: NoteSummary[], now = new Date()) {
  const groups = [
    { label: "Today", from: startOfDay(now) },
    { label: "Yesterday", from: startOfDay(now, 1) },
    { label: "Previous 7 Days", from: startOfDay(now, 7) },
    { label: "Previous 30 Days", from: startOfDay(now, 30) },
    { label: "Older", from: new Date(-8.64e15) },
  ].map((group) => ({ ...group, notes: [] as NoteSummary[] }))
  for (const note of notes) {
    const date = new Date(note.updatedAt)
    groups.find((group) => date >= group.from)?.notes.push(note)
  }
  return groups.filter((group) => group.notes.length > 0)
}
