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
import { baseName, timestamp } from '../../lib/files'

export function PdfToImagesPage() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PickedFile[]>([])
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const { state, runEach, reset } = useToolRun()

  const convert = () =>
    runEach(
      items.map((i) => i.file),
      async (file, onProgress) => {
        const images = await pdfToImages(file, format, onProgress)
        const ext = format === 'jpeg' ? 'jpg' : 'png'
        const pad = String(images.length).length
        return images.map((blob, i) => ({
          name: `${baseName(file.name)}-${String(i + 1).padStart(pad, '0')}.${ext}`,
          blob,
        }))
      },
    )

  const startOver = () => {
    reset()
    setItems([])
  }

  const zipName = items.length === 1 ? `${baseName(items[0].file.name)}-images.zip` : `images-${timestamp()}.zip`

  return (
    <ToolScreen title={t('tools.pdfToImages.title')} description={t('tools.pdfToImages.description')}>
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
        <RunPanel state={state} zipName={zipName} onReset={startOver} />
      )}
    </ToolScreen>
  )
}
