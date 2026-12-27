import { useRef } from "react"
import { AuthDialog } from "@/components/auth-dialog"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { GoogleButton } from "@/components/google-button"
import { PasswordField } from "@/components/password-field"
import { SubmitButton } from "@/components/submit-button"
import { signIn } from "@/lib/auth"
import { goTo } from "@/lib/go-to"
import { useSignIn } from "@/lib/use-sign-in"

type Props = {
  /** What the person already typed as their email comes along. */
  onForgot: (email: string) => void
  onSignUp: () => void
}

export function SignInDialog({
  open,
  onClose,
  ...props
}: { open: boolean; onClose: () => void } & Props) {
  return (
    <AuthDialog
      open={open}
      onClose={onClose}
      title="Sign in"
      description="Welcome back"
    >
      <SignInForm {...props} />
    </AuthDialog>
  )
}

/** On its own, so that closing the dialog forgets what was typed. */
function SignInForm({ onForgot, onSignUp }: Props) {
  const email = useRef<HTMLInputElement>(null)
  const { busy, error, submit, google } = useSignIn(async (form) => {
    await signIn(String(form.get("email")), String(form.get("password")))
    await goTo("/dashboard")
  })

  return (
    <>
      {/* "post" keeps the password out of the address if the browser sends it. */}
      <form method="post" onSubmit={submit} className="space-y-3">
        <FormField
          ref={email}
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <div className="space-y-1">
          <PasswordField autoComplete="current-password" />
          <button
            type="button"
            onClick={() => onForgot(email.current?.value ?? "")}
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            Forgot password?
          </button>
        </div>
        <FormError>{error}</FormError>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </form>

      <GoogleButton onClick={google} />

      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <button
          type="button"
          onClick={onSignUp}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign up
        </button>
      </p>
    </>
  )
}
