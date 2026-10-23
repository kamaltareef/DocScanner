import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ChevronIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { TOOLS } from './tools/toolList'

export function ToolsPage() {
  const { t } = useTranslation()

  return (
    <>
      <PageHeader title={t('tools.title')} />
      <ul className="flex flex-col gap-3">
        {TOOLS.map(({ slug, key, icon: IconComponent }) => (
          <li key={slug}>
            <Link
              to={`/tools/${slug}`}
              className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-800/30 dark:text-brand-500">
                <IconComponent className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t(`tools.${key}.title`)}</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{t(`tools.${key}.description`)}</span>
              </span>
              <ChevronIcon className="size-5 shrink-0 text-slate-400 rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
