import { useCallback, useEffect, useState } from "react"
import { isSameList, type ListPlace } from "@/lib/use-address"

/** How long after the last letter the search starts. */
const TYPING_DELAY = 300

/**
 * What somebody searches for. Kept only here and not in the address, because that
 * would put it into the history of the browser and into logs.
 */
export function useSearch(place: ListPlace) {
  /** What is in the field. */
  const [text, setText] = useState("")
  /** What the results are for. Empty if there is no search. */
  const [term, setTerm] = useState("")

  const change = useCallback((text: string) => {
    setText(text)
    if (!text.trim()) setTerm("")
  }, [])
  const end = useCallback(() => change(""), [change])

  // Opening another folder ends the search, also with the browser's back button.
  const [shown, setShown] = useState(place)
  if (!isSameList(shown, place)) {
    setShown(place)
    end()
  }

  useEffect(() => {
    const next = text.trim()
    if (!next) return
    const timer = setTimeout(() => setTerm(next), TYPING_DELAY)
    return () => clearTimeout(timer)
  }, [text])

  return {
    text,
    term,
    change,
    end,
    /** The results on screen are not yet for what is in the field. */
    isWaiting: text.trim() !== term,
  }
}

export type Search = ReturnType<typeof useSearch>
