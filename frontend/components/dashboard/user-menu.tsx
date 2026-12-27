import { LogOut } from "lucide-react"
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { messageOf, signOut } from "@/lib/auth"
import type { Autosave } from "@/lib/autosave/autosave"
import { goTo } from "@/lib/go-to"

/** The email at the top right, with "Log out". */
export function UserMenu({
  email,
  autosave,
}: {
  email: string
  autosave: Autosave
}) {
  const [asking, setAsking] = useState(false)

  async function logOut() {
    if (await autosave.flush()) await leave()
    else setAsking(true)
  }

  async function leave() {
    try {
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
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => void logOut()}
          >
            <LogOut />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={asking} onOpenChange={setAsking}>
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
              onClick={() => void leave()}
            >
              Log out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
