import { PDFDocument } from 'pdf-lib'
import { EncryptedPdfError } from './errors'
import { canvasToBlob, prepareImage } from './images'
import { openPdf, renderPage } from './pdfjs'

export type PageSize = 'fit' | 'a4' | 'letter'

// PDF units are points (1/72 inch).
const PAGE_SIZES: Record<Exclude<PageSize, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
}
const PAGE_MARGIN = 24

export type Progress = (done: number, total: number) => void


function toPdfBlob(bytes: Uint8Array) {
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

export async function loadPdf(file: Blob) {
  try {
    return await PDFDocument.load(await file.arrayBuffer())
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.message)) throw new EncryptedPdfError(e.message)
    throw e
  }
}

type EmbeddedImage = Awaited<ReturnType<PDFDocument['embedJpg']>>

function addImagePage(pdf: PDFDocument, image: EmbeddedImage, width: number, height: number, pageSize: PageSize, margin: number) {
  if (pageSize === 'fit') {
    // One image pixel per point keeps the page proportional to the photo.
    pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height })
    return
  }
  let [w, h] = PAGE_SIZES[pageSize]
  // Landscape photos get a landscape page.
  if (width > height) [w, h] = [h, w]
  const page = pdf.addPage([w, h])
  const scale = Math.min((w - margin * 2) / width, (h - margin * 2) / height)
  const dw = width * scale
  const dh = height * scale
  page.drawImage(image, { x: (w - dw) / 2, y: (h - dh) / 2, width: dw, height: dh })
}

export async function imagesToPdf(images: Blob[], pageSize: PageSize, onProgress?: Progress) {
  const pdf = await PDFDocument.create()
  for (const [i, file] of images.entries()) {
    const img = await prepareImage(file)
    addImagePage(pdf, await pdf.embedJpg(img.bytes), img.width, img.height, pageSize, PAGE_MARGIN)
    onProgress?.(i + 1, images.length)
  }
  return toPdfBlob(await pdf.save())
}

/** Builds a PDF from scanned pages, which are already upright JPEGs, without re-encoding them. */
export async function scansToPdf(pages: { blob: Blob; width: number; height: number }[], pageSize: PageSize, onProgress?: Progress) {
  const pdf = await PDFDocument.create()
  for (const [i, page] of pages.entries()) {
    const image = await pdf.embedJpg(new Uint8Array(await page.blob.arrayBuffer()))
    // No margin: a scanned page should fill the paper like a photocopy.
    addImagePage(pdf, image, page.width, page.height, pageSize, 0)
    onProgress?.(i + 1, pages.length)
  }
  return toPdfBlob(await pdf.save())
}

export async function pdfToImages(file: Blob, format: 'jpeg' | 'png', onProgress?: Progress) {
  const { pdf, close } = await openPdf(await file.arrayBuffer())
  try {
    const images: Blob[] = []
    for (let n = 1; n <= pdf.numPages; n++) {
      // Scale 2 ≈ 144 DPI: readable on screen and fine for most printing.
      const canvas = await renderPage(pdf, n, 2)
      images.push(await canvasToBlob(canvas, `image/${format}`, 0.92))
      canvas.width = canvas.height = 0
      onProgress?.(n, pdf.numPages)
    }
    return images
  } finally {
    await close()
  }
}

export async function mergePdfs(files: Blob[], onProgress?: Progress) {
  const merged = await PDFDocument.create()
  for (const [i, file] of files.entries()) {
    const source = await loadPdf(file)
    const pages = await merged.copyPages(source, source.getPageIndices())
    pages.forEach((p) => merged.addPage(p))
    onProgress?.(i + 1, files.length)
  }
  return toPdfBlob(await merged.save())
}

export async function getPdfPageCount(file: Blob) {
  return (await loadPdf(file)).getPageCount()
}

/** Copies the given 1-based pages into a new PDF. */
export async function extractPages(file: Blob, pageNumbers: number[]) {
  const source = await loadPdf(file)
  const out = await PDFDocument.create()
  const pages = await out.copyPages(
    source,
    pageNumbers.map((n) => n - 1),
  )
  pages.forEach((p) => out.addPage(p))
  return toPdfBlob(await out.save())
}

/** Splits a PDF into one file per page. */
export async function splitEveryPage(file: Blob, onProgress?: Progress) {
  const source = await loadPdf(file)
  const total = source.getPageCount()
  const parts: Blob[] = []
  for (let i = 0; i < total; i++) {
    const out = await PDFDocument.create()
    const [page] = await out.copyPages(source, [i])
    out.addPage(page)
    parts.push(toPdfBlob(await out.save()))
    onProgress?.(i + 1, total)
  }
  return parts
}

export type CompressLevel = 'high' | 'medium' | 'low'

// Render scale and JPEG quality per level: smaller files lose more detail.
const COMPRESS_SETTINGS: Record<CompressLevel, { scale: number; quality: number }> = {
  high: { scale: 2, quality: 0.8 },
  medium: { scale: 1.5, quality: 0.65 },
  low: { scale: 1.1, quality: 0.5 },
}

/**
 * Rebuilds the PDF from JPEG snapshots of each page. Works well for scans;
 * text in the result is no longer selectable.
 */
export async function compressPdf(file: Blob, level: CompressLevel, onProgress?: Progress) {
  const { scale, quality } = COMPRESS_SETTINGS[level]
  const { pdf: source, close } = await openPdf(await file.arrayBuffer())
  try {
    const out = await PDFDocument.create()
    for (let n = 1; n <= source.numPages; n++) {
      const page = await source.getPage(n)
      // Keep the original page size in points.
      const { width, height } = page.getViewport({ scale: 1 })
      const canvas = await renderPage(source, n, scale)
      const jpg = await canvasToBlob(canvas, 'image/jpeg', quality)
      canvas.width = canvas.height = 0
      const embedded = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
      out.addPage([width, height]).drawImage(embedded, { x: 0, y: 0, width, height })
      onProgress?.(n, source.numPages)
    }
    return toPdfBlob(await out.save())
  } finally {
    await close()
  }
}
