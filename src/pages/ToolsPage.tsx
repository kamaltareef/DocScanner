import type { ComponentType, SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { CompressIcon, DocumentsIcon, ImagesIcon, MergeIcon, SplitIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'

const TOOLS: { key: string; icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { key: 'tools.imagesToPdf', icon: DocumentsIcon },
  { key: 'tools.pdfToImages', icon: ImagesIcon },
  { key: 'tools.merge', icon: MergeIcon },
  { key: 'tools.split', icon: SplitIcon },
  { key: 'tools.compress', icon: CompressIcon },
]

export function ToolsPage() {
  const { t } = useTranslation()

  return (
    <>
      <PageHeader title={t('tools.title')} />
      <ul className="grid grid-cols-2 gap-3">
        {TOOLS.map(({ key, icon: IconComponent }) => (
          <li key={key}>
            <button
              type="button"
              disabled
              className="flex h-full w-full flex-col items-start gap-3 rounded-2xl bg-white p-4 text-start shadow-sm disabled:cursor-not-allowed dark:bg-slate-900"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-800/30 dark:text-brand-500">
                <IconComponent className="size-5" />
              </span>
              <span className="font-semibold">{t(key)}</span>
              <span className="text-xs text-slate-400">{t('tools.comingSoon')}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
