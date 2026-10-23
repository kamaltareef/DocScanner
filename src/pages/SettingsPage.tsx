import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { LANGUAGES } from '../i18n'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-900">
      <h2 className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { state: installState, install } = useInstallPrompt()

  return (
    <>
      <PageHeader title={t('settings.title')} />

      <Section title={t('settings.language')}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('settings.language')}>
          {LANGUAGES.map((lang) => {
            const active = i18n.resolvedLanguage === lang.code
            return (
              <button
                key={lang.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void i18n.changeLanguage(lang.code)}
                className={`rounded-xl border px-4 py-3 font-medium transition-colors ${
                  active
                    ? 'border-brand-700 bg-brand-50 text-brand-800 dark:border-brand-500 dark:bg-brand-800/30 dark:text-brand-100'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                }`}
              >
                {lang.label}
              </button>
            )
          })}
        </div>
      </Section>

      <Section title={t('settings.install')}>
        {installState === 'installed' && <p className="text-sm">{t('settings.installed')}</p>}
        {installState === 'available' && (
          <button
            type="button"
            onClick={() => void install()}
            className="w-full rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800"
          >
            {t('settings.installButton')}
          </button>
        )}
        {installState === 'ios' && <p className="text-sm">{t('settings.installIos')}</p>}
        {installState === 'manual' && <p className="text-sm">{t('settings.installOther')}</p>}
      </Section>

      <Section title={t('settings.about')}>
        <p className="text-sm">{t('settings.privacy')}</p>
        <p className="mt-1 text-xs text-slate-400">{t('settings.version', { version: __APP_VERSION__ })}</p>
      </Section>
    </>
  )
}
