const LENGTH = 2000
/** How much of a very long line is shown before the difference. */
const BEFORE = 100

/**
 * Two texts from the line of their first difference on, and not too much of them. So the
 * difference is visible at once, also far down in a long note.
 */
export function fromDifference(a: string, b: string): [string, string] {
  if (a === b) return [cut(a, 0), cut(b, 0)]
  let index = 0
  while (index < a.length && a[index] === b[index]) index++
  const line = index === 0 ? 0 : a.lastIndexOf("\n", index - 1) + 1
  const start = Math.max(line, index - BEFORE)
  return [cut(a, start), cut(b, start)]
}

function cut(text: string, start: number) {
  const from = whole(text, start)
  const to = whole(text, from + LENGTH)
  return (
    (from > 0 ? "… " : "") +
    text.slice(from, to) +
    (to < text.length ? " …" : "")
  )
}

/** One place earlier if this is in the middle of an emoji. */
const whole = (text: string, index: number) =>
  /[\uDC00-\uDFFF]/.test(text[index] ?? "") && index > 0 ? index - 1 : index
