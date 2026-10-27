import { PDFDocument } from 'pdf-lib'
import type { PageSize, Progress } from './convert'
import { canvasToBlob } from './images'

export type Block =
  | { id: number; kind: 'heading' | 'paragraph'; text: string }
  | { id: number; kind: 'image'; file: File }
  | { id: number; kind: 'pageBreak' }

export type TextSize = 'small' | 'medium' | 'large'

// PDF units are points (1/72 inch).
const PAGE_SIZES: Record<Exclude<PageSize, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
}
const MARGIN = 56
const BODY_SIZE: Record<TextSize, number> = { small: 10, medium: 12, large: 15 }
const LINE_HEIGHT = 1.45
// Pixels per point: 3 ≈ 216 DPI, sharp when printed.
const SCALE = 3
const FONT_FAMILY = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif'

// Hebrew, Arabic and the other right-to-left scripts.
const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/
const LTR_CHAR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/

/** Direction of a line, from its first letter. Lines without letters follow the app. */
function lineDirection(text: string): CanvasDirection {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return 'rtl'
    if (LTR_CHAR.test(ch)) return 'ltr'
  }
  return document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr'
}

/** Breaks text into lines that fit the width, splitting words longer than a line. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const next = line + word
      if (!line || ctx.measureText(next).width <= width) {
        line = next
        continue
      }
      lines.push(line.trimEnd())
      line = word.trimStart()
      while (line && ctx.measureText(line).width > width) {
        let cut = line.length - 1
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut--
        lines.push(line.slice(0, cut))
        line = line.slice(cut)
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

type Page = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }

/**
 * Lays the blocks out on pages and draws them with the browser's own text
 * engine, so any language and right-to-left text come out right. Each page
 * is saved into the PDF as an image.
 */
export async function createPdf(
  blocks: Block[],
  { title, pageSize, textSize }: { title: string; pageSize: Exclude<PageSize, 'fit'>; textSize: TextSize },
  onProgress?: Progress,
) {
  const [pageWidth, pageHeight] = PAGE_SIZES[pageSize]
  const contentWidth = pageWidth - MARGIN * 2
  const bottom = pageHeight - MARGIN
  const body = BODY_SIZE[textSize]

  const pdf = await PDFDocument.create()
  let current: Page | null = null
  let pageCount = 0
  let y = 0

  // Pages are encoded as soon as they are full so only one big canvas is in memory.
  const finishPage = async () => {
    if (!current) return
    const { canvas } = current
    current = null
    // JPEG keeps photos small; at this resolution text stays crisp.
    const jpg = await canvasToBlob(canvas, 'image/jpeg', 0.92)
    canvas.width = canvas.height = 0
    const image = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
    pdf.addPage([pageWidth, pageHeight]).drawImage(image, { x: 0, y: 0, width: pageWidth, height: pageHeight })
    pageCount++
    // The total isn't known until the end, so report pages done so far.
    onProgress?.(pageCount, pageCount + 1)
  }

  const newPage = async () => {
    await finishPage()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(pageWidth * SCALE)
    canvas.height = Math.round(pageHeight * SCALE)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    // Draw in points from here on.
    ctx.scale(SCALE, SCALE)
    ctx.fillStyle = '#111827'
    current = { canvas, ctx }
    y = MARGIN
  }
  const page = () => current!.ctx
  await newPage()

  const drawText = async (text: string, size: number, weight: number, align: 'start' | 'center', spaceAfter: number) => {
    const font = `${weight} ${size}px ${FONT_FAMILY}`
    page().font = font
    const lineHeight = size * LINE_HEIGHT
    for (const line of wrap(page(), text, contentWidth)) {
      if (y + lineHeight > bottom) await newPage()
      const ctx = page()
      ctx.font = font
      ctx.direction = lineDirection(line)
      ctx.textAlign = align === 'center' ? 'center' : 'start'
      const x = align === 'center' ? pageWidth / 2 : ctx.direction === 'rtl' ? pageWidth - MARGIN : MARGIN
      // Baseline sits about 80% down the line box.
      ctx.fillText(line, x, y + lineHeight * 0.8)
      y += lineHeight
    }
    y += spaceAfter
  }

  if (title.trim()) await drawText(title.trim(), body * 2, 700, 'center', body * 1.2)

  for (const block of blocks) {
    if (block.kind === 'pageBreak') {
      await newPage()
    } else if (block.kind === 'heading') {
      if (!block.text.trim()) continue
      // Keep a heading with at least two lines of what follows it.
      if (y + body * 1.5 * LINE_HEIGHT + body * LINE_HEIGHT * 2 > bottom) await newPage()
      else if (y > MARGIN) y += body * 0.6
      await drawText(block.text.trim(), body * 1.5, 700, 'start', body * 0.5)
    } else if (block.kind === 'paragraph') {
      if (!block.text.trim()) continue
      await drawText(block.text.replace(/\s+$/, ''), body, 400, 'start', body * 0.8)
    } else if (block.kind === 'image') {
      const bitmap = await createImageBitmap(block.file, { imageOrientation: 'from-image' })
      const maxHeight = bottom - MARGIN
      const scale = Math.min(contentWidth / bitmap.width, maxHeight / bitmap.height, 1)
      const w = bitmap.width * scale
      const h = bitmap.height * scale
      if (y + h > bottom) await newPage()
      page().drawImage(bitmap, (pageWidth - w) / 2, y, w, h)
      bitmap.close()
      y += h + body
    }
  }

  await finishPage()
  if (title.trim()) pdf.setTitle(title.trim())
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}
