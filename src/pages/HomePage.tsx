import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { HomeIllustration } from '../components/HomeIllustration'
import { ChevronIcon, ScanIcon, ToolsIcon } from '../components/icons'

/** The cover page: what the app does, and the way to scanning and to the PDF tools. */
export function HomePage() {
  const { t } = useTranslation()

  return (
    <>
      <section className="-mx-4 overflow-hidden rounded-b-2xl bg-brand-700 text-white sm:mx-0 sm:mt-6 sm:grid sm:grid-cols-2 sm:items-center sm:rounded-2xl dark:bg-brand-800">
        <HomeIllustration />
        <div className="px-5 pb-6 sm:order-first sm:py-8 sm:ps-8 sm:pe-0">
          <p className="text-sm font-medium text-brand-100">{t('appName')}</p>
          <h1 className="mt-2 text-4xl leading-tight font-medium text-balance">{t('home.title')}</h1>
          <p className="mt-3 max-w-md text-brand-100">{t('home.text')}</p>
          <Link
            to="/scan"
            className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 font-medium text-brand-800 transition-colors hover:bg-brand-50 focus-visible:outline-white"
          >
            <ScanIcon className="size-5" />
            {t('home.scan')}
          </Link>
        </div>
      </section>

      <Link
        to="/tools"
        className="mt-4 flex items-center gap-4 rounded-2xl border border-slate-900/8 bg-white p-4 transition-colors hover:bg-slate-50 dark:border-white/8 dark:bg-slate-900 dark:hover:bg-slate-800"
      >
        <ToolsIcon className="size-6 shrink-0 text-slate-500 dark:text-slate-400" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('home.tools')}</span>
          <span className="block text-sm text-slate-500 dark:text-slate-400">{t('home.toolsText')}</span>
        </span>
        <ChevronIcon className="size-5 shrink-0 text-slate-500 rtl:rotate-180 dark:text-slate-400" />
      </Link>
    </>
  )
}
