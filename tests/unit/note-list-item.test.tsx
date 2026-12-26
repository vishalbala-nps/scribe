import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ComponentProps } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatNoteTime, NoteListItem } from "@/components/note-list-item"
import type { Note } from "@/lib/types"

const note: Note = {
  id: 1,
  title: "Shopping",
  content: "Milk and eggs",
  pinned: false,
  created_at: "2026-01-05T10:00:00Z",
  folder: null,
}

function renderItem(props: Partial<ComponentProps<typeof NoteListItem>> = {}) {
  const handlers = {
    onClick: vi.fn(),
    onDelete: vi.fn(),
    onTogglePin: vi.fn(),
    onMoveRequest: vi.fn(),
  }
  render(
    <NoteListItem
      note={note}
      active={false}
      isDeleting={false}
      isPinning={false}
      folderName={null}
      {...handlers}
      {...props}
    />
  )
  return handlers
}

describe("NoteListItem", () => {
  it("shows the title, the content and the folder name", () => {
    renderItem({ folderName: "Home" })
    expect(screen.getByText("Shopping")).toBeDefined()
    expect(screen.getByText("Milk and eggs")).toBeDefined()
    expect(screen.getByText("Home")).toBeDefined()
  })

  it("shows placeholders for an empty note", () => {
    renderItem({ note: { ...note, title: "", content: "" } })
    expect(screen.getByText("No Title")).toBeDefined()
    expect(screen.getByText("No additional text")).toBeDefined()
  })

  it("calls onClick when clicked", async () => {
    const { onClick } = renderItem()
    await userEvent.click(screen.getByRole("button"))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it("cannot be clicked while the note is being deleted", async () => {
    const { onClick } = renderItem({ isDeleting: true })
    await userEvent.click(screen.getByRole("button"))
    expect(onClick).not.toHaveBeenCalled()
  })

  it.each([
    ["Star", "onTogglePin"],
    ["Move to…", "onMoveRequest"],
    ["Delete", "onDelete"],
  ] as const)("runs only its own action for %s in the menu", async (label, called) => {
    const handlers = renderItem()
    fireEvent.contextMenu(screen.getByRole("button"))
    await userEvent.click(await screen.findByRole("menuitem", { name: label }))
    for (const [name, handler] of Object.entries(handlers)) {
      expect(handler, name).toHaveBeenCalledTimes(name === called ? 1 : 0)
    }
  })

  it("offers Unstar for a starred note", async () => {
    renderItem({ note: { ...note, pinned: true } })
    fireEvent.contextMenu(screen.getByRole("button"))
    expect(await screen.findByRole("menuitem", { name: "Unstar" })).toBeDefined()
  })
})

describe("formatNoteTime", () => {
  // Local times without a zone, so the result is the same on every computer.
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-03-10T15:00:00"))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("shows the time today, then Yesterday, then the date", () => {
    expect(formatNoteTime("2026-03-10T09:05:00")).toBe("9:05 AM")
    expect(formatNoteTime("2026-03-09T23:59:00")).toBe("Yesterday")
    expect(formatNoteTime("2026-03-08T12:00:00")).toBe("Mar 8")
  })
})
