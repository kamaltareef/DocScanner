import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { FilePicker, PDF_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { mergePdfs } from '../../lib/convert'
import { timestamp } from '../../lib/files'

export function MergePage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const { state, run, reset } = useToolRun()

  const merge = () =>
    run(async (onProgress) => {
      const blob = await mergePdfs(
        items.map((i) => i.file),
        onProgress,
      )
      return [{ name: `merged-${timestamp()}.pdf`, blob }]
    })

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.merge.title')} description={t('tools.merge.description')}>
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
            </Card>
          )}
          {items.length === 1 && <p className="text-center text-sm text-slate-500">{t('tools.mergeNeedTwo')}</p>}
          {items.length > 0 && (
            <PrimaryButton disabled={items.length < 2} onClick={() => void merge()}>
              {t('tools.mergeButton')}
            </PrimaryButton>
          )}
        </>
      ) : (
        <RunPanel state={state} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
