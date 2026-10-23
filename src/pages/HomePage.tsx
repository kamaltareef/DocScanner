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
        <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-800/30 dark:text-brand-500">
          <DocumentsIcon className="size-8" />
        </div>
        <h2 className="text-lg font-semibold">{t('home.emptyTitle')}</h2>
        <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">{t('home.emptyText')}</p>

        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <Link
            to="/scan"
            className="flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white shadow-sm hover:bg-brand-800"
          >
            <ScanIcon className="size-5" />
            {t('home.scan')}
          </Link>
          <button
            type="button"
            disabled
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
          >
            <ImportIcon className="size-5" />
            {t('home.import')}
          </button>
        </div>
      </section>
    </>
  )
}
