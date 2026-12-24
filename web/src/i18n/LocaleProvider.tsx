import { DirectionProvider } from '@base-ui/react/direction-provider'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { IntlProvider, ReactIntlErrorCode } from 'react-intl'
import { dayLocale, ENGLISH_FORMATS } from '@/lib/day'
import { PREFERENCE_KEYS, readPreference, writePreference } from '@/lib/preferences'
import { ALL_PARTS, type CataloguePart } from './catalogue-parts'
import {
  DEFAULT_LOCALE,
  directionOf,
  formattingLocale,
  isAppLocale,
  loadMessages,
  type AppLocale,
  type Messages,
} from './locales'

interface LocaleContextValue {
  locale: AppLocale
  setLocale: (locale: AppLocale) => void
  /** The parts of the current locale's catalogue loaded so far. */
  loaded: ReadonlySet<CataloguePart>
  /** Asks for [part] of the current locale's catalogue (and of every locale chosen later). */
  request: (part: CataloguePart) => void
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

export function useLocale(): Pick<LocaleContextValue, 'locale' | 'setLocale'> {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useLocale must be used inside <LocaleProvider>')
  return ctx
}

/** Loads [part] of the catalogue for the pages that need it; true once its messages are there (E03 T10). */
/** Whether all of [parts] have loaded; asks for the missing ones. */
export function useCatalogueParts(parts: readonly CataloguePart[]): boolean {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useCatalogueParts must be used inside <LocaleProvider>')
  const { request } = ctx
  const key = parts.join(',')
  useEffect(() => {
    for (const part of key.split(',')) if (part) request(part as CataloguePart)
  }, [request, key])
  return parts.every((part) => ctx.loaded.has(part))
}

export function useCataloguePart(part: CataloguePart): boolean {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useCataloguePart must be used inside <LocaleProvider>')
  const { request } = ctx
  useEffect(() => {
    request(part)
  }, [request, part])
  return ctx.loaded.has(part)
}

function initialLocale(): AppLocale {
  const saved = readPreference(PREFERENCE_KEYS.locale)
  if (isAppLocale(saved)) return saved
  const browser = navigator.language.split('-')[0] ?? ''
  return isAppLocale(browser) ? browser : DEFAULT_LOCALE
}

/**
 * [part] of [locale]'s catalogue, asked for again once if it fails to load (a dropped connection, a chunk gone after a
 * release). If it fails again the part is taken as empty, so its pages show the source messages (English) instead of
 * waiting for ever behind a gate: sign-in must never hang on a part (redesign E06 threat model). It is not asked for
 * again until another language is chosen.
 */
async function loadPart(locale: AppLocale, part: CataloguePart): Promise<Messages> {
  try {
    return await loadMessages(locale, part)
  } catch {
    try {
      return await loadMessages(locale, part)
    } catch (error) {
      if (import.meta.env.DEV) console.error(`The ${part} messages of ${locale} did not load`, error)
      return {}
    }
  }
}

interface Catalogue {
  locale: AppLocale
  parts: Partial<Record<CataloguePart, Messages>>
}

/**
 * Provides react-intl and keeps `<html lang dir>` in sync with the locale shown (ADR-0010). The catalogue loads in
 * parts (catalogue-parts.json): core for every page, the others when a page under their routes asks for them.
 */
export function LocaleProvider({ children, locale: forced }: { children: ReactNode; locale?: AppLocale }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => forced ?? initialLocale())
  const [wanted, setWanted] = useState<ReadonlySet<CataloguePart>>(() => new Set(['core']))
  const [catalogue, setCatalogue] = useState<Catalogue>({ locale: DEFAULT_LOCALE, parts: {} })

  // While the chosen language's catalogue loads, the page stays in the language it is shown in ([shown]) instead of
  // giving way to a loading state: unmounting it would lose what the reader had open or typed (a tab, a form).
  const ready = locale === DEFAULT_LOCALE || catalogue.locale === locale
  const [settled, setSettled] = useState<AppLocale>(locale)
  if (ready && settled !== locale) setSettled(locale)
  const shown = ready ? locale : settled

  useEffect(() => {
    document.documentElement.lang = shown
    document.documentElement.dir = directionOf(shown)
  }, [shown])

  useEffect(() => {
    let cancelled = false
    if (locale === DEFAULT_LOCALE) return
    const missing = [...wanted].filter((part) => catalogue.locale !== locale || !(part in catalogue.parts))
    if (missing.length === 0) return
    void Promise.all(missing.map(async (part) => [part, await loadPart(locale, part)] as const)).then((loaded) => {
      if (cancelled) return
      setCatalogue((current) => ({
        locale,
        parts: { ...(current.locale === locale ? current.parts : {}), ...Object.fromEntries(loaded) },
      }))
    })
    return () => {
      cancelled = true
    }
  }, [locale, wanted, catalogue])

  const setLocale = useCallback((next: AppLocale) => {
    writePreference(PREFERENCE_KEYS.locale, next)
    setLocaleState(next)
  }, [])

  const request = useCallback((part: CataloguePart) => {
    setWanted((current) => (current.has(part) ? current : new Set([...current, part])))
  }, [])

  // English is the source locale: its messages are in the code, so every part is there from the start.
  const current = catalogue.locale === shown
  const loaded = useMemo(
    () =>
      shown === DEFAULT_LOCALE
        ? ALL_PARTS
        : new Set<CataloguePart>(current ? (Object.keys(catalogue.parts) as CataloguePart[]) : []),
    [shown, current, catalogue],
  )
  const messages = useMemo(
    () => Object.assign({}, ...Object.values(current ? catalogue.parts : {})) as Messages,
    [current, catalogue],
  )
  const value = useMemo(() => ({ locale, setLocale, loaded, request }), [locale, setLocale, loaded, request])

  return (
    <LocaleContext.Provider value={value}>
      <IntlProvider
        locale={dayLocale(formattingLocale(current ? shown : DEFAULT_LOCALE))}
        messages={messages}
        defaultLocale={ENGLISH_FORMATS}
        onError={(err) => {
          // Missing translations fall back to the source message; everything else is a bug worth surfacing in dev.
          if (err.code !== ReactIntlErrorCode.MISSING_TRANSLATION && import.meta.env.DEV) console.error(err)
        }}
      >
        {/* Base UI reads the direction from context, not from <html dir> (arrow keys, inline-start/end sides). */}
        <DirectionProvider direction={directionOf(shown)}>{children}</DirectionProvider>
      </IntlProvider>
    </LocaleContext.Provider>
  )
}
