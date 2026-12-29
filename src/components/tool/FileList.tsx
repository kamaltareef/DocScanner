import { useTranslation } from 'react-i18next'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import { formatBytes } from '../../lib/files'
import { ArrowDownIcon, ArrowUpIcon, DocumentsIcon, TrashIcon } from '../icons'
import type { PickedFile } from './pickedFiles'

function Thumbnail({ file }: { file: File }) {
  const url = useObjectUrl(file.type.startsWith('image/') ? file : null)

  return url ? (
    <img src={url} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      <DocumentsIcon className="size-6" />
    </span>
  )
}

const iconButton =
  'flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:text-slate-400 dark:hover:bg-slate-800'

/** A list of picked files that can be reordered and removed. */
export function FileList({ items, onChange }: { items: PickedFile[]; onChange: (items: PickedFile[]) => void }) {
  const { t } = useTranslation()

  const move = (index: number, delta: number) => {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + delta, 0, item)
    onChange(next)
  }

  return (
    <ol className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((item, i) => (
        <li key={item.id} className="flex items-center gap-3 py-2">
          <span className="w-5 text-center text-xs font-medium text-slate-500 dark:text-slate-400">{i + 1}</span>
          <Thumbnail file={item.file} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" dir="auto">
              {item.file.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(item.file.size)}</p>
          </div>
          {items.length > 1 && (
            <>
              <button type="button" className={iconButton} disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('tools.moveUp')}>
                <ArrowUpIcon className="size-5" />
              </button>
              <button
                type="button"
                className={iconButton}
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
                aria-label={t('tools.moveDown')}
              >
                <ArrowDownIcon className="size-5" />
              </button>
            </>
          )}
          <button
            type="button"
            className={iconButton}
            onClick={() => onChange(items.filter((x) => x.id !== item.id))}
            aria-label={t('tools.remove')}
          >
            <TrashIcon className="size-5" />
          </button>
        </li>
      ))}
    </ol>
  )
}
