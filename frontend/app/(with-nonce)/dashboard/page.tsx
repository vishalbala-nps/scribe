"use client"

import { Loader2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { CheckEmail } from "@/components/check-email"
import { MessagePage } from "@/components/message-page"
import { TitleBar } from "@/components/titlebar"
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
  const [state, setState] = useState<State>("loading")
  // Goes up to ask the API again.
  const [attempt, setAttempt] = useState(0)

  useEffect(
    () =>
      onPersonChange((person) => {
        setState("loading")
        setPerson(person)
        if (!person) void goTo("/")
      }),
    []
  )

  useEffect(() => {
    if (!person) return
    let current = true
    void stateOf(person).then((state) => {
      // An answer that comes too late can belong to somebody else.
      if (current) setState(state)
    })
    return () => {
      current = false
    }
  }, [person, attempt])

  // The browser can bring back a page that was left, as it looked then.
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener("pageshow", reload)
    return () => window.removeEventListener("pageshow", reload)
  }, [])

  const confirmed = useCallback(
    () => setPerson((person) => person && { ...person, emailConfirmed: true }),
    []
  )

  if (!person || state === "loading") {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <Loader2
          role="status"
          aria-label="Loading"
          className="size-6 animate-spin text-muted-foreground"
        />
      </main>
    )
  }
  if (state === "unconfirmed") {
    return <CheckEmail email={person.email} onConfirmed={confirmed} />
  }
  if (state === "failed") {
    return (
      <MessagePage title="Scribe can't be reached" home="/dashboard">
        <p role="alert" className="text-center text-sm text-muted-foreground">
          You are still signed in. Check your internet connection and try again
          in a moment.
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
          <LogOutButton />
        </div>
      </MessagePage>
    )
  }
  return (
    <div className="flex min-h-svh flex-col">
      <TitleBar home="/dashboard">
        <LogOutButton />
      </TitleBar>
      <main className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          You are signed in
        </h1>
        <p className="text-sm break-all text-muted-foreground">
          {person.email}
        </p>
      </main>
    </div>
  )
}

function LogOutButton() {
  return (
    <Button variant="ghost" onClick={() => void signOut()}>
      Log out
    </Button>
  )
}
