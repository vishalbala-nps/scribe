import { useEffect, useRef, useState } from "react"
import { FormError } from "@/components/form-error"
import { MessagePage } from "@/components/message-page"
import { SubmitButton } from "@/components/submit-button"
import { Button } from "@/components/ui/button"
import {
  AuthError,
  checkConfirmation,
  sendConfirmation,
  signOut,
} from "@/lib/auth"
import { useAction } from "@/lib/use-action"

const SECONDS_BETWEEN_EMAILS = 60

/** For somebody who is signed in, but has not confirmed their email yet. */
export function CheckEmail({
  email,
  onConfirmed,
}: {
  email: string
  onConfirmed: () => void
}) {
  // Set by the dialog if the account was created, but the email was not sent.
  const [sent, setSent] = useState(
    () => !new URLSearchParams(window.location.search).has("unsent")
  )
  const [wait, setWait] = useState(0)
  const check = useAction()
  const send = useAction()

  useEffect(() => {
    if (wait === 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  // Whoever confirmed it in another tab only has to come back to this one.
  const confirmed = useRef(onConfirmed)
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible") return
      // Nobody asked for this, so an error is not shown. The button is there.
      checkConfirmation().then(
        (yes) => yes && confirmed.current(),
        () => {}
      )
    }
    document.addEventListener("visibilitychange", look)
    return () => document.removeEventListener("visibilitychange", look)
  }, [])

  return (
    <MessagePage title="Check your email" home="/dashboard">
      <p className="text-center text-sm leading-relaxed text-muted-foreground">
        {sent ? "We sent a link to " : "We could not send a link to "}
        <span className="font-medium break-all text-foreground">
          {email}
        </span>.{" "}
        {sent
          ? "Open it to confirm that this address is yours. Look in your spam folder too."
          : "Please press “Send again”."}
      </p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void check.run(async () => {
            if (!(await checkConfirmation())) {
              throw new AuthError(
                "Not confirmed yet. Please open the link in the email first."
              )
            }
            onConfirmed()
          })
        }}
      >
        <FormError>{check.error ?? send.error}</FormError>
        <SubmitButton busy={check.busy}>I have confirmed it</SubmitButton>
      </form>
      <div className="flex justify-center gap-2">
        <Button
          variant="ghost"
          disabled={send.busy || wait > 0}
          onClick={() =>
            void send.run(async () => {
              check.setError(null)
              await sendConfirmation()
              setSent(true)
              setWait(SECONDS_BETWEEN_EMAILS)
            })
          }
        >
          {wait > 0 ? `Sent. Send again in ${wait} s` : "Send again"}
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Log out
        </Button>
      </div>
    </MessagePage>
  )
}
