import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { PanelLeft } from "lucide-react"
import { useTheme } from "next-themes"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast, Toaster } from "sonner"
import { ConflictDialog } from "@/components/dashboard/conflict-dialog"
import { DeleteNoteDialog } from "@/components/dashboard/delete-note-dialog"
import { DraftRecovery } from "@/components/dashboard/draft-recovery"
import {
  FolderDialogs,
  type FolderQuestion,
} from "@/components/dashboard/folder-dialogs"
import type { FolderAction } from "@/components/dashboard/folder-menu"
import { FolderPanel } from "@/components/dashboard/folder-panel"
import { ImportNotes } from "@/components/dashboard/import-notes"
import { NoteEditor } from "@/components/dashboard/note-editor"
import { NoteList } from "@/components/dashboard/note-list"
import { RecoveryDialog } from "@/components/dashboard/recovery-dialog"
import { SearchField } from "@/components/dashboard/search-field"
import {
  SingleTab,
  useBeforeLeavingTab,
} from "@/components/dashboard/single-tab"
import { UserMenu } from "@/components/dashboard/user-menu"
import { TitleBar } from "@/components/titlebar"
import { Button } from "@/components/ui/button"
import { isMissing } from "@/lib/api"
import type { Person } from "@/lib/auth"
import type { NoteText } from "@/lib/autosave/drafts"
import type { RecoveryItem } from "@/lib/autosave/recovery"
import type { Folder } from "@/lib/data/folders"
import { saveNote } from "@/lib/data/notes"
import { download, fileNameOf } from "@/lib/download"
import { folderMessage } from "@/lib/folder-messages"
import { idsWithin, pathTo } from "@/lib/folder-tree"
import { folderFor, listOf, MY_NOTES } from "@/lib/my-notes"
import {
  ALL_NOTES,
  currentPlace,
  isSameList,
  type ListPlace,
  useAddress,
} from "@/lib/use-address"
import { useAutosave } from "@/lib/use-autosave"
import type { Dragged } from "@/lib/use-drag"
import { useFolders } from "@/lib/use-folders"
import { type NoteToMove, useMove } from "@/lib/use-move"
import { useNotes } from "@/lib/use-notes"
import { useSearch } from "@/lib/use-search"
import { useShortcut } from "@/lib/use-shortcut"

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
  const { view, folderId, noteId, goToPlace, backToList } = useAddress()
  const search = useSearch({ view, folderId })
  const searchField = useRef<HTMLInputElement>(null)
  const notes = useNotes(autosave, { view, folderId }, search.term)
  const folders = useFolders(folderId)
  const move = useMove(notes, folders, autosave)
  const [panelOpen, setPanelOpen] = useState(isWide)
  const [isCreating, setIsCreating] = useState(false)
  /** The note that is being starred, moved or deleted. */
  const [busyId, setBusyId] = useState<string | null>(null)
  /** The folder that is being deleted. */
  const [busyFolderId, setBusyFolderId] = useState<string | null>(null)
  const [question, setQuestion] = useState<FolderQuestion | null>(null)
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

  /** Next to the list there is room for a note, so its first one is opened. */
  async function openFirst(list: ListPlace) {
    if (!isWide()) return
    // If the list cannot be loaded, it says so itself.
    const first = await notes.firstOf(list).catch(() => null)
    const now = currentPlace()
    if (first !== null && isSameList(now, list) && now.noteId === null) {
      goToPlace({ ...list, noteId: first }, { replace: true })
    }
  }

  function openList(list: ListPlace) {
    search.end()
    goToPlace({ ...list, noteId: null })
    if (!isWide()) setPanelOpen(false)
    void openFirst(list)
  }

  const { create, load } = notes
  const { end: endSearch } = search
  const createNote = useCallback(
    async (text?: NoteText, inFolder: string | null = null) => {
      try {
        const note = await create({ ...text, folderId: inFolder }).catch(
          async (error: unknown) => {
            if (inFolder === null || !isMissing(error)) throw error
            const note = await create({ ...text, folderId: null })
            toast.error(
              `The folder does not exist any more. The note is in ${MY_NOTES}.`
            )
            return note
          }
        )
        // Before the note opens, because the editor only reads it at its start.
        if (!text) setNewId(note.id)
        // It would be hidden if the search does not find it.
        endSearch()
        // All Notes has every note. Otherwise, the list that it is in is opened: it
        // has no star, and its folder can be another one than the open one.
        const isInAll = isSameList(currentPlace(), ALL_NOTES)
        goToPlace({
          view: "all",
          folderId: isInAll ? null : listOf(note.folderId),
          noteId: note.id,
        })
        return note.id
      } catch {
        toast.error("Failed to create note")
        return null
      }
    },
    [create, endSearch, goToPlace]
  )

  const addNote = useCallback(async () => {
    if (isCreating) return
    setIsCreating(true)
    await createNote(undefined, folderFor(currentPlace().folderId))
    setIsCreating(false)
  }, [isCreating, createNote])
  useShortcut(
    "N",
    useCallback(() => void addNote(), [addNote])
  )
  useShortcut(
    "F",
    useCallback(() => {
      searchField.current?.focus()
      searchField.current?.select()
    }, [])
  )

  const openNote = useCallback(
    (note: { id: string }) => goToPlace({ view, folderId, noteId: note.id }),
    [view, folderId, goToPlace]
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

  const downloadNote = useCallback(
    async ({ id }: { id: string }) => {
      try {
        const note = await load(id)
        if (!note) return toast.error("This note does not exist any more")
        // Only the text, as in the zip with all notes. The title is the name.
        const { title, content } = autosave.textOf(id) ?? note
        const file = new Blob([content], { type: "text/markdown" })
        download(fileNameOf(title), file)
      } catch {
        toast.error("Failed to download the note")
      }
    },
    [autosave, load]
  )

  async function remove(id: string) {
    setAsking(null)
    setBusyId(id)
    const { items } = notes
    const index = items.findIndex((note) => note.id === id)
    const next = items[index + 1] ?? items[index - 1]
    try {
      await notes.remove(id)
      // Not if another note was opened meanwhile.
      const now = currentPlace()
      if (now.noteId === id) {
        goToPlace(
          { ...now, noteId: isWide() ? (next?.id ?? null) : null },
          { replace: true }
        )
      }
    } catch {
      toast.error("Failed to delete note")
    }
    setBusyId(null)
  }

  const askToMove = useCallback(
    (note: NoteToMove) => setQuestion({ about: "move-note", note }),
    []
  )

  async function drop(what: Dragged, to: string | null) {
    if (what.kind === "note") setBusyId(what.note.id)
    const message =
      what.kind === "note"
        ? await move.moveNote(what.note, to)
        : await move.moveFolder(what.folder, to)
    if (message) toast.error(message)
    if (what.kind === "note") setBusyId(null)
  }

  /** Without a folder, it is about My Notes. */
  function actOnFolder(action: FolderAction, folder: Folder | null) {
    if (action === "new-note") {
      search.end()
      goToPlace({
        view: "all",
        folderId: listOf(folder?.id ?? null),
        noteId: null,
      })
      if (!isWide()) setPanelOpen(false)
      void addNote()
    } else if (action === "new-folder") {
      setQuestion({ about: action, parent: folder })
    } else if (folder) {
      // The question says how many notes are in it.
      if (action === "delete") folders.reload()
      setQuestion({ about: action, folder })
    }
  }

  async function removeFolder({ id }: Folder) {
    setQuestion(null)
    setBusyFolderId(id)
    try {
      // Otherwise, text typed just now would be offered again as a new note.
      const inside = idsWithin(folders.list ?? [], id)
      await notes.flushFolders(inside, LEAVING_TIMEOUT)
      const gone = await folders.remove(id)
      const now = currentPlace()
      const listIsGone = now.folderId !== null && gone.has(now.folderId)
      const noteIsGone =
        now.noteId !== null && notes.openedIn(gone).includes(now.noteId)
      const list = listIsGone ? ALL_NOTES : now
      if (listIsGone || noteIsGone) {
        goToPlace({ ...list, noteId: null }, { replace: true })
      }
      notes.forgetFolders(gone)
      if (listIsGone || noteIsGone) void openFirst(list)
    } catch (error) {
      toast.error(folderMessage(error))
    }
    setBusyFolderId(null)
  }

  /** For example "Work › Trips". */
  function locationOf(id: string | null) {
    if (id === null) return MY_NOTES
    if (!folders.list) return undefined
    const path = pathTo(folders.list, id)
    if (path.length === 0) return "In a deleted folder"
    return path.map(({ name }) => name).join(" › ")
  }

  function restoreDraft({ noteId, text, changed, version }: RecoveryItem) {
    const patch: Partial<NoteText> = {}
    for (const part of changed) patch[part] = text[part]
    notes.restore(noteId, patch, version)
    // This tab's own copy has to exist before the old draft is removed.
    autosave.writeDrafts()
    void autosave.flush(noteId)
  }

  const missing = autosave.missing().find((note) => note.id !== busyId)
  // One question at a time.
  const conflict = missing
    ? undefined
    : autosave.conflicts().find((note) => note.id !== busyId)
  function forgetMissing(id: string) {
    notes.forget(id)
    if (noteId === id) {
      goToPlace({ view, folderId, noteId: null }, { replace: true })
    }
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
        <UserMenu person={person} autosave={autosave} />
      </TitleBar>
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <FolderPanel
          open={panelOpen}
          place={search.term ? null : { view, folderId }}
          folders={folders}
          busyId={busyFolderId}
          onSelect={openList}
          onNewFolder={() => setQuestion({ about: "new-folder", parent: null })}
          onAction={actOnFolder}
          onDrop={(what, to) => void drop(what, to)}
          onClose={() => setPanelOpen(false)}
        />
        <NoteList
          notes={notes}
          folders={folders}
          place={{ view, folderId }}
          search={search}
          searchField={
            <SearchField
              search={search}
              busy={search.isWaiting || (!!search.term && notes.isOld)}
              inputRef={searchField}
              // Otherwise, text that was typed just now would not be found.
              onFocus={() => void autosave.flush()}
            />
          }
          importButton={
            <ImportNotes
              into={folderFor(folderId)}
              nameOf={folders.nameOf}
              onOne={({ title, content }, into) =>
                createNote({ title, content }, into)
              }
              onImported={notes.reload}
            />
          }
          openId={noteId}
          busyId={busyId}
          isCreating={isCreating}
          onCreate={() => void addNote()}
          onOpen={openNote}
          onStar={star}
          onMove={askToMove}
          onDownload={downloadNote}
          onDelete={setAsking}
          onOpenList={openList}
          onFolderAction={actOnFolder}
        />
        <NoteEditor
          noteId={noteId}
          notes={notes}
          autosave={autosave}
          busy={noteId !== null && noteId === busyId}
          isNew={noteId !== null && noteId === newId}
          folders={folders.list}
          onOpenFolder={(id) => {
            search.end()
            goToPlace({ view: "all", folderId: listOf(id), noteId })
          }}
          onBack={backToList}
          onStar={star}
          onMove={askToMove}
          onDelete={setAsking}
        />
      </main>

      {/* Not before the API could be reached, because it needs the notes. */}
      {!notes.isLoading && !notes.hasFailed && (
        <DraftRecovery
          autosave={autosave}
          load={notes.load}
          locationOf={locationOf}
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
          location={locationOf(missing.folder)}
          onKeep={async () => {
            const id = await createNote(missing.text, missing.folder)
            if (id !== null) notes.forget(missing.id)
          }}
          onDiscard={() => forgetMissing(missing.id)}
        />
      )}
      {conflict && (
        <ConflictDialog
          key={`${conflict.id} ${conflict.theirs.version}`}
          mine={conflict.text}
          theirs={conflict.theirs}
          location={locationOf(conflict.theirs.folderId)}
          onCopy={async () => {
            const { text, theirs } = conflict
            const id = await createNote(text, theirs.folderId)
            if (id !== null) notes.takeOver(theirs)
          }}
          onUseTheirs={() => notes.takeOver(conflict.theirs)}
          onKeepMine={() => autosave.keepMine(conflict.id)}
        />
      )}
      {asking && (
        <DeleteNoteDialog
          title={asking.title}
          onDelete={() => void remove(asking.id)}
          onCancel={() => setAsking(null)}
        />
      )}
      {question && (
        <FolderDialogs
          question={question}
          folders={folders}
          move={move}
          onDelete={(folder) => void removeFolder(folder)}
          onClose={() => setQuestion(null)}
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
