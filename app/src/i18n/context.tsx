import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { en, interpolate, normalizeLocale, ru, type AppLocale, type MessageId } from './messages'

type I18nValue = {
  locale: AppLocale
  setLocale: (next: AppLocale) => Promise<void>
  t: (id: MessageId, vars?: Record<string, string | number>) => string
  ready: boolean
}

const I18nContext = createContext<I18nValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>('en')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const li = typeof window !== 'undefined' ? window.liquid : undefined
    if (!li?.getPrefs) {
      document.documentElement.lang = 'en'
      setReady(true)
      return
    }
    void li.getPrefs().then((p) => {
      const next = normalizeLocale(p.locale)
      setLocaleState(next)
      document.documentElement.lang = next === 'ru' ? 'ru' : 'en'
      setReady(true)
    })
  }, [])

  const setLocale = useCallback(async (next: AppLocale) => {
    setLocaleState(next)
    document.documentElement.lang = next === 'ru' ? 'ru' : 'en'
    const li = window.liquid
    if (li?.setPrefs) await li.setPrefs({ locale: next })
  }, [])

  const t = useCallback(
    (id: MessageId, vars?: Record<string, string | number>) => {
      const table = locale === 'ru' ? ru : en
      return interpolate(table[id], vars)
    },
    [locale],
  )

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      t,
      ready,
    }),
    [locale, setLocale, t, ready],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
