"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Plus, Search, Trash2, Loader2, Star,
  Folder as FolderIcon, FolderPlus, Upload,
} from "lucide-react"
import type { Note, Folder } from "@/lib/types"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import { useSidebar } from "@/lib/sidebar-context"
import { buildFolderTree, collectDescendantIds, folderPath } from "@/lib/tree"
import { toNote } from "@/lib/notes"
import type { NotePatch } from "@/lib/autosave/autosave"
import type { NoteText } from "@/lib/autosave/drafts"
import type { RecoveryItem } from "@/lib/autosave/recovery"
import { useAutosaveStatus } from "@/hooks/use-autosave"
import { useAutosaveContext } from "@/components/autosave-provider"
import { DraftRecovery } from "@/components/draft-recovery"
import { RecoveryDialog } from "@/components/recovery-dialog"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { NoteListItem } from "@/components/note-list-item"
import { FolderTreeItem } from "@/components/folder-tree-item"
import { NoteEditor } from "@/components/note-editor"


function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function groupNotesByDate(notes: Note[]): { label: string; notes: Note[] }[] {
  const today = startOfDay(new Date())
  const yesterday = new Date(today.getTime() - 86400000)
  const sevenDaysAgo = new Date(today.getTime() - 7 * 86400000)
  const thirtyDaysAgo = new Date(today.getTime() - 30 * 86400000)

  const groups: { label: string; notes: Note[] }[] = [
    { label: "Today", notes: [] },
    { label: "Yesterday", notes: [] },
    { label: "Previous 7 Days", notes: [] },
    { label: "Previous 30 Days", notes: [] },
    { label: "Older", notes: [] },
  ]

  for (const note of notes) {
    const d = startOfDay(new Date(note.created_at))
    if (d >= today) groups[0].notes.push(note)
    else if (d >= yesterday) groups[1].notes.push(note)
    else if (d >= sevenDaysAgo) groups[2].notes.push(note)
    else if (d >= thirtyDaysAgo) groups[3].notes.push(note)
    else groups[4].notes.push(note)
  }

  return groups.filter(g => g.notes.length > 0)
}

export default function NewDashboard({
  initialNotes,
  initialFolders,
}: {
  initialNotes: Note[]
  initialFolders: Folder[]
}) {
  const supabase = createClient()
  const autosave = useAutosaveContext()
  useAutosaveStatus(autosave)
  const [notes, setNotes] = useState(initialNotes)
  const [folders, setFolders] = useState(initialFolders)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [folderDeleteConfirmId, setFolderDeleteConfirmId] = useState<number | null>(null)
  const [pinningId, setPinningId] = useState<number | null>(null)
  const [deletingFolderId, setDeletingFolderId] = useState<number | null>(null)
  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [folderDialogParentId, setFolderDialogParentId] = useState<number | null>(null)
  const [newFolderName, setNewFolderName] = useState("")
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<number>>(new Set())
  const [renameFolderDialogOpen, setRenameFolderDialogOpen] = useState(false)
  const [renameFolderTargetId, setRenameFolderTargetId] = useState<number | null>(null)
  const [renameFolderName, setRenameFolderName] = useState("")
  const [isRenamingFolder, setIsRenamingFolder] = useState(false)
  const [moveNoteDialogOpen, setMoveNoteDialogOpen] = useState(false)
  const [moveNoteTargetNoteId, setMoveNoteTargetNoteId] = useState<number | null>(null)
  const [moveNoteSelectedFolder, setMoveNoteSelectedFolder] = useState<number | null>(null)
  const [isMovingNote, setIsMovingNote] = useState(false)
  // Goes up when text is restored, so an open editor shows the new text.
  const [editorVersion, setEditorVersion] = useState(0)
  const { open: sidebarOpen, toggle: toggleSidebar } = useSidebar()
  const importInputRef = useRef<HTMLInputElement>(null)

  // The editor can hold on to callbacks from an earlier render, so an edit looks
  // up its note here instead of using the one from that render.
  const latestNotes = useRef(notes)
  useEffect(() => { latestNotes.current = notes }, [notes])

  const tree = useMemo(() => buildFolderTree(folders), [folders])

  const noteCounts = useMemo(() => {
    const counts = new Map<number, number>()
    for (const note of notes) {
      if (note.folder !== null) {
        counts.set(note.folder, (counts.get(note.folder) ?? 0) + 1)
      }
    }
    return counts
  }, [notes])

  const folderMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const f of folders) map.set(f.id, f.name)
    return map
  }, [folders])

  const selected = notes.find(n => n.id === selectedId)
  const missingNote = autosave.missing().find(n => n.id !== deletingId)

  const filtered = notes.filter(n => {
    const matchesSearch =
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.content.toLowerCase().includes(search.toLowerCase())
    const matchesFolder = selectedFolderId === null || n.folder === selectedFolderId
    return matchesSearch && matchesFolder
  })

  const pinnedNotes = filtered.filter(n => n.pinned)
  const unpinnedNotes = filtered.filter(n => !n.pinned)
  const grouped = groupNotesByDate(unpinnedNotes)

  const listTitle = selectedFolderId === null
    ? "All Notes"
    : (folderMap.get(selectedFolderId) ?? "Notes")

  const breadcrumbSegments = selectedFolderId !== null
    ? [{ id: null as number | null, name: "All Notes" }, ...folderPath(folders, selectedFolderId)]
    : null

  // Save a note as soon as it is no longer the open one.
  useEffect(() => {
    if (selectedId === null) return
    return () => void autosave.flush(selectedId)
  }, [selectedId, autosave])

  useEffect(
    () =>
      autosave.onSaved((id, savedAt) => {
        setNotes(prev => prev.map(n => n.id === id ? { ...n, created_at: savedAt } : n))
      }),
    [autosave]
  )

  useEffect(() => autosave.onFailed(() => toast.error("Failed to save note")), [autosave])

  function selectFolder(id: number | null) {
    setSelectedFolderId(id)
    if (window.innerWidth >= 768) {
      const first = notes.filter(n => id === null || n.folder === id)[0]
      setSelectedId(first?.id ?? null)
    } else {
      setSelectedId(null)
      if (sidebarOpen) toggleSidebar()
    }
  }

  function selectNote(id: number) {
    setSelectedId(id)
    if (window.innerWidth < 768 && sidebarOpen) toggleSidebar()
  }

  async function addNote(inFolder?: number | null) {
    const folder = inFolder !== undefined ? inFolder : selectedFolderId
    setIsAdding(true)
    const { data, error } = await supabase
      .from("Notes")
      .insert({ folder })
      .select()
      .single()
    setIsAdding(false)
    if (error || !data) { toast.error("Failed to create note"); return }
    setNotes(prev => [toNote(data), ...prev])
    setSelectedId(data.id)
  }

  function updateNote(id: number, patch: NotePatch) {
    const note = latestNotes.current.find(n => n.id === id)
    if (!note) return
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...patch } : n))
    autosave.edit(id, patch, note, note.created_at)
  }

  /** Keeps text as another note, in the same folder if that still exists. */
  async function saveAsNewNote({ title, content }: NoteText, folder: number | null): Promise<boolean> {
    const target = folders.some(f => f.id === folder) ? folder : null
    const { data, error } = await supabase
      .from("Notes")
      .insert({ title, content, folder: target })
      .select()
      .single()
    if (error || !data) { toast.error("Failed to create note"); return false }
    setNotes(prev => [toNote(data), ...prev])
    setSelectedId(data.id)
    return true
  }

  function restoreDraft({ noteId, text, changed }: RecoveryItem) {
    const patch: NotePatch = {}
    for (const key of changed) patch[key] = text[key]
    updateNote(noteId, patch)
    // This tab's own copy has to exist before the old draft is removed.
    autosave.writeDrafts()
    setEditorVersion(prev => prev + 1)
    void autosave.flush(noteId)
  }

  /** For example "All Notes › Work › Trips". */
  function locationOf(folder: number | null) {
    if (folder !== null && !folders.some(f => f.id === folder)) return "a deleted folder"
    return ["All Notes", ...folderPath(folders, folder).map(f => f.name)].join(" › ")
  }

  function forgetMissingNote(id: number) {
    autosave.drop(id)
    setNotes(prev => prev.filter(n => n.id !== id))
    setSelectedId(prev => prev === id ? null : prev)
  }

  async function importNote(file: File) {
    const text = await file.text()
    const title = file.name.replace(/\.md$/i, "")
    const { data, error } = await supabase
      .from("Notes")
      .insert({ title, content: text, folder: selectedFolderId })
      .select()
      .single()
    if (error || !data) { toast.error("Failed to import note"); return }
    setNotes(prev => [toNote(data), ...prev])
    setSelectedId(data.id)
  }

  async function confirmDeleteNote(id: number) {
    setDeleteConfirmId(id)
  }

  async function deleteNote(id: number) {
    setDeleteConfirmId(null)
    setDeletingId(id)
    const { error } = await supabase.from("Notes").delete().eq("id", id)
    setDeletingId(null)
    if (error) { toast.error("Failed to delete note"); return }
    autosave.drop(id)
    setNotes(prev => prev.filter(n => n.id !== id))
    if (selectedId === id) setSelectedId(notes.find(n => n.id !== id)?.id ?? null)
  }

  async function togglePin(id: number) {
    setPinningId(id)
    const note = notes.find(n => n.id === id)
    if (!note) { setPinningId(null); return }
    const newPinned = !note.pinned
    const { error } = await supabase.from("Notes").update({ pinned: newPinned }).eq("id", id)
    setPinningId(null)
    if (error) { toast.error("Failed to update pin"); return }
    setNotes(prev => prev.map(n => n.id === id ? { ...n, pinned: newPinned } : n))
  }

  function openAddFolderDialog(parentId: number | null) {
    setFolderDialogParentId(parentId)
    setNewFolderName("")
    setFolderDialogOpen(true)
  }

  async function createFolder() {
    if (!newFolderName.trim()) return
    setIsCreatingFolder(true)
    const { data, error } = await supabase
      .from("Folders")
      .insert({ name: newFolderName.trim(), parent_id: folderDialogParentId })
      .select()
      .single()
    setIsCreatingFolder(false)
    if (error || !data) { toast.error("Failed to create folder"); return }
    setFolders(prev => [...prev, data])
    if (folderDialogParentId !== null) {
      setExpandedFolderIds(prev => {
        const next = new Set(prev)
        let id: number | null = folderDialogParentId
        while (id !== null) {
          next.add(id)
          const parent = folders.find(f => f.id === id)
          id = parent?.parent_id ?? null
        }
        return next
      })
    }
    if (window.innerWidth < 768 && !sidebarOpen) toggleSidebar()
    setFolderDialogOpen(false)
  }

  function openMoveNoteDialog(noteId: number) {
    const note = notes.find(n => n.id === noteId)
    if (!note) return
    setMoveNoteTargetNoteId(noteId)
    setMoveNoteSelectedFolder(note.folder)
    setMoveNoteDialogOpen(true)
  }

  async function moveNote() {
    if (moveNoteTargetNoteId === null) return
    setIsMovingNote(true)
    const { error } = await supabase
      .from("Notes")
      .update({ folder: moveNoteSelectedFolder })
      .eq("id", moveNoteTargetNoteId)
    setIsMovingNote(false)
    if (error) { toast.error("Failed to move note"); return }
    setNotes(prev => prev.map(n =>
      n.id === moveNoteTargetNoteId ? { ...n, folder: moveNoteSelectedFolder } : n
    ))
    setMoveNoteDialogOpen(false)
  }

  function openRenameFolderDialog(id: number) {
    const folder = folders.find(f => f.id === id)
    if (!folder) return
    setRenameFolderTargetId(id)
    setRenameFolderName(folder.name)
    setRenameFolderDialogOpen(true)
  }

  async function renameFolder() {
    if (!renameFolderName.trim() || renameFolderTargetId === null) return
    setIsRenamingFolder(true)
    const { error } = await supabase
      .from("Folders")
      .update({ name: renameFolderName.trim() })
      .eq("id", renameFolderTargetId)
    setIsRenamingFolder(false)
    if (error) { toast.error("Failed to rename folder"); return }
    setFolders(prev => prev.map(f =>
      f.id === renameFolderTargetId ? { ...f, name: renameFolderName.trim() } : f
    ))
    setRenameFolderDialogOpen(false)
  }

  async function deleteFolder(id: number) {
    setDeletingFolderId(id)
    const { error } = await supabase.from("Folders").delete().eq("id", id)
    if (error) { setDeletingFolderId(null); toast.error("Failed to delete folder"); return }

    // The database deletes the subfolders and notes too. Removing the same ones
    // here, instead of loading everything again, cannot bring back older text.
    const deleted = new Set<number | null>(collectDescendantIds(tree, id))
    for (const note of latestNotes.current) {
      if (deleted.has(note.folder)) autosave.drop(note.id)
    }
    setFolders(prev => prev.filter(f => !deleted.has(f.id)))
    setNotes(prev => prev.filter(n => !deleted.has(n.folder)))
    setDeletingFolderId(null)
    if (deleted.has(selectedFolderId)) setSelectedFolderId(null)
  }

  return (
    <div className="flex md:h-full md:overflow-hidden">
      {sidebarOpen && (
        <div className="absolute inset-0 z-40 bg-black/30 md:hidden" onClick={toggleSidebar} />
      )}

      {/* ── Folder panel ───────────────────────────────────────────────────── */}
      <aside className={cn(
        "flex flex-col border-r border-border bg-background md:bg-muted/30 shrink-0 overflow-hidden",
        "absolute inset-y-0 left-0 z-50 w-52",
        "md:relative md:inset-auto md:z-auto",
        "transition-transform md:transition-[width] duration-200 ease-in-out",
        sidebarOpen
          ? "translate-x-0 md:w-52"
          : "-translate-x-full md:translate-x-0 md:w-0 md:border-r-0",
      )}>
        <div className="flex-1 overflow-y-auto p-2 pt-3">
          {/* All Notes — undeletable root */}
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div
                className={cn(
                  "flex items-center rounded-lg transition-colors",
                  selectedFolderId === null
                    ? "bg-primary/10 text-primary font-semibold"
                    : "hover:bg-muted/60 text-foreground font-medium",
                )}
              >
                <button
                  className="flex-1 flex items-center gap-2 px-3 py-2 text-sm text-left"
                  onClick={() => selectFolder(null)}
                >
                  <FolderIcon className="size-4 shrink-0" />
                  <span className="flex-1 truncate">All Notes</span>
                </button>
                <button
                  className="p-2 mr-1 rounded hover:bg-muted/80 text-muted-foreground shrink-0"
                  onClick={() => openAddFolderDialog(null)}
                >
                  <FolderPlus className="size-4" />
                </button>
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-44">
              <ContextMenuItem onSelect={() => openAddFolderDialog(null)} className="gap-2">
                <FolderPlus className="size-4" />
                New Folder
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>

          {tree.length > 0 && (
            <div className="mt-1">
              {tree.map(node => (
                <FolderTreeItem
                  key={node.id}
                  node={node}
                  depth={0}
                  selectedFolderId={selectedFolderId}
                  deletingFolderId={deletingFolderId}
                  noteCounts={noteCounts}
                  expandedFolderIds={expandedFolderIds}
                  onToggleExpand={id => setExpandedFolderIds(prev => {
                    const next = new Set(prev)
                    next.has(id) ? next.delete(id) : next.add(id)
                    return next
                  })}
                  onSelect={selectFolder}
                  onAddNote={(folderId) => { selectFolder(folderId); addNote(folderId) }}
                  onAddChild={openAddFolderDialog}
                  onDelete={setFolderDeleteConfirmId}
                  onRename={openRenameFolderDialog}
                />
              ))}
            </div>
          )}
        </div>
        <div className="flex-none px-4 py-2 border-t border-border text-center text-[11px] text-muted-foreground">
          {notes.length} {notes.length === 1 ? "note" : "notes"} · {folders.length} {folders.length === 1 ? "folder" : "folders"}
        </div>
      </aside>

      {/* ── Note list panel ─────────────────────────────────────────────────── */}
      <div className={cn(
        "flex-col shrink-0 border-r border-border bg-background",
        "w-full h-dvh md:h-auto md:w-52",
        selected ? "hidden md:flex" : "flex",
      )}>
        {/* Header */}
        <div className="flex-none px-4 pt-4 pb-3 border-b border-border">
          <div className="flex items-center justify-between mb-3">
            <div className="min-w-0">
              {breadcrumbSegments && (
                <div className="md:hidden flex items-center gap-0.5 text-xs text-muted-foreground mb-0.5 min-w-0">
                  {breadcrumbSegments.slice(0, -1).map((seg, i) => (
                    <span key={seg.id ?? "root"} className="flex items-center gap-0.5 min-w-0">
                      {i > 0 && <span className="shrink-0">›</span>}
                      <button
                        onClick={() => selectFolder(seg.id)}
                        className="truncate hover:text-foreground transition-colors"
                      >
                        {seg.name}
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <h2 className="text-base font-semibold truncate">{listTitle}</h2>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon-sm"
                className="md:hidden text-muted-foreground hover:text-foreground"
                onClick={() => openAddFolderDialog(selectedFolderId)}
                title="New Folder"
              >
                <FolderPlus className="size-4" />
              </Button>
              {selectedFolderId !== null && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="md:hidden text-muted-foreground hover:text-destructive"
                  onClick={() => setFolderDeleteConfirmId(selectedFolderId)}
                  disabled={deletingFolderId === selectedFolderId}
                >
                  {deletingFolderId === selectedFolderId
                    ? <Loader2 className="size-4 animate-spin" />
                    : <Trash2 className="size-4" />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => importInputRef.current?.click()}
                title="Import from .md"
              >
                <Upload className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => addNote()}
                disabled={isAdding}
                title="New Note"
              >
                {isAdding
                  ? <Loader2 className="size-4 animate-spin" />
                  : <Plus className="size-4" />}
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search"
              className="flex-1 bg-transparent outline-none text-xs placeholder:text-muted-foreground text-foreground"
            />
          </div>
        </div>

        {/* Note list */}
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 && (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {search ? "No notes match your search" : "No notes yet"}
                </p>
              )}

              {/* Pinned section */}
              {pinnedNotes.length > 0 && (
                <div>
                  <p className="px-4 pt-3 pb-1 text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                    <Star className="size-3 fill-yellow-500 text-yellow-500" />
                    Pinned
                  </p>
                  {pinnedNotes.map(note => (
                    <NoteListItem
                      key={note.id}
                      note={note}
                      active={note.id === selectedId}
                      isDeleting={deletingId === note.id}
                      isPinning={pinningId === note.id}
                      folderName={
                        selectedFolderId === null && note.folder !== null
                          ? (folderMap.get(note.folder) ?? null)
                          : null
                      }
                      onClick={() => selectNote(note.id)}
                      onDelete={() => confirmDeleteNote(note.id)}
                      onTogglePin={() => togglePin(note.id)}
                      onMoveRequest={() => openMoveNoteDialog(note.id)}
                    />
                  ))}
                </div>
              )}

              {grouped.map(group => (
                <div key={group.label}>
                  <p className="px-4 pt-3 pb-1 text-[11px] font-semibold text-muted-foreground">
                    {group.label}
                  </p>
                  {group.notes.map(note => (
                    <NoteListItem
                      key={note.id}
                      note={note}
                      active={note.id === selectedId}
                      isDeleting={deletingId === note.id}
                      isPinning={pinningId === note.id}
                      folderName={
                        selectedFolderId === null && note.folder !== null
                          ? (folderMap.get(note.folder) ?? null)
                          : null
                      }
                      onClick={() => selectNote(note.id)}
                      onDelete={() => confirmDeleteNote(note.id)}
                      onTogglePin={() => togglePin(note.id)}
                      onMoveRequest={() => openMoveNoteDialog(note.id)}
                    />
                  ))}
                </div>
              ))}
        </div>
        <div className="flex-none px-4 py-2 border-t border-border text-center text-[11px] text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? "note" : "notes"}
        </div>
        <input
          ref={importInputRef}
          type="file"
          accept=".md"
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0]
            if (file) importNote(file)
            e.target.value = ""
          }}
        />
      </div>

      {/* ── Editor ─────────────────────────────────────────────────────────── */}
      <NoteEditor
        key={editorVersion}
        note={selected}
        status={selected ? autosave.statusOf(selected.id) : "idle"}
        problem={autosave.anyProblem()}
        isDeleting={deletingId === selected?.id}
        isPinning={pinningId === selected?.id}
        onBack={() => setSelectedId(null)}
        onSaveNow={() => void autosave.flush()}
        onDelete={() => selected && confirmDeleteNote(selected.id)}
        onTogglePin={() => selected && togglePin(selected.id)}
        onChangeTitle={value => selected && updateNote(selected.id, { title: value })}
        onChangeContent={value => selected && updateNote(selected.id, { content: value })}
      />

      <DraftRecovery
        latestNotes={latestNotes}
        locationOf={locationOf}
        onRestore={restoreDraft}
        onSaveAsNew={item => saveAsNewNote(item.text, item.folder)}
      />
      {missingNote && (
        <RecoveryDialog
          key={missingNote.id}
          kind="new"
          text={missingNote.text}
          location={locationOf(missingNote.folder)}
          onKeep={async () => {
            if (await saveAsNewNote(missingNote.text, missingNote.folder)) forgetMissingNote(missingNote.id)
          }}
          onDiscard={() => forgetMissingNote(missingNote.id)}
        />
      )}

      {/* Add Folder Dialog */}
      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Folder</DialogTitle>
            <DialogDescription>Enter a name for the new folder.</DialogDescription>
          </DialogHeader>
          <input
            value={newFolderName}
            onChange={e => setNewFolderName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') createFolder() }}
            placeholder="Folder name"
            autoFocus
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring placeholder:text-muted-foreground"
          />
          <DialogFooter>
            <Button
              onClick={createFolder}
              disabled={isCreatingFolder || !newFolderName.trim()}
              className="gap-1.5"
            >
              {isCreatingFolder && <Loader2 className="size-3.5 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Folder Dialog */}
      <Dialog open={renameFolderDialogOpen} onOpenChange={setRenameFolderDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Folder</DialogTitle>
            <DialogDescription>Enter a new name for this folder.</DialogDescription>
          </DialogHeader>
          <input
            autoFocus
            value={renameFolderName}
            onChange={e => setRenameFolderName(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") renameFolder() }}
            placeholder="Folder name"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring placeholder:text-muted-foreground"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameFolderDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={renameFolder}
              disabled={!renameFolderName.trim() || isRenamingFolder}
              className="gap-1.5"
            >
              {isRenamingFolder && <Loader2 className="size-3.5 animate-spin" />}
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move Note Dialog */}
      <Dialog open={moveNoteDialogOpen} onOpenChange={setMoveNoteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move note</DialogTitle>
            <DialogDescription>Choose a folder to move this note into.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
            <button
              onClick={() => setMoveNoteSelectedFolder(null)}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm text-left transition-colors",
                moveNoteSelectedFolder === null ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted/60"
              )}
            >
              <FolderIcon className="size-4 shrink-0" />
              No Folder
            </button>
            {tree.map(node => (
              <FolderTreeItem
                key={node.id}
                node={node}
                depth={0}
                selectedFolderId={moveNoteSelectedFolder}
                expandedFolderIds={expandedFolderIds}
                onToggleExpand={id => setExpandedFolderIds(prev => {
                  const next = new Set(prev)
                  next.has(id) ? next.delete(id) : next.add(id)
                  return next
                })}
                onSelect={setMoveNoteSelectedFolder}
                pickerMode
              />
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setMoveNoteDialogOpen(false)}>Cancel</Button>
            <Button onClick={moveNote} disabled={isMovingNote} className="gap-1.5">
              {isMovingNote && <Loader2 className="size-3.5 animate-spin" />}
              Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Note Confirmation */}
      <AlertDialog open={deleteConfirmId !== null} onOpenChange={open => { if (!open) setDeleteConfirmId(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete note?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{notes.find(n => n.id === deleteConfirmId)?.title || "Untitled"}&quot; will be permanently deleted. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteConfirmId !== null && deleteNote(deleteConfirmId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete note
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Folder Confirmation */}
      <AlertDialog open={folderDeleteConfirmId !== null} onOpenChange={open => { if (!open) setFolderDeleteConfirmId(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{folders.find(f => f.id === folderDeleteConfirmId)?.name ?? "This folder"}&quot; and all its subfolders will be permanently deleted. Notes inside will also be removed. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => folderDeleteConfirmId !== null && deleteFolder(folderDeleteConfirmId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete folder
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
