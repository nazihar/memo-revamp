import { useIntl } from 'react-intl'
import { FilterButton } from '@/components/page/FilterButton'
import { DateRangePicker, type DateRange } from '@/components/ui/date-range-picker'
import { Field } from '@/components/ui/field'
import { period } from '@/lib/audit-period'
import { formatIsoDay } from '@/lib/day'

/**
 * The Dates filter of an audit list (owner feedback 2026-12-19: a filter button in place of the labelled field over
 * the table), shared by `/admin/audit` and the platform audit. It always has a period (the list opens on the last
 * seven days), so its button always says the days; Clear in its popover goes back to the page's first period. The
 * period's problem is said under the field, before the server is asked.
 */
export function AuditDates({
  label,
  value,
  onChange,
  onClear,
  error,
}: {
  label: string
  value: DateRange
  onChange: (range: DateRange) => void
  onClear: () => void
  error?: string | undefined
}) {
  const intl = useIntl()
  const days = period(value.from, value.to)
  const words = `${formatIsoDay(intl.locale, days.from)} – ${formatIsoDay(intl.locale, days.to)}`
  return (
    <FilterButton label={label} value={words} onClear={onClear} className="w-80 max-w-[calc(100vw-2rem)]">
      <Field label={label} error={error}>
        {(p) => <DateRangePicker {...p} value={value} onChange={onChange} />}
      </Field>
    </FilterButton>
  )
}
