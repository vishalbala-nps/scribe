import { useState } from "react"
import { FormError } from "@/components/form-error"
import { MessagePage } from "@/components/message-page"
import { FullPageLink } from "@/components/full-page-link"
import { SubmitButton } from "@/components/submit-button"
import { Button } from "@/components/ui/button"
import { confirmEmail } from "@/lib/auth"
import { useAction } from "@/lib/use-action"

/**
 * Waits for a click. Some mail programs open every link to check it, and would
 * use up the code.
 */
export function ConfirmEmail({ code }: { code: string }) {
  const [done, setDone] = useState(false)
  const { busy, error, run } = useAction()

  if (done) {
    return (
      <MessagePage title="Your email is confirmed">
        {/* Whoever is not signed in here gets to the landing page. */}
        <Button asChild size="lg" className="w-full">
          <FullPageLink href="/dashboard">Continue to Scribe</FullPageLink>
        </Button>
      </MessagePage>
    )
  }
  return (
    <MessagePage title="Confirm your email">
      <p className="text-center text-sm text-muted-foreground">
        One click, and your account is ready.
      </p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await confirmEmail(code)
            setDone(true)
          })
        }}
      >
        <FormError>{error}</FormError>
        <SubmitButton busy={busy}>Confirm my email</SubmitButton>
      </form>
      {error && (
        <p className="text-center text-sm text-muted-foreground">
          Sign in to Scribe to get a new link.{" "}
          <FullPageLink href="/" className="underline underline-offset-4">
            Go to Scribe
          </FullPageLink>
        </p>
      )}
    </MessagePage>
  )
}
