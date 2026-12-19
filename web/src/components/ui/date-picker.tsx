// The kit's DatePicker (redesign E02 T3, Rules §1 "Dates: Date picker (Popover + Calendar)"): one box (owner feedback,
// 2026-12-19) with the typed day and, inside it at its end, the calendar button that opens the Calendar in a Popover.
// Alt+↓ in the field opens it too. It replaces `<input type="date">`.
//
// - The value is the server's form, `YYYY-MM-DD` ("" for none). The field shows it day, month, year in the page's
//   language ("28 Nov 2026", Rules §7).
// - Typing is accepted (keyboard users, people who know the date): `28/11/2026` (day first, the organisation's order),
//   `28 Nov 2026`, `2026-11-28`, with Arabic digits too. A whole day is given as soon as it is typed (E02 T6c: read only
//   on blur, a date typed and sent with Enter, or with the next field's change in the same moment, was lost to the
//   form's older state); the field shows it the organisation's way when it loses focus or on Enter. Text that is not a
//   day keeps what was typed, gives "" and says so under the field ("Not a date…"), so a form never takes a wrong day
//   silently.
// - `min` / `max` (ISO) only grey out the calendar's days outside them: the form checks the value (Rules §6, no
//   browser checks).
// - The calendar (react-day-picker) loads on first open, so pages that show a date picker do not carry it.
//
// Pass a `Field`'s props: the label names the text field, and the hint and error describe it.
import { CalendarIcon } from 'lucide-react'
import { lazy, Suspense, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useIntl } from 'react-intl'
import { useLocale } from '@/i18n/LocaleProvider'
import { directionOf } from '@/i18n/locales'
import { dateOfIsoDay, formatIsoDay, parseTypedDay } from '@/lib/day'
import { isoDay, orgTodayDate } from '@/lib/org-today'
import { cn } from '@/lib/utils'
import { Input } from './input'
import { pickerBoxClassName, pickerButtonClassName, pickerInputClassName } from './picker-field'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Skeleton } from './skeleton'

const DatePickerCalendar = lazy(() => import('./date-picker-calendar').then((x) => ({ default: x.DatePickerCalendar })))

export function DatePicker({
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
  /** `YYYY-MM-DD`, or "" for no day. */
  value: string
  onChange: (value: string) => void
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
  const problemId = useId()
  const shown = (iso: string) => (iso ? formatIsoDay(intl.locale, iso) : '')
  const [text, setText] = useState(() => shown(value))
  const [bad, setBad] = useState(false)
  const [open, setOpen] = useState(false)
  // The value this field last gave or was given: a new one from outside (a reset, a default) replaces the text.
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setText(shown(value))
    setBad(false)
  }

  const give = (next: string) => {
    setSynced(next)
    if (next !== value) onChange(next)
  }

  const read = () => {
    if (text.trim() === '') {
      setBad(false)
      give('')
      return
    }
    const day = parseTypedDay(text, intl.locale)
    if (day) {
      setBad(false)
      setText(shown(day))
      give(day)
    } else {
      setBad(true)
      give('')
    }
  }

  const choose = (date: Date) => {
    const day = isoDay(date)
    setBad(false)
    setText(shown(day))
    give(day)
    setOpen(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') read()
    // Alt+↓ opens the calendar, as it opens a native select's list.
    if (e.key === 'ArrowDown' && e.altKey && !disabled) {
      e.preventDefault()
      setOpen(true)
    }
  }
  const box = useRef<HTMLDivElement>(null)

  const selected = value ? dateOfIsoDay(value) : undefined
  const minDate = min ? dateOfIsoDay(min) : undefined
  const maxDate = max ? dateOfIsoDay(max) : undefined
  const today = orgTodayDate()
  const month = minDate && minDate > today ? minDate : maxDate && maxDate < today ? maxDate : today

  return (
    <div data-slot="date-picker" className={cn('flex flex-col gap-1', className)}>
      <div ref={box} className={cn(pickerBoxClassName, 'w-40 group-data-[size=room]/field:w-44')}>
        <Input
          id={id}
          value={text}
          disabled={disabled}
          autoComplete="off"
          placeholder={intl.formatMessage({ id: 'datePicker.placeholder', defaultMessage: 'dd/mm/yyyy' })}
          aria-describedby={[describedBy, bad ? problemId : undefined].filter(Boolean).join(' ') || undefined}
          aria-invalid={bad || invalid === true || invalid === 'true' ? true : undefined}
          aria-required={required}
          className={pickerInputClassName}
          onChange={(e) => {
            setText(e.target.value)
            const day = parseTypedDay(e.target.value, intl.locale)
            if (day) {
              setBad(false)
              give(day)
            }
          }}
          onBlur={read}
          onKeyDown={onKeyDown}
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            disabled={disabled}
            render={
              <button
                type="button"
                className={pickerButtonClassName}
                aria-label={intl.formatMessage({ id: 'datePicker.open', defaultMessage: 'Choose a date' })}
              />
            }
          >
            <CalendarIcon aria-hidden="true" />
          </PopoverTrigger>
          {/* The calendar puts focus on the chosen day (or today) itself once it has loaded. */}
          <PopoverContent anchor={box} align="start" initialFocus={false} className="w-auto p-0">
            <Suspense fallback={<Skeleton className="m-2 h-64 w-60" />}>
              <DatePickerCalendar
                language={intl.locale.split('-')[0] ?? 'en'}
                dir={directionOf(locale)}
                selected={selected}
                month={month}
                min={minDate}
                max={maxDate}
                onSelect={choose}
              />
            </Suspense>
          </PopoverContent>
        </Popover>
      </div>
      {bad ? (
        <p id={problemId} className="text-xs font-medium text-destructive">
          {intl.formatMessage({
            id: 'datePicker.notADate',
            defaultMessage: 'Not a date. Type it like 28/11/2026, or choose it in the calendar.',
          })}
        </p>
      ) : null}
    </div>
  )
}
