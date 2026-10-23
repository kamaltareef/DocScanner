import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { FilePicker, WORD_ACCEPT } from '../../components/tool/FilePicker'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { RunPanel } from '../../components/tool/RunPanel'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { baseName } from '../../lib/files'

export function WordToPdfPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const { state, run, reset } = useToolRun()
  const file = items[0]?.file

  const convert = () =>
    run(async (onProgress) => {
      // Loaded on demand: the Word renderer is only needed on this screen.
      const { wordToPdf } = await import('../../lib/wordToPdf')
      const blob = await wordToPdf(file, onProgress)
      return [{ name: `${baseName(file.name)}.pdf`, blob }]
    })

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.wordToPdf.title')} description={t('tools.wordToPdf.description')}>
      {state.status === 'idle' ? (
        <>
          {!file ? (
            <FilePicker label={t('tools.chooseWord')} accept={WORD_ACCEPT} onFiles={(files) => setItems(toPicked(files.slice(0, 1)))} />
          ) : (
            <>
              <Card>
                <FileList items={items} onChange={setItems} />
                <p className="mt-3 text-xs text-slate-400">{t('tools.wordNote')}</p>
              </Card>
              <PrimaryButton onClick={() => void convert()}>{t('tools.convert')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
