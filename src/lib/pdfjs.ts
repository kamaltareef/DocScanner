import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

/** Opens a PDF for rendering. Call `close()` when done to free the worker's memory. */
export async function openPdf(data: ArrayBuffer): Promise<{ pdf: PDFDocumentProxy; close: () => Promise<void> }> {
  const task = getDocument({
    // pdf.js transfers the buffer to its worker, so give it a copy.
    data: new Uint8Array(data.slice(0)),
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
  })
  return { pdf: await task.promise, close: () => task.destroy() }
}

/**
 * Renders one page (1-based) to a canvas at the given scale, turned clockwise
 * by `extraRotation` degrees on top of the page's own rotation.
 */
export async function renderPage(pdf: PDFDocumentProxy, pageNumber: number, scale: number, extraRotation = 0) {
  const page = await pdf.getPage(pageNumber)
  const viewport = page.getViewport({ scale, rotation: (page.rotate + extraRotation) % 360 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const canvasContext = canvas.getContext('2d')!
  // White background so transparent pages don't turn black as JPEG.
  canvasContext.fillStyle = '#ffffff'
  canvasContext.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext, viewport }).promise
  page.cleanup()
  return canvas
}
