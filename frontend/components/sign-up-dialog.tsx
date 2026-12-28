import { useState } from "react"
import { AuthDialog } from "@/components/auth-dialog"
import { Collapse } from "@/components/collapse"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { GoogleButton } from "@/components/google-button"
import { PasswordField } from "@/components/password-field"
import { SubmitButton } from "@/components/submit-button"
import { AuthError, MAX_NAME_LENGTH, signUp } from "@/lib/auth"
import { goTo } from "@/lib/go-to"
import { passwordProblem } from "@/lib/password"
import { useSignIn } from "@/lib/use-sign-in"

export function SignUpDialog({
  open,
  onClose,
  onSignIn,
}: {
  open: boolean
  onClose: () => void
  onSignIn: () => void
}) {
  return (
    <AuthDialog
      open={open}
      onClose={onClose}
      title="Create an account"
      description="Start capturing your notes today"
    >
      <SignUpForm onSignIn={onSignIn} />
    </AuthDialog>
  )
}

/** On its own, so that closing the dialog forgets what was typed. */
function SignUpForm({ onSignIn }: { onSignIn: () => void }) {
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  // Whoever types a password has chosen to use an email address. The second
  // password and the name then take the place of the other choices. Google knows
  // the name already.
  const withEmail = password !== ""
  const { busy, error, submit, google } = useSignIn(async (form) => {
    const problem = passwordProblem(password, confirm)
    if (problem) throw new AuthError(problem)
    const sent = await signUp(
      String(form.get("email")),
      password,
      String(form.get("name"))
    )
    // The dashboard asks to confirm the email first.
    await goTo(sent ? "/dashboard" : "/dashboard?unsent")
  })

  return (
    <div>
      {/* "post" keeps the password out of the address if the browser sends it. */}
      <form method="post" onSubmit={submit} className="space-y-3">
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <div>
          <PasswordField
            autoComplete="new-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              if (event.target.value === "") setConfirm("")
            }}
          />
          <Collapse open={withEmail}>
            <div className="space-y-3 pt-3 pb-1">
              <FormField
                label="Confirm password"
                name="confirm"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
              <FormField
                label="Name"
                name="name"
                autoComplete="name"
                placeholder="Your name"
                maxLength={MAX_NAME_LENGTH}
              />
            </div>
          </Collapse>
        </div>
        <FormError>{error}</FormError>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>

      <Collapse open={!withEmail}>
        <div className="space-y-6 pt-6 pb-1">
          <GoogleButton onClick={google} />
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <button
              type="button"
              onClick={onSignIn}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Sign in
            </button>
          </p>
        </div>
      </Collapse>
    </div>
  )
}
