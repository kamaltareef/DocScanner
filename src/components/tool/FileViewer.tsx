import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import { downloadFile, formatBytes, type OutputFile } from '../../lib/files'
import { BackIcon, ChevronIcon, CloseIcon, DocumentsIcon, DownloadIcon } from '../icons'

type PdfLib = typeof import('../../lib/pdfjs')
type OpenPdf = { pdf: PDFDocumentProxy; lib: PdfLib; sizes: { w: number; h: number }[] }

// Pages are drawn at most this many times their PDF size (about 216 DPI).
const MAX_SCALE = 3

/** One PDF page, drawn only when it scrolls near the screen so long PDFs stay light. */
function PdfPage({ doc, number }: { doc: OpenPdf; number: number }) {
  const box = useRef<HTMLDivElement>(null)
  const { w, h } = doc.sizes[number - 1]

  useEffect(() => {
    const el = box.current
    if (!el) return
    let cancelled = false
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        const scale = Math.min(MAX_SCALE, (el.clientWidth * window.devicePixelRatio) / w)
        doc.lib
          .renderPage(doc.pdf, number, scale)
          .then((canvas) => {
            if (cancelled) return
            canvas.className = 'block h-full w-full'
            el.replaceChildren(canvas)
          })
          .catch(() => undefined)
      },
      { rootMargin: '800px 0px' },
    )
    observer.observe(el)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [doc, number, w])

  return <div ref={box} className="w-full bg-white shadow-lg" style={{ aspectRatio: `${w} / ${h}` }} />
}

function PdfView({ blob }: { blob: Blob }) {
  const { t } = useTranslation()
  const [doc, setDoc] = useState<OpenPdf | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let closed = false
    let close: (() => Promise<void>) | undefined
    void (async () => {
      // Loaded on demand so pdf.js stays out of screens that never preview a PDF.
      const lib = await import('../../lib/pdfjs')
      const opened = await lib.openPdf(await blob.arrayBuffer())
      close = opened.close
      if (closed) return void close()
      const sizes = []
      for (let n = 1; n <= opened.pdf.numPages; n++) {
        const { width, height } = (await opened.pdf.getPage(n)).getViewport({ scale: 1 })
        sizes.push({ w: width, h: height })
      }
      if (!closed) setDoc({ pdf: opened.pdf, lib, sizes })
    })().catch(() => !closed && setFailed(true))
    return () => {
      closed = true
      setDoc(null)
      void close?.()
    }
  }, [blob])

  if (failed) return <p className="p-6 text-center text-sm text-white/70">{t('tools.previewFailed')}</p>
  if (!doc) return <p className="p-6 text-center text-sm text-white/70">{t('tools.previewLoading')}</p>
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3">
      {doc.sizes.map((_, i) => (
        <PdfPage key={i} doc={doc} number={i + 1} />
      ))}
    </div>
  )
}

function ImageView({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob)
  return url ? (
    <div className="flex min-h-full items-center justify-center p-3">
      <img src={url} alt="" className="max-w-full bg-white shadow-lg" />
    </div>
  ) : null
}

/** Full-screen preview of the converted files, one at a time, before they are saved. */
export function FileViewer({ files, start, onClose }: { files: OutputFile[]; start: number; onClose: () => void }) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(start)
  const file = files[index]
  const many = files.length > 1
  const go = (delta: number) => setIndex((i) => Math.min(files.length - 1, Math.max(0, i + delta)))
  const isPdf = file.blob.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')

  // Keep the page behind from scrolling, and let Escape / arrow keys work on a computer.
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      const rtl = document.dir === 'rtl'
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(files.length - 1, Math.max(0, i + (rtl ? -1 : 1))))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.min(files.length - 1, Math.max(0, i + (rtl ? 1 : -1))))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [files.length, onClose])

  const navButton =
    'flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent'

  // Rendered at the top of the page so no surrounding layout can clip or shift it.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('tools.preview')}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 px-2">
        <button type="button" onClick={onClose} aria-label={t('scan.close')} title={t('scan.close')} className={navButton}>
          <CloseIcon className="size-6" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" dir="auto">
            {file.name}
          </p>
          <p className="text-xs text-white/60">
            {many && `${t('tools.previewPosition', { index: index + 1, count: files.length })} · `}
            {formatBytes(file.blob.size)}
          </p>
        </div>
      </div>

      <div key={index} className="min-h-0 flex-1 overflow-auto bg-slate-900">
        {file.blob.type.startsWith('image/') ? (
          <ImageView blob={file.blob} />
        ) : isPdf ? (
          <PdfView blob={file.blob} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white/70">
            <DocumentsIcon className="size-12" />
            {t('tools.previewUnavailable')}
          </div>
        )}
      </div>

      <div className="flex h-16 shrink-0 items-center gap-2 px-2">
        {many && (
          <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label={t('tools.previous')} className={navButton}>
            <BackIcon className="size-6 rtl:rotate-180" />
          </button>
        )}
        <button
          type="button"
          onClick={() => downloadFile(file)}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 font-semibold text-white hover:bg-brand-800"
        >
          <DownloadIcon className="size-5" />
          {t('tools.downloadThis')}
        </button>
        {many && (
          <button
            type="button"
            onClick={() => go(1)}
            disabled={index === files.length - 1}
            aria-label={t('tools.next')}
            className={navButton}
          >
            <ChevronIcon className="size-6 rtl:rotate-180" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
