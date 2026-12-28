// @vitest-environment jsdom
import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { useSingleTab } from "@/lib/use-single-tab"

type Callback = () => Promise<void>

/**
 * Behaves like Google Chrome 159: a request that is cancelled right after it was
 * made can still get the lock.
 */
function locksLikeChrome() {
  let last: Promise<unknown> = Promise.resolve()
  return {
    request: (_name: string, _options: LockOptions, callback: Callback) =>
      (last = last.then(callback)),
  }
}

function Tab() {
  return useSingleTab("test", async () => {}).state
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      close() {}
      postMessage() {}
    }
  )
  Object.defineProperty(navigator, "locks", {
    value: locksLikeChrome(),
    configurable: true,
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// While developing, React starts every component, stops it and starts it again.
it("a start that was stopped at once does not keep the tab blocked", async () => {
  const element = document.createElement("div")
  const root = createRoot(element)
  await act(async () => {
    root.render(
      <StrictMode>
        <Tab />
      </StrictMode>
    )
  })
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(element.textContent).toBe("active")
  await act(async () => root.unmount())
})
