"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { CheckEmail } from "@/components/check-email"
import { Dashboard } from "@/components/dashboard/dashboard"
import { Loading } from "@/components/loading"
import { MessagePage } from "@/components/message-page"
import { Button } from "@/components/ui/button"
import { ApiError, checkAccess } from "@/lib/api"
import { onPersonChange, signOut, type Person } from "@/lib/auth"
import { goTo } from "@/lib/go-to"

type State = "loading" | "unconfirmed" | "failed" | "ready"

/** Asks the API. The page shows nothing about a person before it has said yes. */
async function stateOf(person: Person): Promise<State> {
  if (!person.emailConfirmed) return "unconfirmed"
  try {
    await checkAccess()
    return "ready"
  } catch (error) {
    const problem = error instanceof ApiError ? error.problem : "unknown"
    if (problem === "email-not-confirmed") return "unconfirmed"
    // Signed out just now. onPersonChange below leads to the landing page.
    if (problem === "unauthorized") return "loading"
    return "failed"
  }
}

/** Runs completely in the browser: only there is it known who is signed in. */
export default function DashboardPage() {
  const [person, setPerson] = useState<Person | null>(null)
  const hasUnsaved = useRef<(() => boolean) | null>(null)
  const onAutosave = useCallback((ask: (() => boolean) | null) => {
    hasUnsaved.current = ask
  }, [])

  useEffect(
    () =>
      onPersonChange((person) => {
        if (person) setPerson(person)
        // Unsaved text stays on screen, next to a button to sign in again.
        else if (!hasUnsaved.current?.()) void goTo("/")
      }),
    []
  )

  // The browser can bring back a page that was left, as it looked then.
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener("pageshow", reload)
    return () => window.removeEventListener("pageshow", reload)
  }, [])

  if (!person) return <Loading page />
  return (
    <SignedIn
      key={person.id}
      person={person}
      onAutosave={onAutosave}
      onConfirmed={() => setPerson({ ...person, emailConfirmed: true })}
    />
  )
}

function SignedIn({
  person,
  onAutosave,
  onConfirmed,
}: {
  person: Person
  onAutosave: (hasUnsaved: (() => boolean) | null) => void
  onConfirmed: () => void
}) {
  const [state, setState] = useState<State>("loading")
  // Goes up to ask the API again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void stateOf(person).then((next) => {
      // Once somebody works with their notes, only signing out ends that.
      if (current) setState((before) => (before === "ready" ? before : next))
    })
    return () => {
      current = false
    }
  }, [person, attempt])

  if (state === "loading") return <Loading page />
  if (state === "ready") {
    return <Dashboard person={person} onAutosave={onAutosave} />
  }
  if (state === "unconfirmed") {
    return <CheckEmail email={person.email} onConfirmed={onConfirmed} />
  }
  return (
    <MessagePage title="Scribe can't be reached" home="/dashboard">
      <p role="alert" className="text-center text-sm text-muted-foreground">
        You are still signed in. Check your internet connection and try again in
        a moment.
      </p>
      <div className="flex justify-center gap-2">
        <Button
          onClick={() => {
            setState("loading")
            setAttempt(attempt + 1)
          }}
        >
          Try again
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Log out
        </Button>
      </div>
    </MessagePage>
  )
}
