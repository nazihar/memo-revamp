import type { MessageFormatElement } from 'react-intl'
import type { CataloguePart } from './catalogue-parts'

export type Messages = Record<string, string> | Record<string, MessageFormatElement[]>

/** Locales offered to users. `en` is the source locale; `ar` proves RTL until the pilot's languages arrive (Phase 3). */
export const PRODUCTION_LOCALES = ['en', 'ar'] as const
/**
 * Pseudo-locales, never offered in production builds: en-XA accented + bracketed (hard-coded strings, clipping),
 * xx-LS ~40% longer (layout overflow), en-XB bidi (RTL handling).
 */
export const PSEUDO_LOCALES = ['en-XA', 'xx-LS', 'en-XB'] as const

export type AppLocale = (typeof PRODUCTION_LOCALES)[number] | (typeof PSEUDO_LOCALES)[number]

export const DEFAULT_LOCALE: AppLocale = 'en'

export function availableLocales(): readonly AppLocale[] {
  return import.meta.env.PROD && import.meta.env.MODE !== 'e2e'
    ? PRODUCTION_LOCALES
    : [...PRODUCTION_LOCALES, ...PSEUDO_LOCALES]
}

export function isAppLocale(value: string | null): value is AppLocale {
  return value !== null && (availableLocales() as readonly string[]).includes(value)
}

const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur'])

export function directionOf(locale: string): 'ltr' | 'rtl' {
  if (locale === 'en-XB') return 'rtl' // bidi pseudo-locale renders mirrored
  return RTL_LANGUAGES.has(locale.split('-')[0] ?? '') ? 'rtl' : 'ltr'
}

/** react-intl needs a real BCP 47 locale for Intl formatting; pseudo-locales format like English. */
export function formattingLocale(locale: AppLocale): string {
  return (PSEUDO_LOCALES as readonly string[]).includes(locale) ? 'en' : locale
}

/**
 * The catalogue parts of each locale (catalogue-parts.json), each its own chunk, loaded on demand. English needs none:
 * its messages are the source messages in the code, so react-intl shows them as they are.
 */
const loaders: Record<CataloguePart, Record<string, () => Promise<Messages>>> = {
  core: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'core' }, import: 'default' }),
  admin: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'admin' }, import: 'default' }),
  workflowAdmin: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'workflowAdmin' },
    import: 'default',
  }),
  builder: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'builder' }, import: 'default' }),
  memoAdmin: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'memoAdmin' }, import: 'default' }),
  forumAdmin: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'forumAdmin' }, import: 'default' }),
  forums: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'forums' }, import: 'default' }),
  papers: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'papers' }, import: 'default' }),
  meetings: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'meetings' }, import: 'default' }),
  agendaBuilder: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'agendaBuilder' },
    import: 'default',
  }),
  meetingPage: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'meetingPage' }, import: 'default' }),
  meetingReplies: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'meetingReplies' },
    import: 'default',
  }),
  meetingAttendance: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'meetingAttendance' },
    import: 'default',
  }),
  declarations: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'declarations' },
    import: 'default',
  }),
  minutes: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'minutes' }, import: 'default' }),
  docViewer: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'docViewer' }, import: 'default' }),
  minutesToRead: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'minutesToRead' },
    import: 'default',
  }),
  mySecurity: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'mySecurity' }, import: 'default' }),
  notificationKinds: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'notificationKinds' },
    import: 'default',
  }),
  platform: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'platform' }, import: 'default' }),
  patterns: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'patterns' }, import: 'default' }),
  search: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'search' }, import: 'default' }),
  home: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'home' }, import: 'default' }),
  inbox: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'inbox' }, import: 'default' }),
  listKit: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'listKit' }, import: 'default' }),
  dashboard: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'dashboard' }, import: 'default' }),
  analytics: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'analytics' }, import: 'default' }),
  decisionRegister: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'decisionRegister' },
    import: 'default',
  }),
  registerLinks: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'registerLinks' },
    import: 'default',
  }),
  imports: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'imports' }, import: 'default' }),
  legacy: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'legacy' }, import: 'default' }),
  memoPage: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'memoPage' }, import: 'default' }),
  actions: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'actions' }, import: 'default' }),
  actionLinks: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'actionLinks' }, import: 'default' }),
  decisions: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'decisions' }, import: 'default' }),
  resolutions: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'resolutions' }, import: 'default' }),
  forumMinutes: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'forumMinutes' }, import: 'default' }),
  actionsOfficer: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'actionsOfficer' },
    import: 'default',
  }),
  forumActions: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'forumActions' }, import: 'default' }),
  adminKit: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'adminKit' }, import: 'default' }),
  signIn: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'signIn' }, import: 'default' }),
  org: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'org' }, import: 'default' }),
  status: import.meta.glob<Messages>('./messages/*.json', { query: { part: 'status' }, import: 'default' }),
  notificationSettings: import.meta.glob<Messages>('./messages/*.json', {
    query: { part: 'notificationSettings' },
    import: 'default',
  }),
}

/** [part] of [locale]'s messages; empty for English (the source locale). */
export async function loadMessages(locale: AppLocale, part: CataloguePart): Promise<Messages> {
  if (locale === DEFAULT_LOCALE) return {}
  const loader = loaders[part][`./messages/${locale}.json`]
  return loader ? loader() : {}
}
