import type { IntlShape } from 'react-intl'

/** The part of the day the greeting names, on the browser's clock: morning before 12:00, afternoon before 18:00. */
export type DayPart = 'morning' | 'afternoon' | 'evening'

export function dayPart(now: Date = new Date()): DayPart {
  const hour = now.getHours()
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
}

/**
 * The name Home greets (design §3.1): the first word of the display name, as there is no given-name field. A first word
 * that ends in "." is a title or an initial ("Md. Abdul Karim"), so the whole name is kept.
 */
export function firstName(displayName: string): string {
  const whole = displayName.trim().replace(/\s+/g, ' ')
  const first = whole.split(' ')[0] ?? ''
  return first.endsWith('.') ? whole : first
}

/**
 * The locale days are written in: English day first ("Tuesday, 17 November 2026"), as the organisation's pages write
 * days (`lib/day.ts`); other languages keep their own order.
 */
function dayLocale(locale: string): string {
  return locale.split('-')[0] === 'en' ? 'en-GB' : locale
}

/** "Tuesday, 17 November 2026": the organisation's [today] (`YYYY-MM-DD`), in the viewer's language. */
export function longDay(intl: IntlShape, today: string): string {
  return new Intl.DateTimeFormat(dayLocale(intl.locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${today}T12:00:00Z`))
}
