import { useState, type ComponentType, type ReactNode, type SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { AutoThemeIcon, CheckIcon, MoonIcon, ShareIcon, SunIcon } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { LANGUAGES } from '../i18n'
import { setTheme, useTheme, type ThemeChoice } from '../theme'

const THEMES: { value: ThemeChoice; labelKey: string; icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { value: 'system', labelKey: 'settings.themeSystem', icon: AutoThemeIcon },
  { value: 'light', labelKey: 'settings.themeLight', icon: SunIcon },
  { value: 'dark', labelKey: 'settings.themeDark', icon: MoonIcon },
]

const DEVELOPER = 'Kamal Tarif'
// Always the public address, also when the app is opened from a private preview.
// Its link preview (logo, name) comes from the og: tags in index.html.
const APP_URL = 'https://docscanner-kamal.vercel.app'
const canShare = typeof navigator.share === 'function'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 rounded-2xl border border-slate-900/8 bg-white p-4 dark:border-white/8 dark:bg-slate-900">
      <h2 className="mb-3 text-sm font-medium text-slate-500 dark:text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

function ChoiceButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 font-medium transition-colors ${
        active
          ? 'border-brand-700 bg-brand-50 text-brand-800 dark:border-brand-500 dark:bg-brand-800/30 dark:text-brand-100'
          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
      }`}
    >
      {children}
    </button>
  )
}

/** Opens the phone's share sheet (WhatsApp and so on), or copies the link where there is none. */
function ShareApp() {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const share = async () => {
    try {
      if (canShare) {
        await navigator.share({ title: t('appName'), text: t('settings.shareText'), url: APP_URL })
      } else {
        await navigator.clipboard.writeText(APP_URL)
        setCopied(true)
      }
    } catch {
      // Cancelled or not allowed; the address below can still be copied by hand.
    }
  }

  const IconComponent = copied ? CheckIcon : ShareIcon
  return (
    <>
      <button
        type="button"
        onClick={() => void share()}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-medium transition-colors hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        <IconComponent className="size-5" />
        <span aria-live="polite">{t(canShare ? 'settings.shareButton' : copied ? 'settings.linkCopied' : 'settings.copyLink')}</span>
      </button>
      <p className="mt-3 text-center text-sm break-all text-slate-500 select-all dark:text-slate-400" dir="ltr">
        {APP_URL.replace('https://', '')}
      </p>
    </>
  )
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { state: installState, install } = useInstallPrompt()
  const theme = useTheme()

  return (
    <>
      <PageHeader title={t('settings.title')} />

      <Section title={t('settings.language')}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('settings.language')}>
          {LANGUAGES.map((lang) => (
            <ChoiceButton
              key={lang.code}
              active={i18n.resolvedLanguage === lang.code}
              onClick={() => void i18n.changeLanguage(lang.code)}
            >
              {lang.label}
            </ChoiceButton>
          ))}
        </div>
      </Section>

      <Section title={t('settings.theme')}>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('settings.theme')}>
          {THEMES.map(({ value, labelKey, icon: IconComponent }) => (
            <ChoiceButton key={value} active={theme === value} onClick={() => setTheme(value)}>
              <IconComponent className="size-5 shrink-0" />
              {t(labelKey)}
            </ChoiceButton>
          ))}
        </div>
      </Section>

      <Section title={t('settings.install')}>
        {installState === 'installed' && <p className="text-sm">{t('settings.installed')}</p>}
        {installState === 'available' && (
          <button
            type="button"
            onClick={() => void install()}
            className="w-full rounded-xl bg-brand-700 px-4 py-3 font-medium text-white hover:bg-brand-800"
          >
            {t('settings.installButton')}
          </button>
        )}
        {installState === 'ios' && <p className="text-sm">{t('settings.installIos')}</p>}
        {installState === 'manual' && <p className="text-sm">{t('settings.installOther')}</p>}
      </Section>

      <Section title={t('settings.share')}>
        <ShareApp />
      </Section>

      <Section title={t('settings.about')}>
        <p className="text-sm">{t('settings.privacy')}</p>
        <dl className="mt-3 divide-y divide-slate-900/8 border-t border-slate-900/8 text-sm dark:divide-white/8 dark:border-white/8">
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-slate-500 dark:text-slate-400">{t('settings.developer')}</dt>
            <dd>
              <bdi>{DEVELOPER}</bdi>
            </dd>
          </div>
          <div className="flex justify-between gap-4 pt-3">
            <dt className="text-slate-500 dark:text-slate-400">{t('settings.version')}</dt>
            <dd>
              <bdi>{__APP_VERSION__}</bdi>
            </dd>
          </div>
        </dl>
      </Section>
    </>
  )
}
