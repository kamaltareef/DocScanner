import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { FilePicker, POWERPOINT_ACCEPT } from '../../components/tool/FilePicker'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { RunPanel } from '../../components/tool/RunPanel'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { baseName, timestamp } from '../../lib/files'

export function PowerPointToPdfPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const { state, runEach, reset } = useToolRun()

  const convert = () =>
    runEach(
      items.map((i) => i.file),
      async (file, onProgress) => {
        // Loaded on demand: the slide renderer is only needed on this screen.
        const { pptxToPdf } = await import('../../lib/pptxToPdf')
        return [{ name: `${baseName(file.name)}.pdf`, blob: await pptxToPdf(file, onProgress) }]
      },
    )

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.powerPointToPdf.title')} description={t('tools.powerPointToPdf.description')}>
      {state.status === 'idle' ? (
        <>
          <FilePicker
            label={items.length ? t('tools.addMorePowerPoint') : t('tools.choosePowerPoint')}
            accept={POWERPOINT_ACCEPT}
            multiple
            onFiles={(files) => setItems([...items, ...toPicked(files)])}
          />
          {items.length > 0 && (
            <>
              <Card>
                <FileList items={items} onChange={setItems} />
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('tools.powerPointNote')}</p>
              </Card>
              <PrimaryButton onClick={() => void convert()}>{t('tools.convert')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} zipName={`powerpoint-to-pdf-${timestamp()}.zip`} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
