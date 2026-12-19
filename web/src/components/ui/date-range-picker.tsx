// The kit's date range field (owner feedback, 2026-12-19): one box for a period, "12 Dec 2026 – 19 Dec 2026", in place
// of a From and a To date picker side by side. The calendar button inside the box (or Alt+↓ in the field) opens two
// months (one on a phone): the first day pressed starts the period, the second ends it and closes the calendar. It is
// for filters; a form whose start and end have rules of their own keeps two DatePickers.
//
// - The value is `{ from, to }`, each `YYYY-MM-DD` or "" (an open end), the form the pages' filters already keep.
// - Typing is accepted as with the DatePicker, the two days apart with a dash or "to": `1/12/2026 – 19/12/2026`,
//   `1 Dec 2026 to 19 Dec 2026`; one day alone is a period of that day; "1/12/2026 –" leaves the end open. A whole
//   period is given as soon as it is typed; text that is not one says so under the field and gives an empty period.
// - `min` / `max` (ISO) grey out the calendar's days outside them; the page checks the value.
// - The calendar loads on first open, like the DatePicker's.
//
// Pass a `Field`'s props: the label names the field, and the hint and error describe it.
import { CalendarIcon } from 'lucide-react'
import { lazy, Suspense, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useIntl } from 'react-intl'
import { useLocale } from '@/i18n/LocaleProvider'
import { directionOf } from '@/i18n/locales'
import { dateOfIsoDay, formatIsoDay, parseTypedDay } from '@/lib/day'
import { isoDay, orgTodayDate } from '@/lib/org-today'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { Input } from './input'
import { pickerBoxClassName, pickerButtonClassName, pickerInputClassName } from './picker-field'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Skeleton } from './skeleton'

const DateRangeCalendar = lazy(() => import('./date-picker-calendar').then((x) => ({ default: x.DateRangeCalendar })))

export interface DateRange {
  /** `YYYY-MM-DD`, or "" for an open start. */
  from: string
  /** `YYYY-MM-DD`, or "" for an open end. */
  to: string
}

const NONE: DateRange = { from: '', to: '' }

/** A typed period, or null when the text is not one. */
export function parseTypedRange(text: string, locale: string): DateRange | null {
  const t = text.trim()
  if (t === '') return NONE
  const parts = t.split(/\s*[–—]\s*|\s+-\s+|\s+to\s+|\s+إلى\s+/i)
  if (parts.length === 1) {
    const day = parseTypedDay(t, locale)
    return day ? { from: day, to: day } : null
  }
  if (parts.length !== 2) return null
  const [a = '', b = ''] = parts.map((p) => p.trim())
  const from = a === '' ? '' : parseTypedDay(a, locale)
  const to = b === '' ? '' : parseTypedDay(b, locale)
  if (from === null || to === null || (from === '' && to === '')) return null
  return from && to && from > to ? { from: to, to: from } : { from, to }
}

/** A period as the field shows it: "12 Dec 2026 – 19 Dec 2026", "12 Dec 2026 –", "– 19 Dec 2026" or "". */
function formatRange(locale: string, { from, to }: DateRange): string {
  if (!from && !to) return ''
  return [from ? formatIsoDay(locale, from) : '', to ? formatIsoDay(locale, to) : ''].join(' – ').trim()
}

export function DateRangePicker({
  id,
  value,
  onChange,
  min,
  max,
  disabled,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  'aria-required': required,
}: {
  id?: string
  value: DateRange
  onChange: (value: DateRange) => void
  min?: string
  max?: string
  disabled?: boolean
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-required'?: boolean | 'true' | 'false'
}) {
  const intl = useIntl()
  const { locale } = useLocale()
  const phone = usePhone()
  const problemId = useId()
  const shown = (range: DateRange) => formatRange(intl.locale, range)
  const [text, setText] = useState(() => shown(value))
  const [bad, setBad] = useState(false)
  const [open, setOpen] = useState(false)
  // The first day pressed in the calendar, until the second ends the period.
  const [start, setStart] = useState<Date | undefined>()
  // The value this field last gave or was given: a new one from outside (a reset, a default) replaces the text.
  const [synced, setSynced] = useState(value)
  if (value.from !== synced.from || value.to !== synced.to) {
    setSynced(value)
    setText(shown(value))
    setBad(false)
  }

  const give = (next: DateRange) => {
    setSynced(next)
    if (next.from !== value.from || next.to !== value.to) onChange(next)
  }

  const read = () => {
    const range = parseTypedRange(text, intl.locale)
    if (range) {
      setBad(false)
      setText(shown(range))
      give(range)
    } else {
      setBad(true)
      give(NONE)
    }
  }

  const press = (day: Date) => {
    if (!start) {
      setStart(day)
      return
    }
    const [a, b] = day < start ? [day, start] : [start, day]
    const range = { from: isoDay(a), to: isoDay(b) }
    setStart(undefined)
    setBad(false)
    setText(shown(range))
    give(range)
    setOpen(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') read()
    if (e.key === 'ArrowDown' && e.altKey && !disabled) {
      e.preventDefault()
      setOpen(true)
    }
  }
  const box = useRef<HTMLDivElement>(null)

  const minDate = min ? dateOfIsoDay(min) : undefined
  const maxDate = max ? dateOfIsoDay(max) : undefined
  const today = orgTodayDate()
  const month = minDate && minDate > today ? minDate : maxDate && maxDate < today ? maxDate : today
  const selected = start
    ? { from: start }
    : {
        ...(value.from ? { from: dateOfIsoDay(value.from) } : {}),
        ...(value.to ? { to: dateOfIsoDay(value.to) } : {}),
      }
  // Two months end on the period's last (or today's month): a filter's period is mostly in the past. One month on a
  // phone: the period's first.
  const last = selected.to ?? selected.from ?? month
  const first = phone ? (selected.from ?? month) : new Date(last.getFullYear(), last.getMonth() - 1, 1)

  return (
    <div data-slot="date-range-picker" className={cn('flex flex-col gap-1', className)}>
      <div ref={box} className={cn(pickerBoxClassName, 'w-64 max-w-full group-data-[size=room]/field:w-72')}>
        <Input
          id={id}
          value={text}
          disabled={disabled}
          autoComplete="off"
          placeholder={intl.formatMessage({ id: 'dateRange.placeholder', defaultMessage: 'dd/mm/yyyy – dd/mm/yyyy' })}
          aria-describedby={[describedBy, bad ? problemId : undefined].filter(Boolean).join(' ') || undefined}
          aria-invalid={bad || invalid === true || invalid === 'true' ? true : undefined}
          aria-required={required}
          className={pickerInputClassName}
          onChange={(e) => {
            setText(e.target.value)
            const range = parseTypedRange(e.target.value, intl.locale)
            // Given at once only when both ends are typed: "1/12/2026" alone may be the start of more.
            if (range?.from && range.to && /[–—]|\s-\s|\sto\s|\sإلى\s/i.test(e.target.value)) {
              setBad(false)
              give(range)
            }
          }}
          onBlur={read}
          onKeyDown={onKeyDown}
        />
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            if (!next) setStart(undefined)
          }}
        >
          <PopoverTrigger
            disabled={disabled}
            render={
              <button
                type="button"
                className={pickerButtonClassName}
                aria-label={intl.formatMessage({ id: 'dateRange.open', defaultMessage: 'Choose the dates' })}
              />
            }
          >
            <CalendarIcon aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent anchor={box} align="start" initialFocus={false} className="w-auto p-0">
            <Suspense fallback={<Skeleton className="m-2 h-64 w-60" />}>
              <DateRangeCalendar
                language={intl.locale.split('-')[0] ?? 'en'}
                dir={directionOf(locale)}
                selected={selected}
                month={first}
                min={minDate}
                max={maxDate}
                months={phone ? 1 : 2}
                onSelect={(_, day) => {
                  press(day)
                }}
              />
            </Suspense>
            <p className="border-t px-3 py-2 text-xs text-muted-foreground" aria-live="polite">
              {start
                ? intl.formatMessage({ id: 'dateRange.pickEnd', defaultMessage: 'Now choose the last day.' })
                : intl.formatMessage({
                    id: 'dateRange.pickStart',
                    defaultMessage: 'Choose the first day, then the last.',
                  })}
            </p>
          </PopoverContent>
        </Popover>
      </div>
      {bad ? (
        <p id={problemId} className="text-xs font-medium text-destructive">
          {intl.formatMessage({
            id: 'dateRange.notARange',
            defaultMessage: 'Not a period. Type it like 1/12/2026 – 19/12/2026, or choose it in the calendar.',
          })}
        </p>
      ) : null}
    </div>
  )
}
