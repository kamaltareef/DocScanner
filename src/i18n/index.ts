import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import he from './locales/he.json'

export const LANGUAGES = [
  { code: 'he', label: 'עברית', dir: 'rtl' },
  { code: 'en', label: 'English', dir: 'ltr' },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]['code']

const STORAGE_KEY = 'docscan.lang'

function readSavedLanguage(): LanguageCode | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return LANGUAGES.some((l) => l.code === saved) ? (saved as LanguageCode) : null
  } catch {
    return null
  }
}

function initialLanguage(): LanguageCode {
  const saved = readSavedLanguage()
  if (saved) return saved
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'he'
}

function applyDocumentDirection(code: string) {
  const lang = LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]
  document.documentElement.lang = lang.code
  document.documentElement.dir = lang.dir
}

i18n.on('languageChanged', (code) => {
  applyDocumentDirection(code)
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // Storage can be unavailable (private mode); the choice just won't persist.
  }
})

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, he: { translation: he } },
  lng: initialLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

applyDocumentDirection(i18n.language)

export default i18n
