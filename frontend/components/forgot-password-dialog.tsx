import { useState } from "react"
import { AuthDialog } from "@/components/auth-dialog"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { SubmitButton } from "@/components/submit-button"
import { sendResetLink } from "@/lib/auth"
import { useAction } from "@/lib/use-action"

type Props = {
  /** Fills in the field. */
  email: string
  onSignIn: () => void
}

export function ForgotPasswordDialog({
  open,
  onClose,
  ...props
}: { open: boolean; onClose: () => void } & Props) {
  return (
    <AuthDialog
      open={open}
      onClose={onClose}
      title="Reset password"
      description="Enter your email and we'll send you a link to choose a new password."
    >
      <ForgotPasswordForm {...props} />
    </AuthDialog>
  )
}

function ForgotPasswordForm({ email, onSignIn }: Props) {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  return (
    <>
      {sentTo ? (
        // The same for everyone, so nobody can find out who has an account.
        <p role="status" className="text-sm leading-relaxed">
          If there is an account for{" "}
          <span className="font-medium break-words">{sentTo}</span>, we sent a
          link to it. It can take a few minutes. Look in your spam folder too.
        </p>
      ) : (
        <form
          method="post"
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const to = String(new FormData(event.currentTarget).get("email"))
            void run(async () => {
              await sendResetLink(to)
              setSentTo(to)
            })
          }}
        >
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            defaultValue={email}
          />
          <FormError>{error}</FormError>
          <SubmitButton busy={busy}>Send reset link</SubmitButton>
        </form>
      )}
      <p className="text-center text-sm text-muted-foreground">
        <button
          type="button"
          onClick={onSignIn}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Back to sign in
        </button>
      </p>
    </>
  )
}
