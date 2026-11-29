// The kit's time field (redesign E02 T7): a text field for a time of day, in place of `<input type="time">`, whose look
// and clock differ by browser and which shows a 12-hour clock to some English browsers. It works as the DatePicker's
// text field does:
//
// - The value is `HH:mm` on a 24-hour clock ("" for none), the form the API takes.
// - Typing is accepted as people write times: `14:30`, `9:05`, `9.05`, `0930`, `9` (on the hour), `2:30 pm`, with
//   Arabic digits too. A whole time is given as soon as it is typed; the field shows it as `HH:mm` when it loses focus
//   or on Enter. Text that is not a time stays, gives "" and says so under the field ("Not a time…"), so a form never
//   takes a wrong time silently.
//
// Pass a `Field`'s props: the label names the field, and the hint and error describe it.
import { useId, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Input } from './input'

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

  return (
    <div data-slot="time-input" className={cn('flex flex-col gap-1', className)}>
      <Input
        {...input}
        value={text}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        placeholder={intl.formatMessage({ id: 'timeInput.placeholder', defaultMessage: 'hh:mm' })}
        aria-describedby={[describedBy, bad ? problemId : undefined].filter(Boolean).join(' ') || undefined}
        aria-invalid={bad || invalid === true || invalid === 'true' ? true : undefined}
        className="w-24 text-start"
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
          onKeyDown?.(e)
        }}
      />
      {bad ? (
        <p id={problemId} className="text-xs font-medium text-destructive group-data-[size=room]/field:text-sm">
          {intl.formatMessage({
            id: 'timeInput.notATime',
            defaultMessage: 'Not a time. Type it like 14:30.',
          })}
        </p>
      ) : null}
    </div>
  )
}
