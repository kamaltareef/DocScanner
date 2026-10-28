import { BlendMode, degrees, PDFDocument, rgb, type PDFPage } from 'pdf-lib'
import { annotationsMarkup, coversOf, HIGHLIGHT_COLOR, HIGHLIGHT_OPACITY, type Annot } from './annotations'
import { loadPdf, type Progress } from './convert'
import { canvasToBlob } from './images'

export type EditedPage = {
  /** 0-based page number in the original file. */
  index: number
  /** Extra clockwise turn, in degrees. */
  rotation: number
  annots: Annot[]
}

// Marks other than boxes are drawn at up to 3 pixels per point (216 DPI).
const MAX_SCALE = 3
const MAX_OVERLAY_PIXELS = 12_000_000

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Draws an SVG to a transparent PNG with the browser's own renderer. */
async function svgToPng(svg: string, width: number, height: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
    const png = await canvasToBlob(canvas, 'image/png')
    canvas.width = canvas.height = 0
    return new Uint8Array(await png.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function drawAnnotations(pdf: PDFDocument, page: PDFPage, annots: Annot[]) {
  const box = page.getCropBox()
  // Page points (top-left origin) → PDF points (bottom-left origin).
  const toPdfY = (y: number, h = 0) => box.y + box.height - y - h

  // Replaced text is hidden first, so everything else can go over it.
  for (const c of coversOf(annots)) {
    page.drawRectangle({ x: box.x + c.x, y: toPdfY(c.y, c.h), width: c.w, height: c.h, color: rgb(1, 1, 1) })
  }

  // Boxes are drawn as real PDF shapes so highlights tint the text under them.
  for (const a of annots) {
    if (a.kind !== 'rect') continue
    const highlight = a.style === 'highlight'
    page.drawRectangle({
      x: box.x + a.x,
      y: toPdfY(a.y, a.h),
      width: a.w,
      height: a.h,
      color: highlight ? hexToRgb(HIGHLIGHT_COLOR) : rgb(1, 1, 1),
      opacity: highlight ? HIGHLIGHT_OPACITY : 1,
      blendMode: highlight ? BlendMode.Multiply : BlendMode.Normal,
    })
  }

  // Text, drawings and pictures go on as one picture over the page, so any
  // language and font the device has comes out as it looked in the editor.
  const rest = annots.filter((a) => a.kind !== 'rect')
  if (rest.length === 0) return
  const scale = Math.min(MAX_SCALE, Math.sqrt(MAX_OVERLAY_PIXELS / (box.width * box.height)))
  const width = Math.round(box.width * scale)
  const height = Math.round(box.height * scale)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${box.width} ${box.height}">${annotationsMarkup(rest, { covers: false })}</svg>`
  const overlay = await pdf.embedPng(await svgToPng(svg, width, height))
  page.drawImage(overlay, { x: box.x, y: box.y, width: box.width, height: box.height })
}

/** Builds a new PDF with the pages in the given order, turned and marked up. */
export async function saveEditedPdf(file: Blob, pages: EditedPage[], onProgress?: Progress) {
  const source = await loadPdf(file)
  const out = await PDFDocument.create()
  const copied = await out.copyPages(
    source,
    pages.map((p) => p.index),
  )
  for (const [i, page] of copied.entries()) {
    const { rotation, annots } = pages[i]
    out.addPage(page)
    if (rotation) page.setRotation(degrees((((page.getRotation().angle + rotation) % 360) + 360) % 360))
    if (annots.length) await drawAnnotations(out, page, annots)
    onProgress?.(i + 1, copied.length)
  }
  return new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' })
}
