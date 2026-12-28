const letters = new Intl.Segmenter()

/** The first letters of the first two words. An emoji counts as one letter. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...letters.segment(word)][0]?.segment ?? "")
    .join("")
    .toUpperCase()
}
