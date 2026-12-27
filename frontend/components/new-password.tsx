import { Loader2 } from "lucide-react"
import { useEffect, useState } from "react"
import { FormError } from "@/components/form-error"
import { FormField } from "@/components/form-field"
import { FullPageLink } from "@/components/full-page-link"
import { MessagePage } from "@/components/message-page"
import { PasswordField } from "@/components/password-field"
import { SubmitButton } from "@/components/submit-button"
import { Button } from "@/components/ui/button"
import { ApiError, signOutEverywhere } from "@/lib/api"
import {
  AuthError,
  checkResetLink,
  messageOf,
  setNewPassword,
  signIn,
  signOut,
} from "@/lib/auth"
import { passwordProblem } from "@/lib/password"
import { useAction } from "@/lib/use-action"

/**
 * Makes the API refuse all tokens from before the new password. Firebase only
 * stops renewing them, so they would work for up to an hour.
 */
async function endOldSignIns(email: string, password: string) {
  await signIn(email, password)
  try {
    await signOutEverywhere()
  } catch (error) {
    // The API has never let this person in, so there is nothing to end.
    const problem = error instanceof ApiError ? error.problem : "unknown"
    if (problem !== "email-not-confirmed") throw error
  } finally {
    await signOut()
  }
}

/** The page behind the link to reset a password. */
export function NewPassword({ code }: { code: string }) {
  // The account of the link, once Firebase has said that the link is good.
  const [email, setEmail] = useState<string | null>(null)
  const [badLink, setBadLink] = useState<string | null>(null)
  const [step, setStep] = useState<"form" | "still-signed-in" | "done">("form")
  const [password, setPassword] = useState("")
  const { busy, error, run } = useAction()

  useEffect(() => {
    checkResetLink(code).then(setEmail, (error) => setBadLink(messageOf(error)))
  }, [code])

  async function finish(email: string) {
    try {
      await endOldSignIns(email, password)
      setPassword("")
      setStep("done")
    } catch {
      setStep("still-signed-in")
    }
  }

  if (badLink) {
    return (
      <MessagePage title="This link does not work">
        <p role="alert" className="text-center text-sm text-muted-foreground">
          {badLink} You can ask for a new one under “Forgot password?”.
        </p>
        <ToSignIn />
      </MessagePage>
    )
  }
  if (!email) {
    return (
      <MessagePage title="Choose a new password">
        <Loader2
          role="status"
          aria-label="Loading"
          className="mx-auto size-6 animate-spin text-muted-foreground"
        />
      </MessagePage>
    )
  }
  if (step === "done") {
    return (
      <MessagePage title="Your password is changed">
        <p role="status" className="text-center text-sm text-muted-foreground">
          You were signed out on all devices. Sign in with your new password.
        </p>
        <ToSignIn />
      </MessagePage>
    )
  }
  if (step === "still-signed-in") {
    return (
      <MessagePage title="Your password is changed">
        <p role="alert" className="text-center text-sm text-muted-foreground">
          Your other devices could not be signed out at once. They can stay
          signed in for up to an hour.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void run(() => finish(email))
          }}
        >
          <SubmitButton busy={busy}>Try again</SubmitButton>
        </form>
        <p className="text-center text-sm">
          <FullPageLink href="/" className="underline underline-offset-4">
            Go to Scribe
          </FullPageLink>
        </p>
      </MessagePage>
    )
  }
  return (
    <MessagePage title="Choose a new password">
      <p className="text-center text-sm break-all text-muted-foreground">
        For {email}
      </p>
      {/* "post" keeps the password out of the address if the browser sends it. */}
      <form
        method="post"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          const again = String(new FormData(event.currentTarget).get("confirm"))
          void run(async () => {
            const problem = passwordProblem(password, again)
            if (problem) throw new AuthError(problem)
            await setNewPassword(code, password)
            await finish(email)
          })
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
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <FormField
          label="Confirm password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
        />
        <FormError>{error}</FormError>
        <SubmitButton busy={busy}>Save new password</SubmitButton>
      </form>
    </MessagePage>
  )
}

function ToSignIn() {
  return (
    <Button asChild size="lg" className="w-full">
      <FullPageLink href="/">Go to sign in</FullPageLink>
    </Button>
  )
}
