import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import es from './locales/es.json'
import en from './locales/en.json'

export type SupportedLanguage = 'es' | 'en'

const resources = {
  es: { translation: es },
  en: { translation: en }
}

/**
 * Normalizes any regional locale tag (e.g. 'es-MX', 'es-419', 'en-US')
 * into the canonical supported language key ('es' | 'en').
 */
export const normalizeLanguage = (lng?: string | null): SupportedLanguage => {
  const clean = (lng || '').toLowerCase()
  if (clean.startsWith('en')) return 'en'
  return 'es'
}

/**
 * Returns the full BCP-47 locale for Intl formatting & <html lang>:
 * Español Latinoamericano ('es-419') or English US ('en-US').
 */
export const getActiveLocale = (lng?: string | null): 'es-419' | 'en-US' => {
  return normalizeLanguage(lng ?? i18n.resolvedLanguage ?? i18n.language) === 'en'
    ? 'en-US'
    : 'es-419'
}

const syncDocumentLang = (lang: SupportedLanguage) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'en' ? 'en-US' : 'es-419'
  }
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'es',
    supportedLngs: ['es', 'en'],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    interpolation: {
      escapeValue: false
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      convertDetectedLanguage: (lng: string) => normalizeLanguage(lng)
    }
  })

syncDocumentLang(normalizeLanguage(i18n.resolvedLanguage || i18n.language))

i18n.on('languageChanged', (lng) => {
  syncDocumentLang(normalizeLanguage(lng))
})

export default i18n

export const changeLanguage = (lang: SupportedLanguage) => {
  const normalized = normalizeLanguage(lang)
  i18n.changeLanguage(normalized)
  try {
    localStorage.setItem('i18nextLng', normalized)
  } catch {
    // ignore storage errors
  }
  syncDocumentLang(normalized)
}

export const getCurrentLanguage = (): SupportedLanguage =>
  normalizeLanguage(i18n.resolvedLanguage || i18n.language)

export const isSpanish = () => getCurrentLanguage() === 'es'
export const isEnglish = () => getCurrentLanguage() === 'en'

export const t = i18n.t.bind(i18n)
