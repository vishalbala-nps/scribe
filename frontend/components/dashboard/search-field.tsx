import { Loader2, Search as SearchIcon, X } from "lucide-react"
import type { RefObject } from "react"
import { MAX_SEARCH_LENGTH } from "@/lib/data/notes"
import type { Search } from "@/lib/use-search"
import { keysOf } from "@/lib/use-shortcut"

/** Searches all notes. Escape and the X end the search. */
export function SearchField({
  search,
  busy,
  inputRef,
  onFocus,
}: {
  search: Search
  busy: boolean
  /** For the shortcut that leads here. */
  inputRef: RefObject<HTMLInputElement | null>
  onFocus: () => void
}) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-muted px-2.5 focus-within:ring-2 focus-within:ring-ring">
      {busy ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
      ) : (
        <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      <input
        ref={inputRef}
        type="search"
        aria-label="Search all notes"
        title={`Search (${keysOf("F")})`}
        placeholder="Search"
        // On phones, a smaller font would make the browser zoom in.
        className="min-w-0 flex-1 bg-transparent py-1.5 text-base outline-none placeholder:text-muted-foreground md:text-xs [&::-webkit-search-cancel-button]:hidden"
        autoComplete="off"
        maxLength={MAX_SEARCH_LENGTH}
        value={search.text}
        onChange={(event) => search.change(event.target.value)}
        onFocus={onFocus}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          event.preventDefault()
          if (search.text) search.end()
          else event.currentTarget.blur()
        }}
      />
      {search.text && (
        <button
          type="button"
          aria-label="End search"
          className="shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
          onClick={() => {
            search.end()
            inputRef.current?.focus()
          }}
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
