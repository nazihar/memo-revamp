// The kit's time field (redesign E02 T7): a text field for a time of day, in place of `<input type="time">`, whose look
// and clock differ by browser and which shows a 12-hour clock to some English browsers. It is one box like the
// DatePicker's (owner feedback, 2026-12-19): the typed time and, inside the box at its end, a clock button that opens a
// list of times every 15 minutes, scrolled to the nearest; Alt+↓ in the field opens it too. It works as the
// DatePicker's text field does:
//
// - The value is `HH:mm` on a 24-hour clock ("" for none), the form the API takes.
// - Typing is accepted as people write times: `14:30`, `9:05`, `9.05`, `0930`, `9` (on the hour), `2:30 pm`, with
//   Arabic digits too. A whole time is given as soon as it is typed; the field shows it as `HH:mm` when it loses focus
//   or on Enter. Text that is not a time stays, gives "" and says so under the field ("Not a time…"), so a form never
//   takes a wrong time silently.
//
// Pass a `Field`'s props: the label names the field, and the hint and error describe it.
import { Clock } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Input } from './input'
import { pickerBoxClassName, pickerButtonClassName, pickerInputClassName } from './picker-field'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

/** Arabic-Indic and Persian digits as Latin ones. */
function latinDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

/** The 12-hour clock's words, and whether each is after noon (English and Arabic). */
const HALVES: readonly (readonly [string, boolean])[] = [
  ['am', false],
  ['pm', true],
  ['ص', false],
  ['م', true],
]

/** A typed time as `HH:mm`, or null when it is not one. */
export function parseTypedTime(text: string): string | null {
  // "a.m." is "am"; "9.05" is "905", read as 9:05.
  let t = latinDigits(text).trim().toLowerCase().replaceAll('.', '')
  let pm: boolean | undefined
  for (const [word, after] of HALVES) {
    if (t.endsWith(word)) {
      pm = after
      t = t.slice(0, -word.length).trim()
      break
    }
  }
  // An hour and minutes ("14:30", "0930"), or an hour alone ("9").
  const m = /^(\d\d?)[:h ]?(\d\d)$/.exec(t) ?? /^(\d\d?)$/.exec(t)
  if (!m) return null
  let hour = Number(m[1])
  const minute = m[2] === undefined ? 0 : Number(m[2])
  if (pm !== undefined) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (pm ? 12 : 0)
  }
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/** The list's times: every 15 minutes of the day. */
const TIMES = Array.from(
  { length: 96 },
  (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`,
)

/** The listed time nearest [value] (09:00 for none): where the list opens. */
function nearestIndex(value: string): number {
  const m = /^(\d\d):(\d\d)$/.exec(value)
  if (!m) return 36
  return Math.min(95, Math.round((Number(m[1]) * 60 + Number(m[2])) / 15))
}

/** Scrolls [option] into the list's view (jsdom, where the unit tests run, has no scrollIntoView). */
function reveal(option: HTMLElement | undefined, block: ScrollLogicalPosition) {
  if (option && 'scrollIntoView' in option) option.scrollIntoView({ block })
}

/**
 * The list of times (a listbox): ↑ ↓ move by 15 minutes, Page Up and Page Down by an hour, Home and End to the ends,
 * Enter or Space chooses. It opens on the chosen time, or the nearest one, focused and in view.
 */
function TimeList({ value, label, onChoose }: { value: string; label: string; onChoose: (time: string) => void }) {
  const [active, setActive] = useState(() => nearestIndex(value))
  const list = useRef<HTMLDivElement>(null)
  const focus = (i: number) => {
    const next = Math.max(0, Math.min(TIMES.length - 1, i))
    setActive(next)
    const option = list.current?.children[next] as HTMLElement | undefined
    option?.focus({ preventScroll: true })
    reveal(option, 'nearest')
  }
  useEffect(() => {
    const option = list.current?.children[active] as HTMLElement | undefined
    reveal(option, 'center')
    option?.focus({ preventScroll: true })
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 }
    if (e.key in moves) focus(active + (moves[e.key] ?? 0))
    else if (e.key === 'Home') focus(0)
    else if (e.key === 'End') focus(TIMES.length - 1)
    else if (e.key === 'Enter' || e.key === ' ') onChoose(TIMES[active] ?? '')
    else return
    e.preventDefault()
  }
  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      className="flex max-h-60 flex-col overflow-y-auto p-1"
      onKeyDown={onKeyDown}
    >
      {TIMES.map((time, i) => (
        <div
          key={time}
          role="option"
          aria-selected={time === value}
          tabIndex={i === active ? 0 : -1}
          dir="ltr"
          className="cursor-pointer rounded-sm px-3 py-1.5 text-center text-sm tabular-nums hover:bg-accent focus-visible:outline-offset-[-2px] aria-selected:bg-accent aria-selected:font-semibold touch:py-2.5 touch:text-base"
          onClick={() => {
            onChoose(time)
          }}
        >
          {time}
        </div>
      ))}
    </div>
  )
}

type TimeInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'children'> & {
  /** `HH:mm`, or "" for none. */
  value: string
  onChange: (value: string) => void
}

export function TimeInput({
  value,
  onChange,
  onBlur,
  onKeyDown,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...input
}: TimeInputProps) {
  const intl = useIntl()
  const problemId = useId()
  const [text, setText] = useState(value)
  const [bad, setBad] = useState(false)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // The value this field last gave or was given: a new one from outside (a reset, a default) replaces the text.
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setText(value)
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
    const time = parseTypedTime(text)
    if (time) {
      setBad(false)
      setText(time)
      give(time)
    } else {
      setBad(true)
      give('')
    }
  }

  const choose = (time: string) => {
    setBad(false)
    setText(time)
    give(time)
    setOpen(false)
  }

  const listLabel = intl.formatMessage({ id: 'timeInput.list', defaultMessage: 'Times' })
  return (
    <div data-slot="time-input" className={cn('flex flex-col gap-1', className)}>
      <div ref={box} className={cn(pickerBoxClassName, 'w-28 group-data-[size=room]/field:w-32')}>
        <Input
          {...input}
          value={text}
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          placeholder={intl.formatMessage({ id: 'timeInput.placeholder', defaultMessage: 'hh:mm' })}
          aria-describedby={[describedBy, bad ? problemId : undefined].filter(Boolean).join(' ') || undefined}
          aria-invalid={bad || invalid === true || invalid === 'true' ? true : undefined}
          className={cn('text-start', pickerInputClassName)}
          onChange={(e) => {
            setText(e.target.value)
            const time = parseTypedTime(e.target.value)
            if (time) {
              setBad(false)
              give(time)
            }
          }}
          onBlur={(e) => {
            read()
            onBlur?.(e)
          }}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') read()
            // Alt+↓ opens the list, as it opens a native select's.
            if (e.key === 'ArrowDown' && e.altKey && !input.disabled) {
              e.preventDefault()
              setOpen(true)
            }
            onKeyDown?.(e)
          }}
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            disabled={input.disabled}
            render={
              <button
                type="button"
                className={pickerButtonClassName}
                aria-label={intl.formatMessage({ id: 'timeInput.open', defaultMessage: 'Choose a time' })}
              />
            }
          >
            <Clock aria-hidden="true" />
          </PopoverTrigger>
          {/* The list puts focus on the chosen time, or the nearest, itself. */}
          <PopoverContent anchor={box} align="start" initialFocus={false} className="w-28 p-0">
            <TimeList value={value} label={listLabel} onChoose={choose} />
          </PopoverContent>
        </Popover>
      </div>
      {bad ? (
        <p id={problemId} className="text-xs font-medium text-destructive group-data-[size=room]/field:text-sm">
          {intl.formatMessage({
            id: 'timeInput.notATime',
            defaultMessage: 'Not a time. Type it like 14:30, or choose it in the list.',
          })}
        </p>
      ) : null}
    </div>
  )
}
