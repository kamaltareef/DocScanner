import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import {
  baseName,
  canShareFiles,
  downloadFile,
  formatBytes,
  safeFileName,
  shareFiles,
  zipFiles,
  type OutputFile,
} from '../../lib/files'
import { CheckIcon, DownloadIcon, EyeIcon, ShareIcon } from '../icons'
import { Card } from './ToolScreen'
import type { RunState } from './useToolRun'

// Only loaded when someone opens a preview.
const FileViewer = lazy(() => import('./FileViewer').then((m) => ({ default: m.FileViewer })))

function ImagePreview({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob)
  return url ? <img src={url} alt="" className="aspect-[3/4] w-full rounded-lg bg-slate-100 object-contain dark:bg-slate-800" /> : null
}

/**
 * Shows progress while a tool runs, then the output files with share and
 * download buttons. Several files download as one zip.
 */
export function RunPanel({
  state,
  zipName,
  note,
  resetLabel,
  onReset,
}: {
  state: RunState
  zipName?: string
  note?: string
  /** Text of the button that leaves the result; "Start over" by default. */
  resetLabel?: string
  onReset: () => void
}) {
  const { t } = useTranslation()

  if (state.status === 'idle') return null

  if (state.status === 'running') {
    const pct = state.total ? Math.round((state.done / state.total) * 100) : 0
    return (
      <Card>
        {state.file && state.file.count > 1 && (
          <p className="mb-1 text-sm font-medium">{t('tools.fileProgress', { index: state.file.index, count: state.file.count })}</p>
        )}
        <p className="mb-2 text-sm font-medium">
          {state.total ? t('tools.progress', { done: state.done, total: state.total }) : t('tools.working')}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full origin-left bg-brand-700 transition-transform duration-300 ease-out rtl:origin-right dark:bg-brand-500"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
      </Card>
    )
  }

  if (state.status === 'error') {
    return (
      <Card>
        <p className="text-sm font-medium text-red-600 dark:text-red-400">{state.message}</p>
        <button type="button" onClick={onReset} className="mt-3 text-sm font-medium text-brand-700 dark:text-brand-500">
          {t('tools.tryAgain')}
        </button>
      </Card>
    )
  }

  return (
    <ResultView
      outputs={state.outputs}
      failed={state.failed}
      zipName={zipName}
      note={note}
      resetLabel={resetLabel}
      onReset={onReset}
    />
  )
}

function ResultView({
  outputs: original,
  failed,
  zipName,
  note,
  resetLabel,
  onReset,
}: {
  outputs: OutputFile[]
  failed?: string[]
  zipName?: string
  note?: string
  resetLabel?: string
  onReset: () => void
}) {
  const { t } = useTranslation()
  const single = original.length === 1
  const originalBase = baseName(original[0].name)
  const extension = original[0].name.slice(originalBase.length)
  const [name, setName] = useState(originalBase)
  const [viewing, setViewing] = useState<number | null>(null)

  // A single file can be renamed before it is shared or downloaded.
  const outputs = single ? [{ ...original[0], name: safeFileName(name, originalBase) + extension }] : original
  const images = outputs.filter((o) => o.blob.type.startsWith('image/'))

  const download = async () => {
    if (single) downloadFile(outputs[0])
    else downloadFile(await zipFiles(outputs, zipName ?? 'files.zip'))
  }

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2 text-brand-700 dark:text-brand-500">
        <CheckIcon className="size-5" />
        <p className="font-medium">{t('tools.done', { count: outputs.length })}</p>
      </div>
      {note && <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">{note}</p>}
      {failed && failed.length > 0 && (
        <div className="mb-3 text-sm text-red-600 dark:text-red-400">
          <p className="font-medium">{t('tools.someFailed', { count: failed.length })}</p>
          <ul className="mt-1 list-inside list-disc">
            {failed.map((name, i) => (
              <li key={i} className="truncate" dir="auto">
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}

      {single && (
        <label className="mb-4 block">
          <span className="mb-2 flex justify-between text-sm font-medium text-slate-500 dark:text-slate-400">
            {t('tools.fileName')}
            <span className="font-normal text-slate-500 dark:text-slate-400">{formatBytes(outputs[0].blob.size)}</span>
          </span>
          <span className="flex items-center rounded-xl border border-slate-300 focus-within:ring-2 focus-within:ring-brand-500 dark:border-slate-700">
            <input
              type="text"
              dir="auto"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.target.select()}
              enterKeyHint="done"
              className="min-w-0 flex-1 bg-transparent px-3 py-2.5 outline-none"
            />
            <span className="pe-3 text-slate-500 dark:text-slate-400" dir="ltr">
              {extension}
            </span>
          </span>
        </label>
      )}

      {images.length > 0 ? (
        <div className={`mb-4 grid gap-2 ${single ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {images.slice(0, 9).map((o, i) => (
            <button key={i} type="button" onClick={() => setViewing(outputs.indexOf(o))} aria-label={`${t('tools.preview')}: ${o.name}`}>
              <ImagePreview blob={o.blob} />
            </button>
          ))}
        </div>
      ) : single ? null : (
        <ul className="mb-4 flex flex-col gap-1">
          {outputs.slice(0, 8).map((o, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => setViewing(i)}
                className="flex w-full justify-between gap-2 rounded-lg py-1 text-start text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="truncate text-brand-700 underline-offset-2 hover:underline dark:text-brand-500" dir="auto">
                  {o.name}
                </span>
                <span className="shrink-0 text-slate-500 dark:text-slate-400">{formatBytes(o.blob.size)}</span>
              </button>
            </li>
          ))}
          {outputs.length > 8 && <li className="text-sm text-slate-500 dark:text-slate-400">…</li>}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setViewing(0)}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <EyeIcon className="size-5" />
          {single ? t('tools.preview') : t('tools.previewAll')}
        </button>
        {canShareFiles(outputs) && (
          <button
            type="button"
            onClick={() => void shareFiles(outputs)}
            className="flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 font-medium text-white hover:bg-brand-800"
          >
            <ShareIcon className="size-5" />
            {t('tools.share')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void download()}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <DownloadIcon className="size-5" />
          {single ? t('tools.download') : t('tools.downloadZip')}
        </button>
        <button type="button" onClick={onReset} className="py-2 text-sm font-medium text-slate-500 dark:text-slate-400">
          {resetLabel ?? t('tools.startOver')}
        </button>
      </div>
      {viewing !== null && (
        <Suspense fallback={null}>
          <FileViewer files={outputs} start={viewing} onClose={() => setViewing(null)} />
        </Suspense>
      )}
    </Card>
  )
}
