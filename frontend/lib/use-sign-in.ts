import { messageOf, signInWithGoogle } from "@/lib/auth"
import { goTo } from "@/lib/go-to"
import { useAction } from "@/lib/use-action"

/** What both dialogs do: one thing with an email address, or continue with Google. */
export function useSignIn(withEmail: (form: FormData) => Promise<void>) {
  const { busy, error, setError, run } = useAction()

  return {
    busy,
    error,
    setError,
    submit(event: React.SyntheticEvent<HTMLFormElement>) {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void run(() => withEmail(form))
    },
    // Does not make the form busy: Firebase only notices after some seconds that
    // Google's window was closed. Clicking again opens a new one.
    async google() {
      setError(null)
      try {
        if (await signInWithGoogle()) await goTo("/dashboard")
      } catch (error) {
        setError(messageOf(error))
      }
    },
  }
}
