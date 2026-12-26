import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

// Browser features that Radix UI uses and jsdom does not have.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)

afterEach(cleanup)
