import { useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { SimpleSelect } from '@/components/ui/select'
import { isDay, PRESETS, type PeriodSearch, type Preset } from './analytics-params'
import { am } from './messages'

const LABELS = {
  '2y': am.period2y,
  '5y': am.period5y,
  thisYear: am.periodThisYear,
  lastYear: am.periodLastYear,
} satisfies Record<Preset, unknown>

/**
 * The period of every analytics page (design E08 §2.1): the last 12 months by default, presets, or two dates. A choice
 * goes into the address at once, so Back, a reload and a change of language keep it; two dates go when "Show" is
 * pressed, so typing a date does not ask the server on every key. The server refuses more than 10 years; the page says
 * so in words.
 */
export function PeriodPicker({ search, onChange }: { search: PeriodSearch; onChange: (next: PeriodSearch) => void }) {
  const intl = useIntl()
  const dated = !search.period && (search.from !== undefined || search.to !== undefined)
  const [custom, setCustom] = useState(dated)
  const [from, setFrom] = useState(search.from ?? '')
  const [to, setTo] = useState(search.to ?? '')
  const choice = custom ? 'custom' : (search.period ?? '')
  // A fixed list of six periods: a Select (redesign E02 design §5).
  const options = [
    { value: '', label: intl.formatMessage(am.period12m) },
    ...PRESETS.map((p) => ({ value: p, label: intl.formatMessage(LABELS[p]) })),
    { value: 'custom', label: intl.formatMessage(am.periodCustom) },
  ]
  return (
    <form
      noValidate
      aria-label={intl.formatMessage(am.period)}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        onChange({ ...(isDay(from) ? { from } : {}), ...(isDay(to) ? { to } : {}) })
      }}
    >
      <Field label={intl.formatMessage(am.period)} className="min-w-52">
        {(p) => (
          <SimpleSelect
            {...p}
            value={choice}
            options={options}
            onValueChange={(value) => {
              if (value === 'custom') {
                setCustom(true)
                return
              }
              setCustom(false)
              const preset = PRESETS.find((x) => x === value)
              onChange(preset ? { period: preset } : {})
            }}
          />
        )}
      </Field>
      {custom ? (
        <>
          <Field label={intl.formatMessage(am.from)}>
            {(p) => <DatePicker {...p} value={from} onChange={setFrom} />}
          </Field>
          <Field label={intl.formatMessage(am.to)}>{(p) => <DatePicker {...p} value={to} onChange={setTo} />}</Field>
          <Button type="submit">{intl.formatMessage(am.apply)}</Button>
        </>
      ) : null}
    </form>
  )
}
