/** The most bytes of a name. Most systems refuse more than 255, with the ending. */
const MAX_NAME_BYTES = 200

/** Gives a file to the browser, which saves it like any other download. */
export function download(name: string, content: Blob) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  // Some browsers start reading the file a moment after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** The name of a note's file, by the same rules as in the zip of the API. */
export function fileNameOf(title: string): string {
  // The last part is half of an emoji.
  const safe = title.replace(/[/\\:*?"<>|\0-\x1f]|\p{Cs}/gu, "_").trim()
  if (/^\.*$/.test(safe)) return "Untitled.md"
  const encoder = new TextEncoder()
  let name = ""
  let bytes = 0
  for (const letter of safe) {
    bytes += encoder.encode(letter).length
    if (bytes > MAX_NAME_BYTES) break
    name += letter
  }
  return `${name}.md`
}
