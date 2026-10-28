import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { isRtl, type TextFont } from './annotations'

/** A line of the page's own text, in page points measured from the top-left corner. */
export type TextLine = {
  text: string
  /** Left and right ends, and the baseline. */
  left: number
  right: number
  baseline: number
  size: number
  font: TextFont
  rtl: boolean
}

function fontOf(family: string | undefined): TextFont {
  if (family === 'serif') return 'serif'
  if (family === 'monospace') return 'monospace'
  return 'sans-serif'
}

/**
 * Finds the lines of text on a page. PDFs store text in pieces (a word, a run
 * of letters, sometimes single letters), so pieces on the same baseline that
 * sit close together are joined. Only level text is returned: turned or
 * slanted text can't be covered by a straight box. Scanned pages have no text.
 */
export async function readTextLines(page: PDFPageProxy): Promise<TextLine[]> {
  const content = await page.getTextContent()
  const [viewLeft, , , viewTop] = page.view

  const pieces = (content.items as TextItem[])
    .filter((item) => 'str' in item && item.str.trim() !== '')
    .map((item) => {
      const [a, b, c, d, e, f] = item.transform
      return { item, a, b, c, d, x: e - viewLeft, baseline: viewTop - f, size: Math.hypot(c, d) }
    })
    .filter(({ a, b, c, size }) => a > 0 && size > 0 && Math.abs(b) < 0.01 * a && Math.abs(c) < 0.01 * size)
    .sort((p, q) => p.baseline - q.baseline || p.x - q.x)

  const lines: { parts: typeof pieces; left: number; right: number; baseline: number; size: number }[] = []
  for (const piece of pieces) {
    const right = piece.x + piece.item.width
    const line = lines.find(
      (l) =>
        Math.abs(l.baseline - piece.baseline) < l.size * 0.25 &&
        Math.abs(l.size - piece.size) < l.size * 0.3 &&
        piece.x < l.right + l.size * 1.2 &&
        right > l.left - l.size * 1.2,
    )
    if (line) {
      line.parts.push(piece)
      line.left = Math.min(line.left, piece.x)
      line.right = Math.max(line.right, right)
    } else {
      lines.push({ parts: [piece], left: piece.x, right, baseline: piece.baseline, size: piece.size })
    }
  }

  return lines.map((line) => {
    const rtl = isRtl(line.parts.map((p) => p.item.str).join(''))
    // Join in reading order, adding a space where the pieces are apart.
    const ordered = [...line.parts].sort((p, q) => (rtl ? q.x - p.x : p.x - q.x))
    let text = ''
    let edge = 0
    for (const [i, p] of ordered.entries()) {
      const gap = rtl ? edge - (p.x + p.item.width) : p.x - edge
      if (i > 0 && gap > line.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(p.item.str)) text += ' '
      text += p.item.str
      edge = rtl ? p.x : p.x + p.item.width
    }
    return {
      text: text.trim(),
      left: line.left,
      right: line.right,
      baseline: line.baseline,
      size: line.size,
      font: fontOf(content.styles[line.parts[0].item.fontName]?.fontFamily),
      rtl,
    }
  })
}
