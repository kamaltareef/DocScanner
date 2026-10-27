import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownIcon, ArrowUpIcon, ImagesIcon, PlusIcon, TextIcon, TrashIcon } from '../../components/icons'
import { IMAGE_ACCEPT } from '../../components/tool/FilePicker'
import { RunPanel } from '../../components/tool/RunPanel'
import { Segmented } from '../../components/tool/Segmented'
import { Card, PrimaryButton, ToolScreen } from '../../components/tool/ToolScreen'
import { useToolRun } from '../../components/tool/useToolRun'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import type { Block, TextSize } from '../../lib/createPdf'
import { safeFileName, timestamp } from '../../lib/files'

let nextId = 1

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950'
const iconButton =
  'flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:text-slate-400 dark:hover:bg-slate-800'
const addButton =
  'flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'

function ImageBlock({ file }: { file: File }) {
  const url = useObjectUrl(file)
  return url ? <img src={url} alt="" className="max-h-48 w-full rounded-lg bg-slate-100 object-contain dark:bg-slate-800" /> : null
}

export function CreatePdfPage() {
  const { t } = useTranslation()
  const [title, setTitle] = useState('')
  const [blocks, setBlocks] = useState<Block[]>(() => [{ id: nextId++, kind: 'paragraph', text: '' }])
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4')
  const [textSize, setTextSize] = useState<TextSize>('medium')
  const imageInput = useRef<HTMLInputElement>(null)
  const { state, run, reset } = useToolRun()

  const add = (block: Block) => setBlocks([...blocks, block])
  const update = (id: number, text: string) => setBlocks(blocks.map((b) => (b.id === id && 'text' in b ? { ...b, text } : b)))
  const remove = (id: number) => setBlocks(blocks.filter((b) => b.id !== id))
  const move = (index: number, delta: number) => {
    const next = [...blocks]
    const [block] = next.splice(index, 1)
    next.splice(index + delta, 0, block)
    setBlocks(next)
  }

  const hasContent = title.trim() !== '' || blocks.some((b) => b.kind === 'image' || ('text' in b && b.text.trim() !== ''))

  const create = () =>
    run(async (onProgress) => {
      // Loaded on demand: pdf-lib is only needed once the PDF is made.
      const { createPdf } = await import('../../lib/createPdf')
      const blob = await createPdf(blocks, { title, pageSize, textSize }, onProgress)
      return [{ name: `${safeFileName(title, `document-${timestamp()}`)}.pdf`, blob }]
    })

  const blockLabel = (block: Block) =>
    block.kind === 'heading'
      ? t('tools.blockHeading')
      : block.kind === 'paragraph'
        ? t('tools.blockParagraph')
        : block.kind === 'image'
          ? t('tools.blockImage')
          : t('tools.blockPageBreak')

  return (
    <ToolScreen title={t('tools.newPdf.title')} description={t('tools.newPdf.description')}>
      {state.status === 'idle' ? (
        <>
          <Card>
            <label className="mb-2 block text-sm font-semibold text-slate-500 dark:text-slate-400" htmlFor="doc-title">
              {t('tools.docTitle')}
            </label>
            <input
              id="doc-title"
              className={`${inputClass} text-lg font-semibold`}
              dir="auto"
              value={title}
              placeholder={t('tools.docTitlePlaceholder')}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Card>

          {blocks.map((block, i) => (
            <Card key={block.id}>
              <div className="mb-2 flex items-center gap-1">
                <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{blockLabel(block)}</span>
                <button type="button" className={iconButton} disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('tools.moveUp')}>
                  <ArrowUpIcon className="size-4" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  disabled={i === blocks.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={t('tools.moveDown')}
                >
                  <ArrowDownIcon className="size-4" />
                </button>
                <button type="button" className={iconButton} onClick={() => remove(block.id)} aria-label={t('tools.remove')}>
                  <TrashIcon className="size-4" />
                </button>
              </div>
              {block.kind === 'heading' && (
                <input
                  className={`${inputClass} font-semibold`}
                  dir="auto"
                  value={block.text}
                  placeholder={t('tools.blockHeading')}
                  aria-label={t('tools.blockHeading')}
                  onChange={(e) => update(block.id, e.target.value)}
                />
              )}
              {block.kind === 'paragraph' && (
                <textarea
                  className={`${inputClass} min-h-28 resize-y`}
                  dir="auto"
                  value={block.text}
                  placeholder={t('tools.paragraphPlaceholder')}
                  aria-label={t('tools.blockParagraph')}
                  onChange={(e) => update(block.id, e.target.value)}
                />
              )}
              {block.kind === 'image' && <ImageBlock file={block.file} />}
              {block.kind === 'pageBreak' && <hr className="border-t-2 border-dashed border-slate-300 dark:border-slate-700" />}
            </Card>
          ))}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={addButton} onClick={() => add({ id: nextId++, kind: 'heading', text: '' })}>
              <TextIcon className="size-4" />
              {t('tools.addHeading')}
            </button>
            <button type="button" className={addButton} onClick={() => add({ id: nextId++, kind: 'paragraph', text: '' })}>
              <PlusIcon className="size-4" />
              {t('tools.addParagraph')}
            </button>
            <button type="button" className={addButton} onClick={() => imageInput.current?.click()}>
              <ImagesIcon className="size-4" />
              {t('tools.addImage')}
            </button>
            <button type="button" className={addButton} onClick={() => add({ id: nextId++, kind: 'pageBreak' })}>
              <PlusIcon className="size-4" />
              {t('tools.addPageBreak')}
            </button>
          </div>
          <input
            ref={imageInput}
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              if (files.length) setBlocks([...blocks, ...files.map((file): Block => ({ id: nextId++, kind: 'image', file }))])
            }}
          />

          <Card>
            <Segmented
              label={t('tools.pageSize')}
              value={pageSize}
              onChange={setPageSize}
              options={[
                { value: 'a4', label: 'A4' },
                { value: 'letter', label: 'Letter' },
              ]}
            />
            <div className="mt-4">
              <Segmented
                label={t('tools.textSize')}
                value={textSize}
                onChange={setTextSize}
                options={[
                  { value: 'small', label: t('tools.textSmall') },
                  { value: 'medium', label: t('tools.textMedium') },
                  { value: 'large', label: t('tools.textLarge') },
                ]}
              />
            </div>
          </Card>
          <PrimaryButton disabled={!hasContent} onClick={() => void create()}>
            {t('tools.createPdf')}
          </PrimaryButton>
        </>
      ) : (
        // Going back keeps what was written so it can be changed and made again.
        <RunPanel state={state} resetLabel={t('tools.backToEditing')} onReset={reset} />
      )}
    </ToolScreen>
  )
}
