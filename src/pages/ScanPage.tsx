import { useTranslation } from 'react-i18next'
import { ScanIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'

export function ScanPage() {
  const { t } = useTranslation()

  return (
    <>
      <PageHeader title={t('scan.title')} />
      <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-12 text-center dark:bg-slate-900">
        <ScanIcon className="mb-3 size-10 text-slate-400" />
        <p className="text-slate-500 dark:text-slate-400">{t('scan.comingSoon')}</p>
      </div>
    </>
  )
}
