"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

/**
 * - checking: the first moment after loading.
 * - active: this is the tab in use.
 * - blocked: another tab is in use.
 * - switching: the user chose this tab, and the other one is still saving.
 */
export type TabState = "checking" | "active" | "blocked" | "switching"

/** On a reload, the page before this one can take a moment to let go. */
const CHECKING_TIME = 500
/** Longer than a working tab needs to save and step aside. */
const NO_ANSWER_TIME = 6000

/**
 * Lets only one tab of this browser be active. The active tab holds a lock,
 * which the browser releases when the tab is closed or crashes. The others wait
 * in line for it, so one of them continues when the active tab is closed.
 *
 * `beforeLeaving` runs before this tab steps aside for another one.
 */
export function useSingleTab(
  name: string,
  beforeLeaving: () => Promise<unknown>
) {
  const [state, setState] = useState<TabState>("checking")
  const takeOverRef = useRef(() => {})
  const callback = useRef(beforeLeaving)
  useEffect(() => {
    callback.current = beforeLeaving
  })

  useEffect(() => {
    let stopped = false
    /** Lets go of the lock. Null while this tab does not have it. */
    let release: (() => void) | null = null
    let place = new AbortController()
    let noAnswerTimer: ReturnType<typeof setTimeout> | undefined
    const channel = new BroadcastChannel(name)

    /** `cancelled` belongs to the request that got the lock. */
    function onLock(cancelled?: AbortSignal) {
      // Chrome can still give the lock to a request that was just cancelled.
      // Keeping it would block every tab, also this one, so give it back.
      if (stopped || cancelled?.aborted) return
      clearTimeout(checkingTimer)
      clearTimeout(noAnswerTimer)
      setState("active")
      return new Promise<void>((resolve) => {
        release = resolve
      })
    }

    /** Joins the end of the line, or takes the lock from a tab that hangs. */
    async function getInLine(steal = false) {
      place.abort()
      const mine = (place = new AbortController())
      try {
        await navigator.locks.request(
          name,
          steal ? { steal } : { signal: mine.signal },
          () => onLock(mine.signal)
        )
      } catch {
        // Either this tab left the line itself, or another tab took the lock.
        if (!stopped && release) {
          release = null
          leave()
        }
      }
    }

    function leave() {
      // Stops the page now, so its drafts are free before the next tab starts.
      flushSync(() => setState("blocked"))
      release?.()
      release = null
      void getInLine()
    }

    channel.onmessage = async () => {
      // Another tab was chosen. If this one is only waiting, let that one pass.
      if (!release) {
        if (!stopped) {
          clearTimeout(noAnswerTimer)
          setState("blocked")
          void getInLine()
        }
        return
      }
      await callback.current().catch(() => {})
      if (!stopped && release !== null) leave()
    }

    takeOverRef.current = () => {
      setState("switching")
      channel.postMessage("step aside")
      noAnswerTimer = setTimeout(() => void getInLine(true), NO_ANSWER_TIME)
    }

    const checkingTimer = setTimeout(() => {
      setState("blocked")
    }, CHECKING_TIME)

    // Browsers only offer locks on https and localhost.
    if ("locks" in navigator) void getInLine()
    else void Promise.resolve().then(() => onLock())

    return () => {
      stopped = true
      clearTimeout(checkingTimer)
      clearTimeout(noAnswerTimer)
      channel.close()
      place.abort()
      release?.()
    }
  }, [name])

  const takeOver = useCallback(() => takeOverRef.current(), [])
  return { state, takeOver }
}
