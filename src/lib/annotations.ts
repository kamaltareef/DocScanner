// Marks added to a PDF page in the editor. Kept apart from the PDF code so the
// editor can draw them without loading pdf-lib.
//
// Coordinates are in points on the unrotated page, measured from the top-left
// corner of its visible area (y grows downwards, as on screen). The page can be
// shown turned by a multiple of 90°; `viewTransform` maps between the two.

export type TextFont = 'sans-serif' | 'serif' | 'monospace'

/** Box over a line of the page's own text that a text mark replaces. */
export type Cover = { x: number; y: number; w: number; h: number }

export type Annot =
  | {
      id: number
      kind: 'text'
      x: number
      y: number
      text: string
      size: number
      color: string
      angle: number
      font?: TextFont
      /** Set when this text replaces a line of the page's own text, which is whited out. */
      cover?: Cover
    }
  | { id: number; kind: 'path'; points: [number, number][]; color: string; width: number }
  | { id: number; kind: 'rect'; x: number; y: number; w: number; h: number; style: 'highlight' | 'whiteout' }
  | { id: number; kind: 'image'; x: number; y: number; w: number; h: number; href: string; angle: number }

export const HIGHLIGHT_COLOR = '#fde047'
export const HIGHLIGHT_OPACITY = 0.55
export const TEXT_LINE_HEIGHT = 1.3
const FONT_FAMILIES: Record<TextFont, string> = {
  'sans-serif': 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif',
  serif: 'Times New Roman, Georgia, serif',
  monospace: 'Courier New, monospace',
}

let nextId = 1
export const newAnnotId = () => nextId++

/** Size of the page as shown, and how to turn page points into shown points and back. */
export function viewTransform(rotation: number, width: number, height: number) {
  const r = ((rotation % 360) + 360) % 360
  const turned = r === 90 || r === 270
  return {
    width: turned ? height : width,
    height: turned ? width : height,
    // SVG matrix(a b c d e f) from page points to shown points.
    matrix:
      r === 90
        ? `matrix(0 1 -1 0 ${height} 0)`
        : r === 180
          ? `matrix(-1 0 0 -1 ${width} ${height})`
          : r === 270
            ? `matrix(0 -1 1 0 0 ${width})`
            : 'matrix(1 0 0 1 0 0)',
    toPage(vx: number, vy: number): [number, number] {
      if (r === 90) return [vy, height - vx]
      if (r === 180) return [width - vx, height - vy]
      if (r === 270) return [width - vy, vx]
      return [vx, vy]
    },
  }
}

// Hebrew, Arabic and the other right-to-left scripts.
const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/
const LTR_CHAR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/

/** Whether a line reads right to left, from its first letter. */
export function isRtl(text: string) {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return true
    if (LTR_CHAR.test(ch)) return false
  }
  return document.documentElement.dir === 'rtl'
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function itemMarkup(a: Annot, hitArea: boolean) {
  switch (a.kind) {
    case 'rect':
      return a.style === 'highlight'
        ? `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="${HIGHLIGHT_COLOR}" opacity="${HIGHLIGHT_OPACITY}" style="mix-blend-mode:multiply"/>`
        : `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#ffffff"/>`
    case 'path': {
      const d = a.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
      // A single tap draws a dot.
      const path = a.points.length === 1 ? `${d}l0.01 0` : d
      const stroke = `fill="none" stroke-linecap="round" stroke-linejoin="round" d="${path}"`
      // A wide invisible line makes a thin stroke easy to pick with a finger.
      const hit = hitArea ? `<path ${stroke} stroke="transparent" stroke-width="${Math.max(a.width, 14)}"/>` : ''
      return `${hit}<path ${stroke} stroke="${a.color}" stroke-width="${a.width}"/>`
    }
    case 'text': {
      const lines = a.text.split('\n')
      const tspans = lines
        .map((line, i) => {
          const y = a.y + a.size * (TEXT_LINE_HEIGHT * i + 0.9)
          // Right-to-left lines start at the anchor and run leftwards.
          const dir = isRtl(line) ? ' direction="rtl" unicode-bidi="plaintext"' : ''
          return `<text x="${a.x}" y="${y}"${dir} xml:space="preserve">${escape(line)}</text>`
        })
        .join('')
      return `<g transform="rotate(${a.angle} ${a.x} ${a.y})" font-size="${a.size}" font-family="${FONT_FAMILIES[a.font ?? 'sans-serif']}" fill="${a.color}">${tspans}</g>`
    }
    case 'image':
      return `<image x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" href="${a.href}" preserveAspectRatio="none" transform="rotate(${a.angle} ${a.x} ${a.y})"/>`
  }
}

/** The white boxes hiding the page's own text where it was replaced. */
export function coversOf(annots: Annot[]) {
  return annots.flatMap((a) => (a.kind === 'text' && a.cover ? [a.cover] : []))
}

/**
 * SVG markup for the marks, in page points. Covers and boxes come first
 * because the saved PDF draws them underneath everything else. `covers`
 * leaves out the covers, for when they are drawn separately.
 */
export function annotationsMarkup(annots: Annot[], { hitArea = false, covers = true } = {}) {
  const coverMarkup = covers
    ? coversOf(annots)
        .map((c) => `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="#ffffff" pointer-events="none"/>`)
        .join('')
    : ''
  const ordered = [...annots.filter((a) => a.kind === 'rect'), ...annots.filter((a) => a.kind !== 'rect')]
  return coverMarkup + ordered.map((a) => `<g data-id="${a.id}">${itemMarkup(a, hitArea)}</g>`).join('')
}

/** Moves a mark by the given distance in page points. */
export function moveAnnot(a: Annot, dx: number, dy: number): Annot {
  if (a.kind === 'path') return { ...a, points: a.points.map(([x, y]) => [x + dx, y + dy]) }
  return { ...a, x: a.x + dx, y: a.y + dy }
}

/** Makes text or a picture bigger or smaller, keeping its corner in place. */
export function resizeAnnot(a: Annot, factor: number): Annot {
  if (a.kind === 'text') return { ...a, size: Math.min(200, Math.max(4, a.size * factor)) }
  if (a.kind === 'image') return { ...a, w: a.w * factor, h: a.h * factor }
  return a
}
