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
import { baseName, formatBytes } from '../../lib/files'

export function CompressPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [level, setLevel] = useState<CompressLevel>('medium')
  const { state, run, reset } = useToolRun()
  const file = items[0]?.file

  const compress = () =>
    run(async (onProgress) => {
      const blob = await compressPdf(file, level, onProgress)
      return [{ name: `${baseName(file.name)}-compressed.pdf`, blob }]
    })

  const startOver = () => {
    reset()
    setItems([])
  }

  let note: string | undefined
  if (state.status === 'done' && file) {
    const after = state.outputs[0].blob.size
    note =
      after < file.size
        ? t('tools.compressResult', {
            before: formatBytes(file.size),
            after: formatBytes(after),
            percent: Math.round((1 - after / file.size) * 100),
          })
        : t('tools.compressNoGain')
  }

  return (
    <ToolScreen title={t('tools.compress.title')} description={t('tools.compress.description')}>
      {state.status === 'idle' ? (
        <>
          {!file ? (
            <FilePicker label={t('tools.choosePdf')} accept={PDF_ACCEPT} onFiles={(files) => setItems(toPicked(files.slice(0, 1)))} />
          ) : (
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
                <p className="mt-3 text-xs text-slate-400">{t('tools.compressWarning')}</p>
              </Card>
              <PrimaryButton onClick={() => void compress()}>{t('tools.compressButton')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} note={note} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
