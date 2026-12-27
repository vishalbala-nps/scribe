import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { PanelLeft } from "lucide-react"
import { useTheme } from "next-themes"
import { useCallback, useEffect, useState } from "react"
import { toast, Toaster } from "sonner"
import { DeleteNoteDialog } from "@/components/dashboard/delete-note-dialog"
import { DraftRecovery } from "@/components/dashboard/draft-recovery"
import { FolderPanel } from "@/components/dashboard/folder-panel"
import { NoteEditor } from "@/components/dashboard/note-editor"
import { NoteList } from "@/components/dashboard/note-list"
import { RecoveryDialog } from "@/components/dashboard/recovery-dialog"
import {
  SingleTab,
  useBeforeLeavingTab,
} from "@/components/dashboard/single-tab"
import { UserMenu } from "@/components/dashboard/user-menu"
import { TitleBar } from "@/components/titlebar"
import { Button } from "@/components/ui/button"
import type { Person } from "@/lib/auth"
import type { NoteText } from "@/lib/autosave/drafts"
import type { RecoveryItem } from "@/lib/autosave/recovery"
import { isMissing, saveNote } from "@/lib/data/notes"
import { useAddress, type View } from "@/lib/use-address"
import { useAutosave } from "@/lib/use-autosave"
import { useNotes } from "@/lib/use-notes"
import { useNewNoteShortcut } from "@/lib/use-shortcut"

/** Text that takes longer to save is offered as a draft in the next tab. */
const LEAVING_TIMEOUT = 3000

/** The width from which the list and the note fit next to each other. */
const isWide = () => window.innerWidth >= 768

const newClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // Coming back to the tab loads the list again, but not all the time.
        staleTime: 30_000,
        // Says at once that something failed. "Try again" is on the screen.
        retry: false,
        // By default, it would wait offline without saying anything.
        networkMode: "always",
        refetchOnReconnect: true,
      },
    },
  })

interface Props {
  person: Person
  /**
   * Is given a function that tells whether text is unsaved, and null when this
   * is no longer on screen.
   */
  onAutosave: (hasUnsaved: (() => boolean) | null) => void
}

/** Everything a signed-in person sees. Needs a React key for each person. */
export function Dashboard(props: Props) {
  return (
    <SingleTab userId={props.person.id}>
      <WithNotes {...props} />
    </SingleTab>
  )
}

function WithNotes(props: Props) {
  // Lives as long as this tab is the one in use, and only in memory.
  const [client] = useState(newClient)
  return (
    <QueryClientProvider client={client}>
      <Panels {...props} />
    </QueryClientProvider>
  )
}

function Panels({ person, onAutosave }: Props) {
  const autosave = useAutosave(person.id, saveNote)
  const notes = useNotes(autosave)
  const { view, noteId, goToPlace, backToList } = useAddress()
  const [panelOpen, setPanelOpen] = useState(isWide)
  const [isCreating, setIsCreating] = useState(false)
  /** The note that is being starred or deleted. */
  const [busyId, setBusyId] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ id: string; title: string } | null>(
    null
  )
  const [newId, setNewId] = useState<string | null>(null)
  const { resolvedTheme } = useTheme()

  useBeforeLeavingTab(
    useCallback(() => autosave.flush(undefined, LEAVING_TIMEOUT), [autosave])
  )
  useEffect(() => {
    onAutosave(() => autosave.hasUnsaved())
    return () => onAutosave(null)
  }, [autosave, onAutosave])
  // Saves a note as soon as it is no longer the open one.
  useEffect(() => {
    if (noteId === null) return
    return () => void autosave.flush(noteId)
  }, [noteId, autosave])
  useEffect(
    () =>
      autosave.onFailed((problem) =>
        toast.error(
          problem === "too-long"
            ? "This text is too long to be saved. It is saved once you shorten it."
            : "Failed to save note"
        )
      ),
    [autosave]
  )

  function openView(next: View) {
    const items =
      next === "all" ? [...notes.starred, ...notes.others] : notes.starred
    goToPlace({
      view: next,
      noteId: isWide() ? (items[0]?.id ?? null) : null,
    })
    if (!isWide()) setPanelOpen(false)
  }

  const createNote = useCallback(
    async (text?: NoteText, folderId: string | null = null) => {
      try {
        const id = await notes
          .create({ ...text, folderId })
          .catch((error: unknown) => {
            // The folder was deleted meanwhile.
            if (folderId === null || !isMissing(error)) throw error
            return notes.create({ ...text, folderId: null })
          })
        // Before the note opens, because the editor only reads it at its start.
        if (!text) setNewId(id)
        // A new note has no star, so it would not be in that list.
        goToPlace({ view: "all", noteId: id })
        return id
      } catch {
        toast.error("Failed to create note")
        return null
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "notes" itself is new each time
    [notes.create, goToPlace]
  )

  const addNote = useCallback(async () => {
    if (isCreating) return
    setIsCreating(true)
    await createNote()
    setIsCreating(false)
  }, [isCreating, createNote])
  useNewNoteShortcut(useCallback(() => void addNote(), [addNote]))

  const openNote = useCallback(
    (note: { id: string }) => goToPlace({ view, noteId: note.id }),
    [view, goToPlace]
  )

  const { star: changeStar } = notes
  const star = useCallback(
    async (note: { id: string; pinned: boolean }) => {
      setBusyId(note.id)
      await changeStar(note.id, !note.pinned).catch((error: unknown) => {
        toast.error(
          isMissing(error)
            ? "This note does not exist any more"
            : "Failed to change the star"
        )
      })
      setBusyId(null)
    },
    [changeStar]
  )

  async function remove(id: string) {
    setAsking(null)
    setBusyId(id)
    const items =
      view === "all" ? [...notes.starred, ...notes.others] : notes.starred
    const index = items.findIndex((note) => note.id === id)
    const next = items[index + 1] ?? items[index - 1]
    try {
      await notes.remove(id)
      // Not if another note was opened meanwhile.
      const open = new URLSearchParams(window.location.search).get("note")
      if (open === id) {
        goToPlace(
          { view, noteId: isWide() ? (next?.id ?? null) : null },
          { replace: true }
        )
      }
    } catch {
      toast.error("Failed to delete note")
    }
    setBusyId(null)
  }

  function restoreDraft({ noteId, text, changed }: RecoveryItem) {
    const patch: Partial<NoteText> = {}
    for (const part of changed) patch[part] = text[part]
    notes.restore(noteId, patch)
    // This tab's own copy has to exist before the old draft is removed.
    autosave.writeDrafts()
    void autosave.flush(noteId)
  }

  const missing = autosave.missing().find((note) => note.id !== busyId)
  function forgetMissing(id: string) {
    notes.forget(id)
    if (noteId === id) goToPlace({ view, noteId: null }, { replace: true })
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TitleBar
        home="/dashboard"
        start={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Folders"
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen(!panelOpen)}
          >
            <PanelLeft className="size-4" />
          </Button>
        }
      >
        <UserMenu email={person.email} autosave={autosave} />
      </TitleBar>
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <FolderPanel
          open={panelOpen}
          view={view}
          onSelect={openView}
          onClose={() => setPanelOpen(false)}
        />
        <NoteList
          notes={notes}
          view={view}
          openId={noteId}
          busyId={busyId}
          isCreating={isCreating}
          onCreate={() => void addNote()}
          onOpen={openNote}
          onStar={star}
          onDelete={setAsking}
        />
        <NoteEditor
          noteId={noteId}
          notes={notes}
          autosave={autosave}
          busy={noteId !== null && noteId === busyId}
          isNew={noteId !== null && noteId === newId}
          onBack={backToList}
          onStar={star}
          onDelete={setAsking}
        />
      </main>

      {/* Not before the API could be reached, because it needs the notes. */}
      {!notes.isLoading && !notes.hasFailed && (
        <DraftRecovery
          autosave={autosave}
          load={notes.load}
          onRestore={restoreDraft}
          onSaveAsNew={async ({ text, folder }) =>
            (await createNote(text, folder)) !== null
          }
        />
      )}
      {missing && (
        <RecoveryDialog
          key={missing.id}
          kind="new"
          text={missing.text}
          onKeep={async () => {
            const id = await createNote(missing.text, missing.folder)
            if (id !== null) notes.forget(missing.id)
          }}
          onDiscard={() => forgetMissing(missing.id)}
        />
      )}
      {asking && (
        <DeleteNoteDialog
          title={asking.title}
          onDelete={() => void remove(asking.id)}
          onCancel={() => setAsking(null)}
        />
      )}
      <Toaster
        richColors
        position="top-right"
        theme={resolvedTheme === "dark" ? "dark" : "light"}
      />
    </div>
  )
}
