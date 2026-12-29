import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownIcon, ArrowUpIcon, EditIcon, RotateIcon, TrashIcon } from '../../components/icons'
import { FilePicker, PDF_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { annotationsMarkup, viewTransform, type Annot } from '../../lib/annotations'
import { getPdfPageCount } from '../../lib/convert'
import { saveEditedPdf } from '../../lib/editPdf'
import { errorMessageKey } from '../../lib/errors'
import { baseName } from '../../lib/files'
import { openPdf, renderPage } from '../../lib/pdfjs'
import { PageEditor } from './edit/PageEditor'

type EditPage = { key: number; index: number; rotation: number; annots: Annot[] }
type Opened = { file: File; pdf: PDFDocumentProxy; close: () => Promise<void> }

// Thumbnails are drawn this many CSS pixels wide.
const THUMB_WIDTH = 220

function PageThumb({ pdf, page }: { pdf: PDFDocumentProxy; page: EditPage }) {
  const [thumb, setThumb] = useState<{ url: string; width: number; height: number; rotate: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined
    void (async () => {
      const p = await pdf.getPage(page.index + 1)
      const [x1, y1, x2, y2] = p.view
      const view = viewTransform(p.rotate + page.rotation, x2 - x1, y2 - y1)
      const canvas = await renderPage(pdf, page.index + 1, (THUMB_WIDTH * devicePixelRatio) / view.width, page.rotation)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
      canvas.width = canvas.height = 0
      if (cancelled || !blob) return
      url = URL.createObjectURL(blob)
      setThumb({ url, width: x2 - x1, height: y2 - y1, rotate: p.rotate })
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [pdf, page.index, page.rotation])

  if (!thumb) return <div className="aspect-[3/4] w-full rounded-lg bg-slate-100 dark:bg-slate-800" />
  const view = viewTransform(thumb.rotate + page.rotation, thumb.width, thumb.height)
  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200 dark:ring-slate-700">
      <img src={thumb.url} alt="" className="block w-full" />
      <svg viewBox={`0 0 ${view.width} ${view.height}`} className="pointer-events-none absolute inset-0 size-full">
        <g transform={view.matrix} dangerouslySetInnerHTML={{ __html: annotationsMarkup(page.annots) }} />
      </svg>
    </div>
  )
}

const iconButton =
  'flex h-8 min-w-0 flex-1 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:text-slate-400 dark:hover:bg-slate-800'

export function EditPdfPage() {
  const { t } = useTranslation()
  const [opened, setOpened] = useState<Opened | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const [pages, setPages] = useState<EditPage[]>([])
  const [editing, setEditing] = useState<number | null>(null)
  const { state, run, reset } = useToolRun()

  // Free pdf.js's memory when another file is chosen or the screen closes.
  useEffect(() => {
    return () => void opened?.close()
  }, [opened])

  const open = async (file: File) => {
    setOpenError(null)
    try {
      // pdf-lib reads it first: it is what saves the result, and it spots password-protected files.
      const count = await getPdfPageCount(file)
      const { pdf, close } = await openPdf(await file.arrayBuffer())
      setOpened({ file, pdf, close })
      setPages(Array.from({ length: count }, (_, i) => ({ key: i, index: i, rotation: 0, annots: [] })))
    } catch (e) {
      console.error(e)
      setOpenError(t(errorMessageKey(e)))
    }
  }

  const change = (key: number, update: (p: EditPage) => EditPage) => setPages(pages.map((p) => (p.key === key ? update(p) : p)))
  const move = (index: number, delta: number) => {
    const next = [...pages]
    const [page] = next.splice(index, 1)
    next.splice(index + delta, 0, page)
    setPages(next)
  }

  const save = () =>
    run(async (onProgress) => {
      const blob = await saveEditedPdf(opened!.file, pages, onProgress)
      return [{ name: `${baseName(opened!.file.name)}-edited.pdf`, blob }]
    })

  const startOver = () => {
    reset()
    setOpened(null)
    setPages([])
  }

  const editingPage = pages.find((p) => p.key === editing)

  return (
    <ToolScreen title={t('tools.editPdf.title')} description={t('tools.editPdf.description')}>
      {!opened ? (
        <>
          <FilePicker label={t('tools.choosePdf')} accept={PDF_ACCEPT} onFiles={([file]) => void open(file)} />
          {openError && (
            <Card>
              <p className="text-sm font-medium text-red-600 dark:text-red-400">{openError}</p>
            </Card>
          )}
        </>
      ) : state.status === 'idle' ? (
        <>
          <Card>
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
                {opened.file.name}
              </p>
              <button type="button" onClick={startOver} className="shrink-0 text-sm font-medium text-brand-700 dark:text-brand-500">
                {t('tools.otherFile')}
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('tools.editHint')}</p>
          </Card>

          {pages.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('tools.noPagesLeft')}</p>
            </Card>
          ) : (
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {pages.map((page, i) => (
                <li key={page.key} className="flex flex-col gap-2 rounded-2xl border border-slate-900/8 bg-white p-2 dark:border-white/8 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setEditing(page.key)}
                    aria-label={t('tools.editPage', { n: i + 1 })}
                    className="block"
                  >
                    <PageThumb pdf={opened.pdf} page={page} />
                  </button>
                  <div className="flex items-center justify-between">
                    <span className="ps-1 text-xs font-medium text-slate-500 dark:text-slate-400">{i + 1}</span>
                    <div className="flex min-w-0 max-w-40 flex-1">
                      <button
                        type="button"
                        className={iconButton}
                        onClick={() => setEditing(page.key)}
                        aria-label={t('tools.editPage', { n: i + 1 })}
                      >
                        <EditIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        onClick={() => change(page.key, (p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))}
                        aria-label={t('scan.rotate')}
                      >
                        <RotateIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                        aria-label={t('tools.moveUp')}
                      >
                        <ArrowUpIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        disabled={i === pages.length - 1}
                        onClick={() => move(i, 1)}
                        aria-label={t('tools.moveDown')}
                      >
                        <ArrowDownIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        onClick={() => setPages(pages.filter((p) => p.key !== page.key))}
                        aria-label={t('tools.deletePage')}
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <PrimaryButton disabled={pages.length === 0} onClick={() => void save()}>
            {t('tools.savePdf')}
          </PrimaryButton>

          {editingPage && (
            <PageEditor
              pdf={opened.pdf}
              pageNumber={editingPage.index + 1}
              rotation={editingPage.rotation}
              annots={editingPage.annots}
              onDone={(annots) => {
                change(editingPage.key, (p) => ({ ...p, annots }))
                setEditing(null)
              }}
            />
          )}
        </>
      ) : (
        <RunPanel state={state} resetLabel={t('tools.backToEditing')} onReset={reset} />
      )}
    </ToolScreen>
  )
}
