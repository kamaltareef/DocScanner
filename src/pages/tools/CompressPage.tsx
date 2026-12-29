import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { FilePicker, PDF_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Segmented } from '../../components/tool/Segmented'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { compressPdf, type CompressLevel } from '../../lib/convert'
import { baseName, formatBytes, timestamp } from '../../lib/files'

const compressedName = (file: File) => `${baseName(file.name)}-compressed.pdf`

export function CompressPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [level, setLevel] = useState<CompressLevel>('medium')
  const { state, runEach, reset } = useToolRun()

  const compress = () =>
    runEach(
      items.map((i) => i.file),
      async (file, onProgress) => [{ name: compressedName(file), blob: await compressPdf(file, level, onProgress) }],
    )

  const startOver = () => {
    reset()
    setItems([])
  }

  // Compare the total size of the files that were compressed, before and after.
  let note: string | undefined
  if (state.status === 'done') {
    const failed = new Set(state.failed)
    const before = items.reduce((sum, i) => sum + (failed.has(i.file.name) ? 0 : i.file.size), 0)
    const after = state.outputs.reduce((sum, o) => sum + o.blob.size, 0)
    note =
      after < before
        ? t('tools.compressResult', {
            before: formatBytes(before),
            after: formatBytes(after),
            percent: Math.round((1 - after / before) * 100),
          })
        : t('tools.compressNoGain')
  }

  return (
    <ToolScreen title={t('tools.compress.title')} description={t('tools.compress.description')}>
      {state.status === 'idle' ? (
        <>
          <FilePicker
            label={items.length ? t('tools.addMorePdfs') : t('tools.choosePdfs')}
            accept={PDF_ACCEPT}
            multiple
            onFiles={(files) => setItems([...items, ...toPicked(files)])}
          />
          {items.length > 0 && (
            <>
              <Card>
                <FileList items={items} onChange={setItems} />
              </Card>
              <Card>
                <Segmented
                  label={t('tools.quality')}
                  value={level}
                  onChange={setLevel}
                  options={[
                    { value: 'high', label: t('tools.qualityHigh') },
                    { value: 'medium', label: t('tools.qualityMedium') },
                    { value: 'low', label: t('tools.qualityLow') },
                  ]}
                />
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('tools.compressWarning')}</p>
              </Card>
              <PrimaryButton onClick={() => void compress()}>{t('tools.compressButton')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} note={note} zipName={`compressed-${timestamp()}.zip`} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
