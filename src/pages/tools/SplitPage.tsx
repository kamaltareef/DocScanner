import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { FilePicker, PDF_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Segmented } from '../../components/tool/Segmented'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { extractPages, getPdfPageCount, splitEveryPage } from '../../lib/convert'
import { errorMessageKey } from '../../lib/errors'
import { baseName, timestamp } from '../../lib/files'
import { parsePageRanges } from '../../lib/pageRanges'

type Mode = 'extract' | 'every'
type PageInfo = { count?: number; error?: string }

export function SplitPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  // Page count (or load error) of each picked file, by its id.
  const [info, setInfo] = useState<Record<number, PageInfo>>({})
  const [mode, setMode] = useState<Mode>('extract')
  const [ranges, setRanges] = useState('')
  const { state, runEach, reset } = useToolRun()

  const requested = useRef(new Set<number>())
  useEffect(() => {
    for (const { id, file } of items) {
      if (requested.current.has(id)) continue
      requested.current.add(id)
      getPdfPageCount(file)
        .then((count) => setInfo((prev) => ({ ...prev, [id]: { count } })))
        .catch((e) => setInfo((prev) => ({ ...prev, [id]: { error: t(errorMessageKey(e)) } })))
    }
  }, [items, t])

  const loaded = items.every((i) => info[i.id])
  const usable = items.filter((i) => info[i.id]?.count)
  const errors = items.filter((i) => info[i.id]?.error)
  // With several files the same pages are taken from each, so they must exist in the shortest one.
  const fewestPages = usable.length ? Math.min(...usable.map((i) => info[i.id].count!)) : 0
  const pages = fewestPages ? parsePageRanges(ranges, fewestPages) : null
  const rangesInvalid = ranges.trim() !== '' && !pages

  const split = () =>
    runEach(
      usable.map((i) => i.file),
      async (file, onProgress) => {
        const name = baseName(file.name)
        if (mode === 'extract') {
          const blob = await extractPages(file, pages!)
          return [{ name: `${name}-pages.pdf`, blob }]
        }
        const parts = await splitEveryPage(file, onProgress)
        const pad = String(parts.length).length
        return parts.map((blob, i) => ({ name: `${name}-${String(i + 1).padStart(pad, '0')}.pdf`, blob }))
      },
    )

  const startOver = () => {
    reset()
    setItems([])
    setInfo({})
    setRanges('')
  }

  const zipName = items.length === 1 ? `${baseName(items[0].file.name)}-split.zip` : `split-${timestamp()}.zip`

  return (
    <ToolScreen title={t('tools.split.title')} description={t('tools.split.description')}>
      {state.status === 'idle' ? (
        <>
          <FilePicker
            label={items.length ? t('tools.addMorePdfs') : t('tools.choosePdfs')}
            accept={PDF_ACCEPT}
            multiple
            onFiles={(files) => setItems([...items, ...toPicked(files)])}
          />
          {items.length > 0 && (
            <Card>
              <FileList items={items} onChange={setItems} />
              {items.length === 1 && info[items[0].id]?.count !== undefined && (
                <p className="mt-2 text-sm text-slate-500">{t('tools.pageCount', { count: info[items[0].id].count })}</p>
              )}
              {errors.map((i) => (
                <p key={i.id} className="mt-2 text-sm text-red-600 dark:text-red-400" dir="auto">
                  {items.length > 1 ? `${i.file.name}: ${info[i.id].error}` : info[i.id].error}
                </p>
              ))}
            </Card>
          )}
          {loaded && usable.length > 0 && (
            <>
              <Card>
                <Segmented
                  label={t('tools.splitMode')}
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'extract', label: t('tools.splitExtract') },
                    { value: 'every', label: t('tools.splitEvery') },
                  ]}
                />
                {mode === 'extract' && (
                  <label className="mt-4 block">
                    <span className="mb-2 block text-sm font-medium text-slate-500 dark:text-slate-400">{t('tools.pagesToKeep')}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={ranges}
                      onChange={(e) => setRanges(e.target.value)}
                      placeholder={fewestPages > 2 ? `1-2, ${fewestPages}` : '1'}
                      className={`w-full rounded-xl border bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-brand-500 ${
                        rangesInvalid ? 'border-red-500' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                    <span className={`mt-1 block text-xs ${rangesInvalid ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>
                      {rangesInvalid ? t('tools.rangesInvalid', { count: fewestPages }) : t('tools.rangesHint')}
                    </span>
                    {usable.length > 1 && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{t('tools.rangesEachFile')}</span>}
                  </label>
                )}
              </Card>
              <PrimaryButton disabled={mode === 'extract' && !pages} onClick={() => void split()}>
                {t('tools.splitButton')}
              </PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} zipName={zipName} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
