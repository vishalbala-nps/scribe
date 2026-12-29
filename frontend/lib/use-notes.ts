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

/** Only grows, and only when the title or text changes. */
const isNewer = (a: { version: number }, b: { version: number }) =>
  a.version > b.version

const time = (note: { updatedAt: string }) => Date.parse(note.updatedAt)
let loads = 0

/**
 * Each folder and each search has a list of its own. So a late answer to an old search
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
  if (filter.starred && !note.pinned) return false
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
 * The notes of the open list, and everything that changes them. With a search, what it
 * finds in all folders.
 */
export function useNotes(
  autosave: Autosave,
  { view, folderId }: ListPlace,
  search: string
) {
  useAutosaveStatus(autosave)
  const client = useQueryClient()
  const list = useInfiniteQuery(
    listOptions(
      search
        ? { starred: false, folderId: null, search }
        : { starred: view === "starred", folderId, search }
    )
  )

  const version = autosave.getVersion()
  const items = useMemo(
    () => itemsOf(list.data, autosave),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "version" stands for what is in autosave
    [list.data, autosave, version]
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
      autosave.onSaved((id, patch, { savedAt, folderId, pinned, version }) => {
        const note = cached(id)
        if (!note) return
        const saved = {
          ...note,
          ...patch,
          updatedAt: savedAt,
          folderId,
          pinned,
          version,
        }
        client.setQueryData(noteKey(id), saved)
        // Another device can have moved or starred it.
        const moved = folderId !== note.folderId
        const reload = moved || pinned !== note.pinned
        putInList(summaryOf(saved), { reload })
        if (moved) void reloadFolders(client)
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
        if (old && note && !isNewer(note, old)) {
          // Stars and moves do not change the version.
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

  /**
   * Records what somebody types. The editor can call this from an old render. The text
   * is based on the note as it was loaded or saved here, if "version" does not say more.
   */
  const edit = useCallback(
    (id: string, patch: NotePatch, version?: number) => {
      const note = cached(id)
      if (!note) return
      const { title, content, folderId: folder } = note
      autosave.edit(id, patch, {
        title,
        content,
        folder,
        version: version ?? note.version,
      })
    },
    [autosave, cached]
  )

  /** Like edit(), but shows the text in the editor too. The note must be loaded. */
  const restore = useCallback(
    (id: string, patch: Partial<NoteText>, version?: number) => {
      edit(id, patch, version)
      client.setQueryData<LoadedNote | null>(
        noteKey(id),
        (note) => note && { ...note, loaded: ++loads }
      )
    },
    [client, edit]
  )

  /** Replaces the text on screen with the one of another device. */
  const takeOver = useCallback(
    (note: Note) => {
      const reload = cached(note.id)?.folderId !== note.folderId
      autosave.drop(note.id)
      client.setQueryData<LoadedNote>(noteKey(note.id), {
        ...note,
        loaded: ++loads,
      })
      putInList(summaryOf(note), { reload })
      if (reload) void reloadFolders(client)
    },
    [autosave, cached, client, putInList]
  )

  // The answers to a star and a move have a version too. It is not kept with the text
  // here: another device can have changed the text, and that would be overwritten.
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
        if (autosave.statusOf(id) === "conflict") autosave.keepMine(id)
        else if (autosave.textOf(id)) void autosave.flush(id)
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
      const starred = view === "starred"
      const options = listOptions({ starred, folderId, search: "" })
      await client.infiniteQuery({ ...options, staleTime: "static" })
      const list = client.getQueryData(options.queryKey)
      return itemsOf(list, autosave)[0]?.id ?? null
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

  return {
    items,
    /** Nothing is known yet, so this is not an empty list. */
    isLoading: list.isPending,
    /** Nothing could be loaded. */
    hasFailed: list.isError && !list.data,
    /** These are still the results of the search before. */
    isOld: list.isPlaceholderData,
    /** The notes on screen are right, but some can be missing. */
    isIncomplete: list.isError && !!list.data,
    isFetching: list.isFetching,
    hasMore: list.hasNextPage,
    loadMore: () => void list.fetchNextPage(),
    tryAgain: () => {
      if (list.isFetchNextPageError) void list.fetchNextPage()
      else void list.refetch()
    },
    noteOptions,
    load,
    create,
    edit,
    restore,
    takeOver,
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

  // The list can show that the note was changed, starred or moved on another device.
  const inList = notes.items.find((n) => n.id === id)
  const isOld =
    !!data &&
    !!inList &&
    (isNewer(inList, data) ||
      inList.pinned !== data.pinned ||
      inList.folderId !== data.folderId)
  // Once for each state of the list, because the list can also be the older one.
  const news = isOld && `${inList.version} ${inList.pinned} ${inList.folderId}`
  useEffect(() => {
    if (news && id && !autosave.textOf(id)) void refetch()
  }, [news, id, autosave, refetch])

  const isGone = data === null && !!inList
  const { forget } = notes
  useEffect(() => {
    if (isGone && id) forget(id)
  }, [isGone, id, forget])

  return query
}
