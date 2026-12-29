import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { FilePicker, WORD_ACCEPT } from '../../components/tool/FilePicker'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { RunPanel } from '../../components/tool/RunPanel'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { baseName, timestamp } from '../../lib/files'

export function WordToPdfPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const { state, runEach, reset } = useToolRun()

  const convert = () =>
    runEach(
      items.map((i) => i.file),
      async (file, onProgress) => {
        // Loaded on demand: the Word renderer is only needed on this screen.
        const { wordToPdf } = await import('../../lib/wordToPdf')
        return [{ name: `${baseName(file.name)}.pdf`, blob: await wordToPdf(file, onProgress) }]
      },
    )

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.wordToPdf.title')} description={t('tools.wordToPdf.description')}>
      {state.status === 'idle' ? (
        <>
          <FilePicker
            label={items.length ? t('tools.addMoreWord') : t('tools.chooseWord')}
            accept={WORD_ACCEPT}
            multiple
            onFiles={(files) => setItems([...items, ...toPicked(files)])}
          />
          {items.length > 0 && (
            <>
              <Card>
                <FileList items={items} onChange={setItems} />
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('tools.wordNote')}</p>
              </Card>
              <PrimaryButton onClick={() => void convert()}>{t('tools.convert')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} zipName={`word-to-pdf-${timestamp()}.zip`} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
