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
      <ul className="divide-y divide-slate-900/8 overflow-hidden rounded-2xl border border-slate-900/8 bg-white dark:divide-white/8 dark:border-white/8 dark:bg-slate-900">
        {TOOLS.map(({ slug, key, icon: IconComponent }) => (
          <li key={slug}>
            <Link
              to={`/tools/${slug}`}
              className="flex min-h-20 items-center gap-4 px-4 py-3 transition-colors -outline-offset-2! hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <IconComponent className="size-6 shrink-0 text-slate-500 dark:text-slate-400" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t(`tools.${key}.title`)}</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">{t(`tools.${key}.description`)}</span>
              </span>
              <ChevronIcon className="size-5 shrink-0 text-slate-500 dark:text-slate-400 rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
