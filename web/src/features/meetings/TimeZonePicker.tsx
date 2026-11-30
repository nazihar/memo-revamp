import { useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { ComboboxSelect, type ComboboxOption } from '@/components/ui/combobox'
import { mm } from './messages'
import { ORGANISATION_ZONE, searchZones, zoneOptions } from './time'

/**
 * The time-zone picker by city (flow N2): the kit's Combobox (redesign E02 T6c) over the IANA zones the browser knows,
 * searchable in its popup by city, zone name or the zone's long name in the reader's language ("Dhaka", "Asia/Dhaka",
 * "Bangladesh"). The first choice is the organisation's zone. The trigger shows the chosen zone; arrows move, Enter
 * picks, Escape closes and keeps the chosen zone.
 */
export function TimeZonePicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string
  value: string
  onChange: (zone: string) => void
  invalid?: boolean
  describedBy?: string
}) {
  const intl = useIntl()
  const options = useMemo(() => zoneOptions(intl.locale), [intl.locale])
  const [query, setQuery] = useState('')
  const organisation: ComboboxOption = { value: ORGANISATION_ZONE, label: intl.formatMessage(mm.orgZone) }
  const toOption = (o: { zone: string; label: string; detail?: string }): ComboboxOption => ({
    value: o.zone,
    label: o.label,
    ...(o.detail ? { detail: o.detail } : {}),
  })
  const found = options.find((o) => o.zone === value)
  const chosen = value === ORGANISATION_ZONE ? organisation : found ? toOption(found) : { value, label: value }
  const matches: ComboboxOption[] = [
    ...(query.trim() ? [] : [organisation]),
    ...searchZones(options, query).map(toOption),
  ]
  const status = query.trim()
    ? matches.length === 0
      ? intl.formatMessage(mm.zoneNone)
      : undefined
    : intl.formatMessage(mm.zoneSearching)

  return (
    <ComboboxSelect
      id={id}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      value={value}
      selected={chosen}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
        setQuery('')
      }}
      options={matches}
      searchLabel={intl.formatMessage(mm.searchZones)}
      // Zone names ("Asia/Dhaka") read left to right on an Arabic page; each value keeps its own direction.
      dir="auto"
      search={{
        inputValue: query,
        onInputValueChange: setQuery,
        status,
      }}
    />
  )
}
