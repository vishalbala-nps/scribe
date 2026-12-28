import { Loader2 } from "lucide-react"
import { FormError } from "@/components/form-error"
import { GoogleIcon } from "@/components/google-icon"
import { PasswordField } from "@/components/password-field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  confirmWithGoogle,
  confirmWithPassword,
  type Person,
  signOut,
} from "@/lib/auth"
import type { Autosave } from "@/lib/autosave/autosave"
import { deleteAccount } from "@/lib/data/account"
import { goTo } from "@/lib/go-to"
import { useAction } from "@/lib/use-action"

/** Asks who is there, and then deletes the account for good. */
export function DeleteAccountDialog({
  person,
  autosave,
  onClose,
}: {
  person: Person
  autosave: Autosave
  onClose: () => void
}) {
  const { busy, error, run } = useAction()

  async function remove(form: FormData) {
    if (person.hasPassword) {
      await confirmWithPassword(String(form.get("password")))
    } else if (!(await confirmWithGoogle())) return
    await deleteAccount()
    // Only now, and before signing out: text without an account belongs to nobody.
    autosave.dropAll()
    await signOut().catch(() => {})
    await goTo("/")
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>
            Your account, all your notes and all your folders will be deleted
            for good. You cannot undo this.
          </DialogDescription>
        </DialogHeader>
        <form
          method="post"
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void run(() => remove(form))
          }}
        >
          {person.hasPassword ? (
            <PasswordField autoComplete="current-password" />
          ) : (
            <p className="text-sm text-muted-foreground">
              Google will ask you to confirm that it is you.
            </p>
          )}
          <FormError>{error}</FormError>
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            className="w-full"
            disabled={busy}
          >
            {busy ? (
              <Loader2 className="animate-spin" />
            ) : (
              !person.hasPassword && <GoogleIcon />
            )}
            Delete account
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
