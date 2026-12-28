import { useEffect } from "react"

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** N for a new note, and F to find one. */
type Letter = "N" | "F"

/** How to write a shortcut on this computer. */
export const keysOf = (letter: Letter) =>
  isMac() ? `⌘⌥${letter}` : `Ctrl+Alt+${letter}`

/**
 * Runs something on ⌘⌥ or Ctrl+Alt with a letter. Browsers keep shortcuts such as
 * ⌘N and ⌘F for themselves, and ⌘K makes a link in the editor.
 */
export function useShortcut(letter: Letter, action: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const control = isMac()
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey
      // "code" is the key itself. With ⌥, a Mac would give another letter.
      if (!control || !event.altKey || event.code !== `Key${letter}`) return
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
  }, [letter, action])
}
