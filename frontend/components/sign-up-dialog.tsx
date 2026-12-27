import { useState } from "react"
import { AuthDialog } from "@/components/auth-dialog"
import { Collapse } from "@/components/collapse"
import { FormField } from "@/components/form-field"
import { GoogleButton } from "@/components/google-button"
import { PasswordField } from "@/components/password-field"
import { Button } from "@/components/ui/button"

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

/** Only shows the form. M10 makes it work. */
function SignUpForm({ onSignIn }: { onSignIn: () => void }) {
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  // Whoever types a password has chosen to use an email address. The second
  // password then takes the place of the other choices.
  const withEmail = password !== ""

  return (
    <div>
      {/* "post" keeps the password out of the address if the form is ever sent. */}
      <form method="post" className="space-y-3">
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
            <div className="pt-3 pb-1">
              <FormField
                label="Confirm password"
                name="confirm"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
          </Collapse>
        </div>
        <Button type="button" size="lg" className="w-full">
          Create account
        </Button>
      </form>

      <Collapse open={!withEmail}>
        <div className="space-y-6 pt-6 pb-1">
          <GoogleButton />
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
