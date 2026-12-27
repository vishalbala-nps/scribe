import { useRef, useState } from "react"
import { messageOf } from "@/lib/auth"

/** Runs what a button does, one at a time, and keeps its error to show it. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Changes at once, so a second click cannot be faster.
  const running = useRef(false)

  async function run(action: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (error) {
      setError(messageOf(error))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { busy, error, setError, run }
}
