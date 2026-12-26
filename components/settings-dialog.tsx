"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Sun, Moon, Monitor, Loader2, Trash2, KeyRound, Download } from "lucide-react"
import { useAutosaveContext } from "@/components/autosave-provider"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import { ChangePasswordDialog } from "@/components/change-password-dialog"

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark",  label: "Dark",  icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  hasPassword: boolean
}

export function SettingsDialog({ open, onOpenChange, hasPassword }: SettingsDialogProps) {
  const { theme, setTheme } = useTheme()
  const router = useRouter()
  const autosave = useAutosaveContext()
  const [isExporting, setIsExporting] = useState(false)

  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  async function handleExport() {
    setIsExporting(true)
    const allSaved = await autosave.flush()
    if (allSaved) {
      await downloadExport()
    } else {
      toast.error("Some changes are not saved yet and would be missing from the export.", {
        action: { label: "Export anyway", onClick: () => void downloadExport() },
      })
    }
    setIsExporting(false)
  }

  async function downloadExport() {
    try {
      const response = await fetch("/notes/export")
      // Without a session, the answer is the landing page.
      if (!response.ok || response.headers.get("Content-Type") !== "application/zip") {
        throw new Error("Not a zip")
      }
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement("a")
      link.href = url
      link.download = "scribe-notes.zip"
      link.click()
      // Some browsers start reading the file a moment after the click.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      toast.error("The export failed. Please try again.")
    }
  }

  async function handleDeleteAccount() {
    setConfirmOpen(false)
    setIsDeleting(true)
    const supabase = createClient()
    const { error } = await supabase.functions.invoke("delete-account")
    if (error) {
      toast.error("Failed to delete account")
      setIsDeleting(false)
      return
    }
    await supabase.auth.signOut()
    autosave.dropAll()
    router.push("/")
    router.refresh()
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>Manage your app preferences</DialogDescription>
          </DialogHeader>

          {/* Appearance */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Appearance</p>
            <div className="grid grid-cols-3 gap-2">
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  onClick={() => setTheme(value)}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-lg border p-3 text-sm transition-colors hover:bg-muted",
                    theme === value
                      ? "border-primary bg-muted font-medium"
                      : "border-border text-muted-foreground"
                  )}
                >
                  <Icon className="size-5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Change password */}
          <div className="border-t border-border pt-4 space-y-3">
            <p className="text-sm font-medium">Security</p>
            {hasPassword ? (
              <Button variant="outline" className="w-full gap-2" onClick={() => setChangePasswordOpen(true)}>
                <KeyRound className="size-4" />
                Change password
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                You sign in with Google, so there is no Scribe password to change.
              </p>
            )}
          </div>

          {/* Data export */}
          <div className="border-t border-border pt-4 space-y-3">
            <div>
              <p className="text-sm font-medium">Data</p>
              <p className="text-xs text-muted-foreground mt-0.5">Download all your notes as Markdown files.</p>
            </div>
            <Button variant="outline" className="w-full gap-2" onClick={handleExport} disabled={isExporting}>
              {isExporting
                ? <Loader2 className="size-4 animate-spin" />
                : <Download className="size-4" />}
              Download all notes
            </Button>
          </div>

          {/* Delete account */}
          <div className="border-t border-border pt-4 space-y-3">
            <div>
              <p className="text-sm font-medium">Account</p>
              <p className="text-xs text-muted-foreground mt-0.5">Permanently remove your account and all your notes.</p>
            </div>
            <Button
              variant="outline"
              className="w-full gap-2 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
              onClick={() => setConfirmOpen(true)}
              disabled={isDeleting}
            >
              {isDeleting
                ? <><Loader2 className="size-4 animate-spin" /> Deleting…</>
                : <><Trash2 className="size-4" /> Delete account</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete your account and all your notes. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAccount}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
    </>
  )
}
