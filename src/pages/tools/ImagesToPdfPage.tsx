import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { FilePicker, IMAGE_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Segmented } from '../../components/tool/Segmented'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { imagesToPdf, type PageSize } from '../../lib/convert'
import { timestamp } from '../../lib/files'

export function ImagesToPdfPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [pageSize, setPageSize] = useState<PageSize>('a4')
  const { state, run, reset } = useToolRun()

  const convert = () =>
    run(async (onProgress) => {
      const blob = await imagesToPdf(
        items.map((i) => i.file),
        pageSize,
        onProgress,
      )
      return [{ name: `images-${timestamp()}.pdf`, blob }]
    })

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.imagesToPdf.title')} description={t('tools.imagesToPdf.description')}>
      {state.status === 'idle' ? (
        <>
          <FilePicker
            label={items.length ? t('tools.addMoreImages') : t('tools.chooseImages')}
            accept={IMAGE_ACCEPT}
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
                  label={t('tools.pageSize')}
                  value={pageSize}
                  onChange={setPageSize}
                  options={[
                    { value: 'a4', label: 'A4' },
                    { value: 'letter', label: 'Letter' },
                    { value: 'fit', label: t('tools.fitImage') },
                  ]}
                />
              </Card>
              <PrimaryButton onClick={() => void convert()}>{t('tools.createPdf')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
