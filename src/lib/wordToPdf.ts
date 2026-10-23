import { renderAsync } from 'docx-preview'
import html2canvas from 'html2canvas-pro'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import type { Progress } from './convert'
import { UnsupportedWordError } from './errors'
import { canvasToBlob } from './images'

const PX_PER_PT = 96 / 72
// Render at up to 2× for sharp text, but keep each canvas under iOS Safari's
// ~16.7 million pixel limit.
const MAX_SCALE = 2
const MAX_CANVAS_PIXELS = 16_000_000

type Slice = { top: number; bottom: number; offset: number }

function lengthToPx(value: string, fallback: number) {
  const n = parseFloat(value)
  if (Number.isNaN(n)) return fallback
  return value.endsWith('pt') ? n * PX_PER_PT : n
}

/**
 * docx-preview ignores Word's "right-to-left table" setting (w:bidiVisual), which
 * Hebrew and Arabic documents use for almost every table. Read it from the file
 * and flip those tables. Tables appear in the same order in the XML and the DOM.
 */
async function applyRtlTables(file: Blob, host: HTMLElement) {
  const zip = await JSZip.loadAsync(file)
  const xml = await zip.file('word/document.xml')?.async('string')
  if (!xml) return
  const rtl: boolean[] = []
  for (const match of xml.matchAll(/<w:tbl>\s*(<w:tblPr>[\s\S]*?<\/w:tblPr>)?/g)) {
    rtl.push(/<w:bidiVisual(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(match[1] ?? ''))
  }
  // Only body tables: header and footer tables live in other XML files.
  const tables = host.querySelectorAll<HTMLTableElement>('article table')
  tables.forEach((table, i) => {
    if (rtl[i]) table.dir = 'rtl'
  })
}

/** Waits until fonts and images inside the rendered document have loaded. */
async function settle(root: HTMLElement) {
  await document.fonts.ready
  await Promise.all(
    [...root.querySelectorAll('img')]
      .filter((img) => !img.complete)
      .map(
        (img) =>
          new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true })
            img.addEventListener('error', resolve, { once: true })
          }),
      ),
  )
}

/**
 * Splits one rendered Word page into PDF pages. docx-preview only breaks pages
 * where Word recorded a break, so a page can come out taller than the paper.
 * Cuts are placed between paragraphs and table rows so lines aren't sliced.
 */
function planSlices(section: HTMLElement, pageHeight: number): Slice[] {
  const total = section.offsetHeight
  if (total <= pageHeight + 1) return [{ top: 0, bottom: total, offset: 0 }]

  const style = getComputedStyle(section)
  const padTop = parseFloat(style.paddingTop) || 0
  const padBottom = parseFloat(style.paddingBottom) || 0
  const sectionTop = section.getBoundingClientRect().top

  const breaks = new Set<number>()
  for (const el of section.querySelectorAll<HTMLElement>('article > *, article tr')) {
    const top = Math.round(el.getBoundingClientRect().top - sectionTop)
    if (top > padTop) breaks.add(top)
  }
  const candidates = [...breaks].sort((a, b) => a - b)

  const slices: Slice[] = []
  let top = 0
  let offset = 0
  while (true) {
    const room = pageHeight - offset - padBottom
    if (total - top <= pageHeight - offset) {
      slices.push({ top, bottom: total, offset })
      break
    }
    const fits = candidates.filter((c) => c > top && c <= top + room)
    // A single block taller than a page has to be cut mid-way.
    const bottom = fits.length ? fits[fits.length - 1] : top + room
    slices.push({ top, bottom, offset })
    top = bottom
    offset = padTop
  }
  return slices
}

export async function wordToPdf(file: Blob, onProgress?: Progress) {
  // Laid out behind the app so the user never sees it. Not position:fixed:
  // html2canvas only captures the part of a fixed element inside the viewport.
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;top:0;left:0;z-index:-1;pointer-events:none;background:#fff;color:#000;width:max-content'
  host.setAttribute('aria-hidden', 'true')
  document.body.append(host)

  try {
    try {
      await renderAsync(file, host, undefined, {
        inWrapper: false,
        breakPages: true,
        ignoreLastRenderedPageBreak: false,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        useBase64URL: true,
        experimental: true,
      })
    } catch (e) {
      // Old .doc files and other non-.docx files fail here.
      throw new UnsupportedWordError(e instanceof Error ? e.message : String(e))
    }
    await applyRtlTables(file, host)
    await settle(host)

    const sections = [...host.querySelectorAll<HTMLElement>('section.docx')]
    if (sections.length === 0) throw new UnsupportedWordError('No pages found')

    const plans = sections.map((section) => {
      const width = section.offsetWidth
      const height = lengthToPx(section.style.minHeight, width * Math.SQRT2)
      return { section, width, height, slices: planSlices(section, height) }
    })
    const totalPages = plans.reduce((n, p) => n + p.slices.length, 0)

    const pdf = await PDFDocument.create()
    let done = 0
    for (const { section, width, height, slices } of plans) {
      const scale = Math.min(MAX_SCALE, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)))

      for (const slice of slices) {
        const sliceHeight = slice.bottom - slice.top
        const shot = await html2canvas(section, {
          scale,
          backgroundColor: '#ffffff',
          logging: false,
          // The crop rectangle is measured from the element's own top-left corner.
          x: 0,
          y: slice.top,
          width,
          height: sliceHeight,
          windowWidth: Math.max(window.innerWidth, host.scrollWidth),
          windowHeight: Math.max(window.innerHeight, host.scrollHeight),
        })

        // Place the slice on a full white page, below the top margin if it continues a page.
        const page = document.createElement('canvas')
        page.width = Math.round(width * scale)
        page.height = Math.round(height * scale)
        const ctx = page.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, page.width, page.height)
        ctx.drawImage(shot, 0, Math.round(slice.offset * scale))
        shot.width = shot.height = 0

        const jpg = await canvasToBlob(page, 'image/jpeg', 0.85)
        page.width = page.height = 0
        const embedded = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
        const w = width / PX_PER_PT
        const h = height / PX_PER_PT
        pdf.addPage([w, h]).drawImage(embedded, { x: 0, y: 0, width: w, height: h })
        onProgress?.(++done, totalPages)
      }
    }

    const bytes = await pdf.save()
    return new Blob([bytes as BlobPart], { type: 'application/pdf' })
  } finally {
    host.remove()
  }
}
