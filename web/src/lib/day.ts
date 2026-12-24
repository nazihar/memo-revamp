/**
 * Calendar days as the server keeps them (`2026-11-28`, a day on the organisation's calendar, no clock) and as people
 * read and type them: day, month, year (Rules §7, "28 Nov 2026"). Formatting goes through `T12:00:00Z` on UTC, like
 * the pages' own day helpers, so no time zone can move the day.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** Whether [iso] is a real day written `YYYY-MM-DD`. */
export function isIsoDay(iso: string): boolean {
  const m = ISO.exec(iso)
  return m !== null && validDay(Number(m[1]), Number(m[2]), Number(m[3])) !== null
}

/** [iso] as a local `Date` at midnight (the calendar's days are local dates); undefined if it is not a day. */
export function dateOfIsoDay(iso: string): Date | undefined {
  const m = ISO.exec(iso)
  if (!m || !isIsoDay(iso)) return undefined
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/**
 * How English writes dates, times and numbers (feature updates, item 22): day first with a three-letter month, 12-hour
 * times and grouping in thousands ("23 Sep 2026, 2:05 PM", "1,234,567.50"). Plain `en` is American ("Sep 23, 2026"),
 * `en-GB` writes "Sept" and 24-hour times. `LocaleProvider` gives it to react-intl, so every page writes dates one way.
 */
export const ENGLISH_FORMATS = 'en-AE'

/** The locale to format [locale]'s dates in: `ENGLISH_FORMATS` for English; other languages keep their own order. */
export function dayLocale(locale: string): string {
  return locale.split('-')[0] === 'en' ? ENGLISH_FORMATS : locale
}

/** "28 Nov 2026" (in Arabic "28 نوفمبر 2026"). */
export function formatIsoDay(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(dayLocale(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`))
}

function validDay(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1) return null
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  if (d > last) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(y)}-${pad(m)}-${pad(d)}`
}

/** Arabic-Indic and Persian digits as ASCII digits; bidi marks and the Arabic comma dropped. */
function normalise(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u200e\u200f\u061c]/g, '')
    .replace(/\u060c/g, ',')
    .trim()
}

/** The month names of [locale] and of English, short and long, lower case, each with its number. */
function monthNames(locale: string): Map<string, number> {
  const names = new Map<string, number>()
  for (const loc of new Set([dayLocale(locale), ENGLISH_FORMATS])) {
    for (const month of ['short', 'long'] as const) {
      const format = new Intl.DateTimeFormat(loc, { month, timeZone: 'UTC' })
      for (let m = 1; m <= 12; m++) {
        names.set(
          format
            .format(new Date(Date.UTC(2026, m - 1, 15)))
            .toLocaleLowerCase(loc)
            .replace(/\.$/, ''),
          m,
        )
      }
    }
  }
  names.set('sept', 9)
  return names
}

/**
 * A day typed by hand, as `YYYY-MM-DD`, or null when it is not one. Takes the ISO form, day first with `/`, `-`, `.` or
 * spaces (`28/11/2026`, the organisation's order, not the American one), and a month name in [locale] or English
 * (`28 Nov 2026`, `28 November 2026`). Arabic digits are read too.
 */
export function parseTypedDay(text: string, locale: string): string | null {
  const t = normalise(text)
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
  if (m) return validDay(Number(m[1]), Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})\s*[/.\-\s]\s*(\d{4})$/.exec(t)
  if (m) return validDay(Number(m[3]), Number(m[2]), Number(m[1]))
  m = /^(\d{1,2})\s+([^\d\s,]+?)\.?,?\s+(\d{4})$/u.exec(t)
  if (m) {
    const month = monthNames(locale).get((m[2] ?? '').toLocaleLowerCase())
    return month ? validDay(Number(m[3]), month, Number(m[1])) : null
  }
  return null
}
