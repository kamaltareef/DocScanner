import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DocumentsIcon, ImportIcon, ScanIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'

export function HomePage() {
  const { t } = useTranslation()

  return (
    <>
      <PageHeader title={t('home.title')} />

      <section className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
        <DocumentsIcon className="mb-4 size-8 text-slate-500 dark:text-slate-400" />
        <h2 className="text-lg font-medium">{t('home.emptyTitle')}</h2>
        <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">{t('home.emptyText')}</p>

        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <Link
            to="/scan"
            className="flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 font-medium text-white hover:bg-brand-800"
          >
            <ScanIcon className="size-5" />
            {t('home.scan')}
          </Link>
          <Link
            to="/tools"
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ImportIcon className="size-5" />
            {t('home.convert')}
          </Link>
        </div>
      </section>
    </>
  )
}
