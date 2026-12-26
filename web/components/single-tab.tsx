"use client"

import { AppWindow, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useRef, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { useSingleTab } from "@/hooks/use-single-tab"

type Task = () => Promise<unknown>

/** Registers a task and gives a function that removes it again. */
const BeforeLeavingContext = createContext<((task: Task) => () => void) | null>(null)

/** Runs a task, such as saving, before another tab takes over from this one. */
export function useBeforeLeavingTab(task: Task) {
  const register = useContext(BeforeLeavingContext)
  useEffect(() => register?.(task), [register, task])
}

/**
 * Shows its children in one tab at a time. Two tabs with the same note could
 * otherwise overwrite each other's text.
 */
export function SingleTab({ userId, children }: { userId: string; children: React.ReactNode }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const beforeLeaving = useRef<Task | null>(null)
  const register = useCallback((task: Task) => {
    beforeLeaving.current = task
    return () => {
      beforeLeaving.current = null
    }
  }, [])
  const { state, takeOver } = useSingleTab(
    `scribe-active:${userId}`,
    async () => beforeLeaving.current?.(),
    (activate) =>
      // One transition, so the children first appear with the reloaded notes.
      startTransition(() => {
        router.refresh()
        activate()
      })
  )

  if (state === "checking") return null
  if (state === "active") {
    return (
      <BeforeLeavingContext.Provider value={register}>{children}</BeforeLeavingContext.Provider>
    )
  }
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
      <AppWindow className="size-10 text-muted-foreground opacity-50" />
      <div>
        <h1 className="font-medium">Scribe is open in another tab</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Only one tab can be used at a time, so that your notes are not overwritten. If you
          continue here, the other tab saves its text first.
        </p>
      </div>
      <Button onClick={takeOver} disabled={state === "switching"}>
        {state === "switching" && <Loader2 className="size-4 animate-spin" />}
        Use here
      </Button>
    </main>
  )
}
