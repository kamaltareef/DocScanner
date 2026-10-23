import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileList } from '../../components/tool/FileList'
import { toPicked, type PickedFile } from '../../components/tool/pickedFiles'
import { FilePicker, PDF_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Segmented } from '../../components/tool/Segmented'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { pdfToImages } from '../../lib/convert'
import { baseName } from '../../lib/files'

export function PdfToImagesPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const { state, run, reset } = useToolRun()
  const file = items[0]?.file

  const convert = () =>
    run(async (onProgress) => {
      const images = await pdfToImages(file, format, onProgress)
      const ext = format === 'jpeg' ? 'jpg' : 'png'
      const pad = String(images.length).length
      return images.map((blob, i) => ({
        name: `${baseName(file.name)}-${String(i + 1).padStart(pad, '0')}.${ext}`,
        blob,
      }))
    })

  const startOver = () => {
    reset()
    setItems([])
  }

  return (
    <ToolScreen title={t('tools.pdfToImages.title')} description={t('tools.pdfToImages.description')}>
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
                  label={t('tools.imageFormat')}
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: 'jpeg', label: 'JPG' },
                    { value: 'png', label: 'PNG' },
                  ]}
                />
              </Card>
              <PrimaryButton onClick={() => void convert()}>{t('tools.convert')}</PrimaryButton>
            </>
          )}
        </>
      ) : (
        <RunPanel state={state} zipName={file ? `${baseName(file.name)}-images.zip` : undefined} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
