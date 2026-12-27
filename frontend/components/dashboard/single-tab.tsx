import { AppWindow } from "lucide-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react"
import { Loading } from "@/components/loading"
import { SubmitButton } from "@/components/submit-button"
import { useSingleTab } from "@/lib/use-single-tab"

type Task = () => Promise<unknown>

/** Registers a task and gives a function that removes it again. */
const BeforeLeavingContext = createContext<((task: Task) => () => void) | null>(
  null
)

/** Runs a task, such as saving, before another tab takes over from this one. */
export function useBeforeLeavingTab(task: Task) {
  const register = useContext(BeforeLeavingContext)
  useEffect(() => register?.(task), [register, task])
}

/**
 * Shows its children in one tab at a time. Two tabs with the same note could
 * otherwise overwrite each other's text. The children start again when this tab
 * continues, so they load what the other one has changed.
 */
export function SingleTab({
  userId,
  children,
}: {
  userId: string
  children: React.ReactNode
}) {
  const beforeLeaving = useRef<Task | null>(null)
  const register = useCallback((task: Task) => {
    beforeLeaving.current = task
    return () => {
      beforeLeaving.current = null
    }
  }, [])
  const { state, takeOver } = useSingleTab(
    `scribe-active:${userId}`,
    async () => beforeLeaving.current?.()
  )

  if (state === "checking") return <Loading page />
  if (state === "active") {
    return (
      <BeforeLeavingContext.Provider value={register}>
        {children}
      </BeforeLeavingContext.Provider>
    )
  }
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
      <AppWindow className="size-10 text-muted-foreground opacity-50" />
      <div>
        <h1 className="font-medium">Scribe is open in another tab</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Only one tab can be used at a time, so that your notes are not
          overwritten. If you continue here, the other tab saves its text first.
        </p>
      </div>
      <form
        className="w-32"
        onSubmit={(event) => {
          event.preventDefault()
          takeOver()
        }}
      >
        <SubmitButton busy={state === "switching"}>Use here</SubmitButton>
      </form>
    </main>
  )
}
