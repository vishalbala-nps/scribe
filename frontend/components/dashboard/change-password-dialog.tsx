import { useState } from "react"
import { toast } from "sonner"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { PasswordField } from "@/components/password-field"
import { SubmitButton } from "@/components/submit-button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { signOutEverywhere } from "@/lib/api"
import {
  AuthError,
  changePassword,
  confirmWithPassword,
  type Person,
  signIn,
} from "@/lib/auth"
import type { Autosave } from "@/lib/autosave/autosave"
import { passwordProblem } from "@/lib/password"
import { useAction } from "@/lib/use-action"

/** Changes the password, and signs out all devices but this one. */
export function ChangePasswordDialog({
  person: { email },
  autosave,
  onClose,
}: {
  person: Person
  autosave: Autosave
  onClose: () => void
}) {
  /** Set once Firebase has accepted it. Then only the other devices are left. */
  const [newPassword, setNewPassword] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  /**
   * The API refuses all sign-ins from before, also the one here. So this device
   * signs in again afterwards. The first sign-in is for a second try: the one from
   * before may already be refused.
   */
  async function signOutOthers(password: string) {
    await signIn(email, password)
    await signOutEverywhere()
    await signIn(email, password)
    toast.success("Your password is changed")
    onClose()
  }

  async function change(form: FormData) {
    const [current, password, again] = ["current", "password", "confirm"].map(
      (name) => String(form.get(name))
    )
    const problem = passwordProblem(password, again)
    if (problem) throw new AuthError(problem)
    await confirmWithPassword(current)
    // A save in the moment without a valid sign-in would be refused.
    await autosave.flush()
    await changePassword(password)
    setNewPassword(password)
    await signOutOthers(password).catch(() => {})
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {newPassword !== null && !busy ? (
          <>
            <DialogHeader>
              <DialogTitle>Your password is changed</DialogTitle>
              <DialogDescription role="alert">
                Your other devices could not be signed out at once. They can
                stay signed in for up to an hour.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void run(() => signOutOthers(newPassword).catch(() => {}))
              }}
            >
              <SubmitButton busy={busy}>Try again</SubmitButton>
            </form>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Change password</DialogTitle>
              <DialogDescription>
                You stay signed in here. All other devices are signed out.
              </DialogDescription>
            </DialogHeader>
            {/* "post" keeps the passwords out of the address if the browser sends it. */}
            <form
              method="post"
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                void run(() => change(form))
              }}
            >
              {/* Tells password managers which account this password belongs to. */}
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={email}
                readOnly
                hidden
              />
              <PasswordField
                label="Current password"
                name="current"
                autoComplete="current-password"
              />
              <PasswordField label="New password" autoComplete="new-password" />
              <FormField
                label="Confirm new password"
                name="confirm"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
              />
              <FormError>{error}</FormError>
              <SubmitButton busy={busy}>Change password</SubmitButton>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
