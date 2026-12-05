// Time zones for a combobox (redesign E07 T10, design §4.8): the IANA ids the browser knows, each with its offset from
// GMT now ("Asia/Dhaka (GMT+6)"), in name order. Language and terms' default time zone uses it, and so does an import
// batch's (E07 T11). The ids are what the server stores; the offset is only a reading aid.
import type { ComboboxOption } from '@/components/ui/combobox'

/** When the browser cannot list its time zones (older engines): the zones the demo data and tests use. */
const FALLBACK = ['Asia/Dhaka', 'Asia/Kolkata', 'Europe/London', 'UTC'] as const

/**
 * Engines that list CLDR's ids give some zones their old names (V8: "Asia/Calcutta"); people look for the current IANA
 * names, which the server (java.time) knows too.
 */
const CURRENT_NAME: Readonly<Record<string, string>> = {
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
}

/** Every IANA time zone id the browser knows, by its current name, with UTC, in name order. */
export function timeZoneIds(): string[] {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [...FALLBACK]
  const current = known.map((zone) => CURRENT_NAME[zone] ?? zone)
  return [...new Set([...current, 'UTC'])].sort((a, b) => a.localeCompare(b, 'en'))
}

/** The browser's own time zone, or UTC when it does not say. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/**
 * A zone's offset from GMT at [at] ("GMT+6", "GMT+5:30", "GMT"), in Latin digits whatever the page's language, as the
 * ids are. Undefined for an id the browser does not know.
 */
export function timeZoneOffset(zone: string, at: Date = new Date()): string | undefined {
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(at)
    // ICU versions differ on a zero offset ("GMT" or "GMT+0"); show it one way everywhere.
    return parts
      .find((p) => p.type === 'timeZoneName')
      ?.value.replace(/^GMT[+-]0$/, 'GMT')
      .replace('-', '−')
  } catch {
    return undefined
  }
}

/** "Asia/Dhaka (GMT+6)", or the id alone when the browser does not know it. */
export function timeZoneLabel(zone: string, at: Date = new Date()): string {
  const offset = timeZoneOffset(zone, at)
  return offset ? `${zone} (${offset})` : zone
}

/**
 * The combobox's options: every zone by name, with [current] kept even when the browser does not list it (a zone
 * saved from another device), so the field never shows empty.
 */
export function timeZoneOptions(current?: string, at: Date = new Date()): ComboboxOption[] {
  const ids = timeZoneIds()
  const all = current && !ids.includes(current) ? [current, ...ids] : ids
  return all.map((zone) => ({ value: zone, label: timeZoneLabel(zone, at) }))
}
