import { CalendarDays, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { isDay, PRESETS, type PeriodSearch, type Preset } from './analytics-params'
import { am, amv } from './messages'
import { formatDay } from './period'

const LABELS = {
  '2y': am.period2y,
  '5y': am.period5y,
  thisYear: am.periodThisYear,
  lastYear: am.periodLastYear,
} satisfies Record<Preset, unknown>

/** The default period's choice (no `period` in the address: the server's last 12 months). */
const DEFAULT = '12m'
const CUSTOM = 'custom'

/**
 * The period of every analytics page (design E08 §2.1; the CommitteeAnalytics boards, 2026-12-17): a solid button, as
 * a list's sort, since it always has a value ("Period: Last 12 months"; on phones the period alone). It opens the
 * presets as radios: one goes into the address at once and closes. "Choose dates" shows two dates and Show, so typing a
 * date does not ask the server on every key. The server refuses more than 10 years; the page says so in words.
 */
export function PeriodButton({ search, onChange }: { search: PeriodSearch; onChange: (next: PeriodSearch) => void }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const dated = !search.period && (search.from !== undefined || search.to !== undefined)
  const [custom, setCustom] = useState(dated)
  const [from, setFrom] = useState(search.from ?? '')
  const [to, setTo] = useState(search.to ?? '')
  const choice = custom ? CUSTOM : (search.period ?? DEFAULT)
  const options = [
    { value: DEFAULT, label: intl.formatMessage(am.period12m) },
    ...PRESETS.map((p) => ({ value: p, label: intl.formatMessage(LABELS[p]) })),
    { value: CUSTOM, label: intl.formatMessage(am.periodCustom) },
  ]
  const day = (d: string | undefined) => (d ? formatDay(intl, d) : intl.formatMessage(am.periodOpen))
  const words = dated
    ? intl.formatMessage(amv.periodDates, { from: day(search.from), to: day(search.to) })
    : intl.formatMessage(search.period ? LABELS[search.period] : am.period12m)
  const name = intl.formatMessage(am.period)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Closed without Show: the choice goes back to the address's.
        if (!next) setCustom(dated)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className="border-border-strong"
            aria-label={intl.formatMessage(amv.periodNamed, { period: words })}
          />
        }
      >
        <CalendarDays aria-hidden="true" />
        <span className="hidden font-normal text-muted-foreground sm:inline">
          {intl.formatMessage(am.periodPrefix)}
        </span>
        {words}
        <ChevronDown aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={name} className="w-72 gap-3 p-3">
        <RadioGroup
          aria-label={name}
          value={choice}
          onValueChange={(value) => {
            if (value === CUSTOM) {
              setCustom(true)
              return
            }
            setCustom(false)
            const preset = PRESETS.find((p) => p === value)
            onChange(preset ? { period: preset } : {})
            setOpen(false)
          }}
          className="gap-0"
        >
          {options.map((o) => (
            <Label key={o.value} className="min-h-8 font-normal touch:min-h-11">
              <RadioGroupItem value={o.value} />
              {o.label}
            </Label>
          ))}
        </RadioGroup>
        {custom ? (
          <form
            noValidate
            className="flex flex-col gap-3 border-t pt-3"
            onSubmit={(e) => {
              e.preventDefault()
              onChange({ ...(isDay(from) ? { from } : {}), ...(isDay(to) ? { to } : {}) })
              setOpen(false)
            }}
          >
            <Field label={intl.formatMessage(am.from)}>
              {(p) => <DatePicker {...p} value={from} onChange={setFrom} />}
            </Field>
            <Field label={intl.formatMessage(am.to)}>{(p) => <DatePicker {...p} value={to} onChange={setTo} />}</Field>
            <Button type="submit" className="self-start">
              {intl.formatMessage(am.apply)}
            </Button>
          </form>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
