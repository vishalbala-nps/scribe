import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useCallback, useEffect, useMemo } from "react"
import type { Autosave, NotePatch } from "@/lib/autosave/autosave"
import type { NoteText } from "@/lib/autosave/drafts"
import {
  createNote,
  deleteNote,
  isMissing,
  listNotes,
  type NewNote,
  type Note,
  type NotePage,
  type NoteSummary,
  openNote,
  previewOf,
  setPinned,
  summaryOf,
} from "@/lib/data/notes"
import { useAutosaveStatus } from "@/lib/use-autosave"

/** "loaded" changes when the text comes from the API again, not when it is saved. */
export type LoadedNote = Note & { loaded: number }
type List = InfiniteData<NotePage, number>

const LISTS = ["notes"]
const listKey = (pinned: boolean) => [...LISTS, { pinned }]
const noteKey = (id: string) => ["note", id]

const time = (note: { updatedAt: string }) => Date.parse(note.updatedAt)
let loads = 0

/** Starred notes and all others are two lists, so both can be loaded in pages. */
function useList(pinned: boolean) {
  return useInfiniteQuery({
    queryKey: listKey(pinned),
    queryFn: ({ pageParam: page, signal }) =>
      listNotes({ pinned, page }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, _, page) => (last.hasMore ? page + 1 : undefined),
  })
}

/**
 * The notes of a list, the newest edit first, with the text that is on screen
 * but not saved yet.
 */
function itemsOf(list: List | undefined, autosave: Autosave): NoteSummary[] {
  const items = new Map<string, NoteSummary>()
  for (const note of list?.pages.flatMap((page) => page.items) ?? []) {
    // An edit can move a note to an earlier page while the next one is loaded.
    if (items.has(note.id)) continue
    const text = autosave.textOf(note.id)
    items.set(
      note.id,
      text
        ? { ...note, title: text.title, preview: previewOf(text.content) }
        : note
    )
  }
  return [...items.values()].sort((a, b) => time(b) - time(a))
}

function without(list: List, id: string): List {
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: page.items.filter((note) => note.id !== id),
    })),
  }
}

function withNote(list: List, note: NoteSummary): List {
  const [first, ...rest] = list.pages
  return {
    ...list,
    pages: [{ ...first, items: [note, ...first.items] }, ...rest],
  }
}

/** The lists of notes, and everything that changes them. */
export function useNotes(autosave: Autosave) {
  useAutosaveStatus(autosave)
  const client = useQueryClient()
  const starred = useList(true)
  const others = useList(false)

  // People star few notes, and all of them are shown at the top.
  const { hasNextPage, isFetching, isError, fetchNextPage } = starred
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage()
  }, [hasNextPage, isFetching, isError, fetchNextPage])

  const version = autosave.getVersion()
  const starredItems = useMemo(
    () => itemsOf(starred.data, autosave),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "version" stands for what is in autosave
    [starred.data, autosave, version]
  )
  const otherItems = useMemo(
    () => itemsOf(others.data, autosave),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "version" stands for what is in autosave
    [others.data, autosave, version]
  )

  /**
   * Changes both lists here, without asking the API. An answer that is already on
   * its way does not know this change and would undo it, so it is asked for again.
   *
   * "reload" is for when notes left a list: every later note has moved up by one,
   * so the next page would skip one.
   */
  const changeLists = useCallback(
    (
      change: (list: List, pinned: boolean) => List,
      { reload = false } = {}
    ) => {
      const loading = client.isFetching({ queryKey: LISTS }) > 0
      void client.cancelQueries({ queryKey: LISTS })
      for (const pinned of [true, false]) {
        client.setQueryData<List>(
          listKey(pinned),
          (list) => list && change(list, pinned)
        )
      }
      if (loading || reload) {
        void client.invalidateQueries({ queryKey: LISTS })
      }
    },
    [client]
  )

  const putInList = useCallback(
    (note: NoteSummary, options?: { reload: boolean }) =>
      changeLists((list, pinned) => {
        const rest = without(list, note.id)
        return pinned === note.pinned ? withNote(rest, note) : rest
      }, options),
    [changeLists]
  )

  const cached = useCallback(
    (id: string) => client.getQueryData<LoadedNote | null>(noteKey(id)),
    [client]
  )

  /** For a note that is gone: takes it out of the lists. */
  const forget = useCallback(
    (id: string) => {
      autosave.drop(id)
      client.setQueryData(noteKey(id), null)
      changeLists((list) => without(list, id), { reload: true })
    },
    [autosave, client, changeLists]
  )

  useEffect(
    () =>
      autosave.onSaved((id, patch, savedAt) => {
        const note = cached(id)
        if (!note) return
        const saved = { ...note, ...patch, updatedAt: savedAt }
        client.setQueryData(noteKey(id), saved)
        putInList(summaryOf(saved))
      }),
    [autosave, cached, client, putInList]
  )

  /** Reads one note, from memory if it was opened before. */
  const noteOptions = useCallback(
    (id: string) => ({
      queryKey: noteKey(id),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const note = await openNote(id, signal)
        const old = cached(id)
        // Never replaces what somebody is typing, or has just saved.
        if (old && autosave.textOf(id)) return old
        if (old && note && time(old) >= time(note)) return old
        return note && { ...note, loaded: ++loads }
      },
      // useOpenNote below says when to load it again.
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
    [autosave, cached]
  )

  const load = useCallback(
    (id: string) => client.fetchQuery(noteOptions(id)),
    [client, noteOptions]
  )

  const create = useCallback(
    async (values: NewNote) => {
      const note = await createNote(values)
      client.setQueryData<LoadedNote>(noteKey(note.id), {
        ...note,
        loaded: ++loads,
      })
      putInList(summaryOf(note))
      return note.id
    },
    [client, putInList]
  )

  /** Records what somebody types. The editor can call this from an old render. */
  const edit = useCallback(
    (id: string, patch: NotePatch) => {
      const note = cached(id)
      if (!note) return
      const { title, content, folderId: folder, updatedAt } = note
      autosave.edit(id, patch, { title, content, folder }, updatedAt)
    },
    [autosave, cached]
  )

  /** Like edit(), but shows the text in the editor too. The note must be loaded. */
  const restore = useCallback(
    (id: string, patch: Partial<NoteText>) => {
      edit(id, patch)
      client.setQueryData<LoadedNote | null>(
        noteKey(id),
        (note) => note && { ...note, loaded: ++loads }
      )
    },
    [client, edit]
  )

  const star = useCallback(
    async (id: string, pinned: boolean) => {
      try {
        const summary = await setPinned(id, pinned)
        client.setQueryData<LoadedNote | null>(
          noteKey(id),
          (note) => note && { ...note, pinned }
        )
        putInList(summary, { reload: true })
      } catch (error) {
        // Unsaved text of it is offered as a new note when saving finds out.
        if (isMissing(error) && !autosave.textOf(id)) forget(id)
        throw error
      }
    },
    [autosave, client, forget, putInList]
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteNote(id)
      forget(id)
    },
    [forget]
  )

  const lists = [starred, others]
  return {
    starred: starredItems,
    others: otherItems,
    /** Nothing is known yet, so this is not an empty list. */
    isLoading: lists.some((list) => list.isPending),
    /** Nothing could be loaded. */
    hasFailed: lists.some((list) => list.isError && !list.data),
    /** The notes on screen are right, but some can be missing. */
    isIncomplete: lists.some((list) => list.isError && list.data),
    isFetching: lists.some((list) => list.isFetching),
    hasMore: others.hasNextPage,
    loadMore: () => void others.fetchNextPage(),
    tryAgain: () => {
      for (const list of lists) {
        if (!list.isError) continue
        if (list.isFetchNextPageError) void list.fetchNextPage()
        else void list.refetch()
      }
    },
    noteOptions,
    load,
    create,
    edit,
    restore,
    star,
    remove,
    forget,
  }
}

export type Notes = ReturnType<typeof useNotes>

/** The note in the editor. Its data is null if it does not exist. */
export function useOpenNote(
  id: string | null,
  notes: Notes,
  autosave: Autosave
) {
  const query = useQuery({
    ...notes.noteOptions(id ?? ""),
    enabled: id !== null,
  })
  const { data, refetch } = query

  // The list can show that the note was changed on another device.
  const inList = [...notes.starred, ...notes.others].find((n) => n.id === id)
  const isOld = !!data && !!inList && time(inList) > time(data)
  useEffect(() => {
    if (isOld && id && !autosave.textOf(id)) void refetch()
  }, [isOld, id, autosave, refetch])

  const isGone = data === null && !!inList
  const { forget } = notes
  useEffect(() => {
    if (isGone && id) forget(id)
  }, [isGone, id, forget])

  return query
}
