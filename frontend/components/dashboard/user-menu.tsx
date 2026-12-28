import { LogOut, Settings } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SettingsDialog } from "@/components/dashboard/settings-dialog"
import { signOutEverywhere } from "@/lib/api"
import { messageOf, type Person, signOut } from "@/lib/auth"
import type { Autosave } from "@/lib/autosave/autosave"
import { goTo } from "@/lib/go-to"

type Where = "here" | "everywhere"

/** The email at the top right, with the settings and "Log out". */
export function UserMenu({
  person,
  autosave,
}: {
  person: Person
  autosave: Autosave
}) {
  const { email } = person
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** Text is not saved, so this has to be confirmed first. */
  const [asking, setAsking] = useState<Where | null>(null)

  async function logOut(where: Where) {
    if (await autosave.flush()) await leave(where)
    else setAsking(where)
  }

  async function leave(where: Where) {
    try {
      if (where === "everywhere") await signOutEverywhere()
      await signOut()
    } catch (error) {
      toast.error(messageOf(error))
      return
    }
    // Only now, so that nothing is lost if signing out fails.
    autosave.dropAll()
    await goTo("/")
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-full bg-muted text-xs uppercase"
          >
            {email.slice(0, 1)}
          </span>
          <span className="max-w-35 truncate font-medium">{email}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => void logOut("here")}
          >
            <LogOut />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {settingsOpen && (
        <SettingsDialog
          person={person}
          autosave={autosave}
          onSignOutEverywhere={() => logOut("everywhere")}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Some text is not saved</AlertDialogTitle>
            <AlertDialogDescription>
              Your latest changes could not be saved. If you log out now, they
              are lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => asking && void leave(asking)}
            >
              Log out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
