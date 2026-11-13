import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownIcon, ArrowUpIcon, CameraIcon, ImagesIcon, ScanIcon, TrashIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { RunPanel } from '../components/tool/RunPanel'
import { Segmented } from '../components/tool/Segmented'
import { Card, PrimaryButton } from '../components/tool/ToolScreen'
import { useToolRun } from '../components/tool/useToolRun'
import type { PageSize } from '../lib/convert'
import { timestamp } from '../lib/files'
import { detectDocument } from '../lib/scan/detect'
import type { ScanFilter } from '../lib/scan/filters'
import { defaultQuad, rotateQuadClockwise, type Quad, type Rotation } from '../lib/scan/geometry'
import { encodePage, loadSource, nextFrame, renderPage } from '../lib/scan/process'
import { CameraView } from './scan/CameraView'
import { CropView } from './scan/CropView'
import { FilterView } from './scan/FilterView'
import { FullScreen, Spinner } from './scan/FullScreen'
import { lastFilter, rememberFilter, scanStore, useScannedPages, type ScannedPage } from './scan/scanStore'

type Editing = {
  photo: Blob
  rotation: Rotation
  canvas: HTMLCanvasElement
  quad: Quad
  filter: ScanFilter
  /** Set when re-editing a saved page instead of adding a new one. */
  pageId?: number
  /** Where to go after saving: keep scanning, or back to the page list. */
  returnTo: 'camera' | 'review'
}

type Mode = 'review' | 'camera' | 'crop' | 'filter'

// The live picture and the photo show the same view when their shapes match this closely.
const SAME_VIEW = 0.02

/**
 * Loads a photo and finds the page in it. `fallback` is a page outline seen
 * in the live camera picture (with that picture's width/height), used when the
 * photo itself shows no clear page, provided the photo has the same framing.
 */
async function startEditing(
  photo: Blob,
  returnTo: Editing['returnTo'],
  fallback?: { quad: Quad; aspect: number },
): Promise<Editing> {
  const canvas = await loadSource(photo)
  await nextFrame()
  const sameView = fallback && Math.abs(canvas.width / canvas.height / fallback.aspect - 1) < SAME_VIEW
  const quad = detectDocument(canvas, canvas.width, canvas.height) ?? (sameView ? fallback.quad : defaultQuad())
  return { photo, rotation: 0, canvas, quad, filter: lastFilter(), returnTo }
}

export function ScanPage() {
  const { t } = useTranslation()
  const pages = useScannedPages()
  const [mode, setMode] = useState<Mode>('review')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [format, setFormat] = useState<'pdf' | 'jpg'>('pdf')
  const [pageSize, setPageSize] = useState<PageSize>('a4')
  const importInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(0)
  // Automatic captures are processed one after another, so pages keep their order.
  const autoQueue = useRef(Promise.resolve())
  const { state, run, reset } = useToolRun()

  const openPhoto = async (photo: Blob, returnTo: Editing['returnTo']) => {
    setBusy(t('scan.findingPage'))
    try {
      setEditing(await startEditing(photo, returnTo))
      setMode('crop')
    } finally {
      setBusy(null)
    }
  }

  /** Several photos at once: find each page automatically and add it with the last filter. */
  const importMany = async (files: File[]) => {
    setMode('review')
    for (const [i, file] of files.entries()) {
      setBusy(t('scan.importing', { done: i + 1, total: files.length }))
      try {
        const e = await startEditing(file, 'review')
        const page = renderPage(e.canvas, e.quad, e.filter)
        scanStore.add({ source: file, rotation: 0, quad: e.quad, filter: e.filter, ...(await encodePage(page)) })
      } catch (err) {
        console.error(err)
      }
    }
    setBusy(null)
  }

  /** A page the camera took by itself: crop it and add it with the last filter, without leaving the camera. */
  const addAutoCaptured = (photo: Blob, liveQuad: Quad | null, liveAspect: number) => {
    setPending((n) => n + 1)
    autoQueue.current = autoQueue.current.then(async () => {
      try {
        const e = await startEditing(photo, 'camera', liveQuad ? { quad: liveQuad, aspect: liveAspect } : undefined)
        const page = renderPage(e.canvas, e.quad, e.filter)
        scanStore.add({ source: photo, rotation: 0, quad: e.quad, filter: e.filter, ...(await encodePage(page)) })
      } catch (err) {
        console.error(err)
      } finally {
        setPending((n) => n - 1)
      }
    })
  }

  const onFiles = (files: File[], returnTo: Editing['returnTo']) =>
    files.length === 1 ? void openPhoto(files[0], returnTo) : void importMany(files)

  const editPage = async (page: ScannedPage) => {
    setBusy(t('scan.processing'))
    try {
      const canvas = await loadSource(page.source, page.rotation)
      setEditing({ photo: page.source, rotation: page.rotation, canvas, quad: page.quad, filter: page.filter, pageId: page.id, returnTo: 'review' })
      setMode('crop')
    } finally {
      setBusy(null)
    }
  }

  const rotate = async (quad: Quad) => {
    if (!editing) return
    const rotation = ((editing.rotation + 90) % 360) as Rotation
    setBusy(t('scan.processing'))
    const canvas = await loadSource(editing.photo, rotation)
    setEditing({ ...editing, rotation, canvas, quad: rotateQuadClockwise(quad) })
    setBusy(null)
  }

  const savePage = async (filter: ScanFilter) => {
    if (!editing) return
    setSaving(true)
    await nextFrame()
    try {
      const page = renderPage(editing.canvas, editing.quad, filter)
      const encoded = await encodePage(page)
      const data = { source: editing.photo, rotation: editing.rotation, quad: editing.quad, filter, ...encoded }
      if (editing.pageId !== undefined) scanStore.replace(editing.pageId, data)
      else scanStore.add(data)
      rememberFilter(filter)
      setMode(editing.returnTo)
      setEditing(null)
    } finally {
      setSaving(false)
    }
  }

  const cancelEditing = () => {
    setMode(editing?.returnTo ?? 'review')
    setEditing(null)
  }

  const exportPages = () =>
    run(async (onProgress) => {
      const name = `scan-${timestamp()}`
      if (format === 'jpg') {
        const pad = String(pages.length).length
        return pages.map((p, i) => ({ name: `${name}-${String(i + 1).padStart(pad, '0')}.jpg`, blob: p.result }))
      }
      const { scansToPdf } = await import('../lib/convert')
      const blob = await scansToPdf(
        pages.map((p) => ({ blob: p.result, width: p.width, height: p.height })),
        pageSize,
        onProgress,
      )
      return [{ name: `${name}.pdf`, blob }]
    })

  const newScan = () => {
    reset()
    scanStore.clear()
  }

  // Full-screen steps.
  if (mode === 'camera') {
    return (
      <>
        <CameraView
          pageCount={pages.length + pending}
          pending={pending}
          lastThumb={pages.at(-1)?.thumbUrl}
          onCapture={(photo) => void openPhoto(photo, 'camera')}
          onAutoCapture={addAutoCaptured}
          onFiles={(files) => onFiles(files, 'camera')}
          onDone={() => setMode('review')}
          onClose={() => setMode('review')}
        />
        {busy && (
          <FullScreen>
            <Spinner label={busy} />
          </FullScreen>
        )}
      </>
    )
  }
  if (mode === 'crop' && editing) {
    return (
      <>
        <CropView
          key={`${editing.rotation}-${editing.pageId ?? 'new'}`}
          source={editing.canvas}
          initialQuad={editing.quad}
          onRotate={(q) => void rotate(q)}
          onBack={cancelEditing}
          onNext={(quad) => {
            setEditing({ ...editing, quad })
            setMode('filter')
          }}
        />
        {busy && (
          <FullScreen>
            <Spinner label={busy} />
          </FullScreen>
        )}
      </>
    )
  }
  if (mode === 'filter' && editing) {
    return (
      <FilterView
        source={editing.canvas}
        quad={editing.quad}
        initialFilter={editing.filter}
        saving={saving}
        onBack={() => setMode('crop')}
        onSave={(f) => void savePage(f)}
      />
    )
  }

  // Page list.
  return (
    <>
      <PageHeader title={t('scan.title')} />

      {busy && (
        <Card>
          <p className="text-sm font-medium">{busy}</p>
        </Card>
      )}

      {state.status !== 'idle' ? (
        <RunPanel state={state} zipName={`scan-${timestamp()}.zip`} onReset={newScan} />
      ) : pages.length === 0 ? (
        <section className="flex flex-col items-center rounded-2xl bg-white px-6 py-10 text-center shadow-sm dark:bg-slate-900">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-800/30 dark:text-brand-500">
            <ScanIcon className="size-8" />
          </div>
          <h2 className="text-lg font-semibold">{t('scan.emptyTitle')}</h2>
          <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">{t('scan.emptyText')}</p>
          <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
            <button
              type="button"
              onClick={() => setMode('camera')}
              className="flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white shadow-sm hover:bg-brand-800"
            >
              <CameraIcon className="size-5" />
              {t('scan.openCamera')}
            </button>
            <button
              type="button"
              onClick={() => importInput.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ImagesIcon className="size-5" />
              {t('scan.import')}
            </button>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{t('scan.pageCount', { count: pages.length })}</p>
              <button
                type="button"
                onClick={() => window.confirm(t('scan.confirmNew')) && newScan()}
                className="text-sm font-semibold text-red-600 dark:text-red-400"
              >
                {t('scan.discard')}
              </button>
            </div>
            <ol className="grid grid-cols-3 gap-3">
              {pages.map((page, i) => (
                <li key={page.id} className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => void editPage(page)}
                    aria-label={t('scan.editPage', { n: i + 1 })}
                    className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <img src={page.thumbUrl} alt="" className="aspect-[3/4] w-full object-contain" />
                    <span className="absolute start-1 top-1 rounded bg-black/60 px-1.5 text-xs font-semibold text-white">{i + 1}</span>
                  </button>
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => scanStore.move(page.id, -1)}
                      aria-label={t('tools.moveUp')}
                      className="rounded p-1 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-slate-800"
                    >
                      <ArrowUpIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={i === pages.length - 1}
                      onClick={() => scanStore.move(page.id, 1)}
                      aria-label={t('tools.moveDown')}
                      className="rounded p-1 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-slate-800"
                    >
                      <ArrowDownIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scanStore.remove(page.id)}
                      aria-label={t('tools.remove')}
                      className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-xs text-slate-400">{t('scan.tapToEdit')}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('camera')}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <CameraIcon className="size-5" />
                {t('scan.addPage')}
              </button>
              <button
                type="button"
                onClick={() => importInput.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <ImagesIcon className="size-5" />
                {t('scan.import')}
              </button>
            </div>
          </Card>

          <Card>
            <Segmented
              label={t('scan.saveAs')}
              value={format}
              onChange={setFormat}
              options={[
                { value: 'pdf', label: 'PDF' },
                { value: 'jpg', label: t('scan.images') },
              ]}
            />
            {format === 'pdf' && (
              <div className="mt-4">
                <Segmented
                  label={t('tools.pageSize')}
                  value={pageSize}
                  onChange={setPageSize}
                  options={[
                    { value: 'a4', label: 'A4' },
                    { value: 'letter', label: 'Letter' },
                    { value: 'fit', label: t('scan.fitPage') },
                  ]}
                />
              </div>
            )}
          </Card>

          <PrimaryButton onClick={() => void exportPages()}>{t('scan.save')}</PrimaryButton>
        </div>
      )}

      <input
        ref={importInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files, 'review')
        }}
      />
    </>
  )
}
