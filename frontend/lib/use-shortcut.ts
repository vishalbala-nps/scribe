import { useEffect } from "react"

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** How to write the shortcut for a new note on this computer. */
export const newNoteKeys = () => (isMac() ? "⌘⌥N" : "Ctrl+Alt+N")

/**
 * Runs something on ⌘⌥N or Ctrl+Alt+N. Browsers keep ⌘N and Ctrl+N for a new
 * window.
 */
export function useNewNoteShortcut(action: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const control = isMac()
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey
      // "code" is the key itself. With ⌥, a Mac would give another letter.
      if (!control || !event.altKey || event.code !== "KeyN") return
      // On Windows, the key AltGr counts as Ctrl+Alt. Polish people type ń so.
      if (event.getModifierState("AltGraph") || event.repeat) return
      // A question is open, such as "Delete note?".
      if (document.querySelector('[role="alertdialog"], [role="dialog"]'))
        return
      event.preventDefault()
      action()
    }
    // Before the editor sees it.
    window.addEventListener("keydown", onKeyDown, { capture: true })
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true })
  }, [action])
}
