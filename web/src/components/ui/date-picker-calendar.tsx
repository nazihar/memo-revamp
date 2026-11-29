// The date picker's calendar with its locale (redesign E02 T3), in a module of its own so that react-day-picker and
// the date-fns locales load only when someone opens a calendar (`./date-picker` imports it lazily).
import { ar } from 'react-day-picker/locale/ar'
import { enGB } from 'react-day-picker/locale/en-GB'
import { useEffect, useRef } from 'react'
import { Calendar } from './calendar'

export function DatePickerCalendar({
  language,
  dir,
  selected,
  month,
  min,
  max,
  onSelect,
}: {
  /** The page's language: Arabic, or English (day first, weeks from Monday) for every other. */
  language: string
  dir: 'ltr' | 'rtl'
  selected?: Date
  /** The month shown first when nothing is chosen. */
  month: Date
  min?: Date
  max?: Date
  onSelect: (date: Date) => void
}) {
  // Focus goes to the chosen day, or today, once the calendar is there (it loads after the popover has opened).
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    root.current?.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')?.focus()
  }, [])
  const disabled = [...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : [])]
  return (
    <div ref={root}>
      <Calendar
        mode="single"
        required
        selected={selected}
        defaultMonth={selected ?? month}
        startMonth={min}
        endMonth={max}
        disabled={disabled}
        onSelect={onSelect}
        locale={language === 'ar' ? ar : enGB}
        dir={dir}
      />
    </div>
  )
}
