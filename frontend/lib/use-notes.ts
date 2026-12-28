import {
  type InfiniteData,
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useCallback, useEffect, useMemo } from "react"
import { isMissing } from "@/lib/api"
import type { Autosave, NotePatch } from "@/lib/autosave/autosave"
import type { NoteText } from "@/lib/autosave/drafts"
import {
  createNote,
  deleteNote,
  listNotes,
  moveNote,
  type NewNote,
  type Note,
  type NoteFilter,
  type NotePage,
  type NoteSummary,
  openNote,
  previewOf,
  setPinned,
  summaryOf,
} from "@/lib/data/notes"
import { listOf } from "@/lib/my-notes"
import type { ListPlace } from "@/lib/use-address"
import { useAutosaveStatus } from "@/lib/use-autosave"
import { reloadFolders } from "@/lib/use-folders"

/** "loaded" changes when the text comes from the API again, not when it is saved. */
export type LoadedNote = Note & { loaded: number }
type List = InfiniteData<NotePage, number>

const LISTS = ["notes"]
const listKey = (filter: NoteFilter) => ["notes", filter] as const
const NOTES = ["note"]
const noteKey = (id: string) => [...NOTES, id]

const time = (note: { updatedAt: string }) => Date.parse(note.updatedAt)
let loads = 0

/**
 * Starred notes and all others are two lists, so both can be loaded in pages. Each
 * folder and each search has two lists of its own. So a late answer to an old search
 * can never be shown as the result of a new one.
 */
const listOptions = (filter: NoteFilter) =>
  infiniteQueryOptions({
    queryKey: listKey(filter),
    queryFn: ({ pageParam: page, signal }) =>
      listNotes({ ...filter, page }, signal),
    initialPageParam: 0,
    getNextPageParam: (last: NotePage, _, page) =>
      last.hasMore ? page + 1 : undefined,
    // The results of one search stay on screen until those of the next are there.
    placeholderData: (before, query) =>
      filter.search && query?.queryKey[1].search ? before : undefined,
    // Nobody comes back to "ja" on the way to "java".
    ...(filter.search && { gcTime: 30_000 }),
  })

function belongsTo(note: NoteSummary, filter: NoteFilter, list: List): boolean {
  if (note.pinned !== filter.pinned) return false
  // Only the API knows what a search finds. What it has found stays, also while
  // somebody changes the text.
  if (filter.search) return has(list, note.id)
  return filter.folderId === null || listOf(note.folderId) === filter.folderId
}

const has = (list: List, id: string) =>
  list.pages.some(({ items }) => items.some((note) => note.id === id))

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

function without(list: List, isGone: (note: NoteSummary) => boolean): List {
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: page.items.filter((note) => !isGone(note)),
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

/**
 * The notes of a folder, of My Notes or of all folders, and everything that changes
 * them. With a search, what it finds in all folders.
 */
export function useNotes(
  autosave: Autosave,
  openFolderId: string | null,
  search: string
) {
  const folderId = search ? null : openFolderId
  useAutosaveStatus(autosave)
  const client = useQueryClient()
  const starred = useInfiniteQuery(
    listOptions({ pinned: true, folderId, search })
  )
  const others = useInfiniteQuery(
    listOptions({ pinned: false, folderId, search })
  )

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
   * Changes all lists here, also those of other folders, without asking the API. An
   * answer that is already on its way does not know this change and would undo it,
   * so it is asked for again.
   *
   * "reload" is for when notes left a list: every later note has moved up by one,
   * so the next page would skip one.
   */
  const changeLists = useCallback(
    (
      change: (list: List, filter: NoteFilter) => List,
      { reload = false } = {}
    ) => {
      const loading = client.isFetching({ queryKey: LISTS }) > 0
      void client.cancelQueries({ queryKey: LISTS })
      for (const { queryKey } of client
        .getQueryCache()
        .findAll({ queryKey: LISTS })) {
        const filter = queryKey[1] as NoteFilter
        client.setQueryData<List>(
          queryKey,
          (list) => list && change(list, filter)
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
      changeLists((list, filter) => {
        const rest = without(list, ({ id }) => id === note.id)
        return belongsTo(note, filter, list) ? withNote(rest, note) : rest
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
      changeLists((list) => without(list, (note) => note.id === id), {
        reload: true,
      })
      void reloadFolders(client)
    },
    [autosave, client, changeLists]
  )

  useEffect(
    () =>
      autosave.onSaved((id, patch, { savedAt, folderId }) => {
        const note = cached(id)
        if (!note) return
        const saved = { ...note, ...patch, updatedAt: savedAt, folderId }
        client.setQueryData(noteKey(id), saved)
        // Another device can have moved it.
        const reload = folderId !== note.folderId
        putInList(summaryOf(saved), { reload })
        if (reload) void reloadFolders(client)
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
        if (old && note && time(old) >= time(note)) {
          // Stars and moves do not change the time.
          return { ...old, pinned: note.pinned, folderId: note.folderId }
        }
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
      void reloadFolders(client)
      return note
    },
    [client, putInList]
  )

  /** Records what somebody types. The editor can call this from an old render. */
  const edit = useCallback(
    (id: string, patch: NotePatch) => {
      const note = cached(id)
      if (!note) return
      const { title, content, folderId: folder } = note
      autosave.edit(id, patch, { title, content, folder })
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

  /** Into no folder if "to" is null. Never touches the text. */
  const move = useCallback(
    async (id: string, to: string | null) => {
      const summary = await moveNote(id, to)
      client.setQueryData<LoadedNote | null>(
        noteKey(id),
        (note) => note && { ...note, folderId: summary.folderId }
      )
      putInList(summary, { reload: true })
      void reloadFolders(client)
    },
    [client, putInList]
  )

  /** The IDs of those notes in these folders that were opened before. */
  const openedIn = useCallback(
    (folderIds: Set<string>) =>
      client
        .getQueriesData<LoadedNote | null>({ queryKey: NOTES })
        .flatMap(([, note]) =>
          note?.folderId && folderIds.has(note.folderId) ? [note.id] : []
        ),
    [client]
  )

  /** Saves what was typed in the notes of these folders. */
  const flushFolders = useCallback(
    async (folderIds: Set<string>, timeout: number) => {
      await Promise.all(
        openedIn(folderIds).map((id) => autosave.flush(id, timeout))
      )
    },
    [autosave, openedIn]
  )

  /** For folders that are gone: takes their notes out of the lists. */
  const forgetFolders = useCallback(
    (folderIds: Set<string>) => {
      for (const id of openedIn(folderIds)) {
        // Typed in the last moment. Saving it finds out that the note is gone, and
        // then the text is offered as a new note.
        if (autosave.textOf(id)) void autosave.flush(id)
        else {
          autosave.drop(id)
          client.removeQueries({ queryKey: noteKey(id) })
        }
      }
      changeLists(
        (list) =>
          without(
            list,
            ({ folderId }) => folderId !== null && folderIds.has(folderId)
          ),
        { reload: true }
      )
    },
    [autosave, changeLists, client, openedIn]
  )

  /** The first note of a list, or null if it has none. Loads the list if needed. */
  const firstOf = useCallback(
    async ({ view, folderId }: ListPlace) => {
      for (const pinned of view === "starred" ? [true] : [true, false]) {
        const options = listOptions({ pinned, folderId, search: "" })
        await client.infiniteQuery({ ...options, staleTime: "static" })
        const [first] = itemsOf(client.getQueryData(options.queryKey), autosave)
        if (first) return first.id
      }
      return null
    },
    [autosave, client]
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteNote(id)
      forget(id)
    },
    [forget]
  )

  /** After many notes were added at once. */
  const reload = useCallback(() => {
    void client.invalidateQueries({ queryKey: LISTS })
    void reloadFolders(client)
  }, [client])

  const lists = [starred, others]
  return {
    starred: starredItems,
    others: otherItems,
    /** Nothing is known yet, so this is not an empty list. */
    isLoading: lists.some((list) => list.isPending),
    /** Nothing could be loaded. */
    hasFailed: lists.some((list) => list.isError && !list.data),
    /** These are still the results of the search before. */
    isOld: lists.some((list) => list.isPlaceholderData),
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
    move,
    remove,
    forget,
    openedIn,
    flushFolders,
    forgetFolders,
    firstOf,
    reload,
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
