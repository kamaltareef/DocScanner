import { useEffect, useState } from 'react'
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
import { baseName } from '../../lib/files'
import { parsePageRanges } from '../../lib/pageRanges'

type Mode = 'extract' | 'every'

export function SplitPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [pageCount, setPageCount] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('extract')
  const [ranges, setRanges] = useState('')
  const { state, run, reset } = useToolRun()
  const file = items[0]?.file

  useEffect(() => {
    if (!file) return
    let cancelled = false
    getPdfPageCount(file)
      .then((n) => !cancelled && setPageCount(n))
      .catch((e) => !cancelled && setLoadError(t(errorMessageKey(e))))
    return () => {
      cancelled = true
    }
  }, [file, t])

  const pages = pageCount ? parsePageRanges(ranges, pageCount) : null
  const rangesInvalid = ranges.trim() !== '' && !pages

  const split = () =>
    run(async (onProgress) => {
      const name = baseName(file.name)
      if (mode === 'extract') {
        const blob = await extractPages(file, pages!)
        return [{ name: `${name}-pages.pdf`, blob }]
      }
      const parts = await splitEveryPage(file, onProgress)
      const pad = String(parts.length).length
      return parts.map((blob, i) => ({ name: `${name}-${String(i + 1).padStart(pad, '0')}.pdf`, blob }))
    })

  const changeFile = (next: PickedFile[]) => {
    setItems(next)
    setPageCount(null)
    setLoadError(null)
    setRanges('')
  }

  const startOver = () => {
    reset()
    changeFile([])
  }

  return (
    <ToolScreen title={t('tools.split.title')} description={t('tools.split.description')}>
      {state.status === 'idle' ? (
        <>
          {!file ? (
            <FilePicker label={t('tools.choosePdf')} accept={PDF_ACCEPT} onFiles={(files) => changeFile(toPicked(files.slice(0, 1)))} />
          ) : (
            <>
              <Card>
                <FileList items={items} onChange={changeFile} />
                {pageCount !== null && <p className="mt-2 text-sm text-slate-500">{t('tools.pageCount', { count: pageCount })}</p>}
                {loadError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{loadError}</p>}
              </Card>
              {pageCount !== null && (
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
                        <span className="mb-2 block text-sm font-semibold text-slate-500 dark:text-slate-400">{t('tools.pagesToKeep')}</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={ranges}
                          onChange={(e) => setRanges(e.target.value)}
                          placeholder={pageCount > 2 ? `1-2, ${pageCount}` : '1'}
                          className={`w-full rounded-xl border bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-brand-500 ${
                            rangesInvalid ? 'border-red-500' : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                        <span className={`mt-1 block text-xs ${rangesInvalid ? 'text-red-600 dark:text-red-400' : 'text-slate-400'}`}>
                          {rangesInvalid ? t('tools.rangesInvalid', { count: pageCount }) : t('tools.rangesHint')}
                        </span>
                      </label>
                    )}
                  </Card>
                  <PrimaryButton disabled={mode === 'extract' && !pages} onClick={() => void split()}>
                    {t('tools.splitButton')}
                  </PrimaryButton>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} zipName={file ? `${baseName(file.name)}-split.zip` : undefined} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
