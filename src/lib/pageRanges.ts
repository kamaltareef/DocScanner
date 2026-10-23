/**
 * Parses text like "1-3, 5, 8-" into a sorted list of 1-based page numbers.
 * An open range ("8-") runs to the last page. Returns null if the text is invalid
 * or names a page outside 1..pageCount.
 */
export function parsePageRanges(text: string, pageCount: number): number[] | null {
  const pages = new Set<number>()
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return null

  for (const part of parts) {
    const match = /^(\d+)\s*(?:-\s*(\d*))?$/.exec(part)
    if (!match) return null
    const start = Number(match[1])
    const end = match[2] === undefined ? start : match[2] === '' ? pageCount : Number(match[2])
    if (start < 1 || end > pageCount || start > end) return null
    for (let p = start; p <= end; p++) pages.add(p)
  }
  return [...pages].sort((a, b) => a - b)
}
