import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { FacetView, SearchFacetsView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { FACETS, facetLabels, originLabels, sourceLabels, statusLabel, type NameOf } from './search-chips'
import { sm, smv } from './search-messages'
import { ORIGINS, SOURCES, type Origin, type SearchParams } from './search-params'
import type { FieldErrors } from './search-problems'
import { useFilterDraft, type FilterDraft } from './use-filter-draft'

/** The draft's own mistakes first; else what the server said about the last search. */
function messageOf(filter: FilterDraft, server: FieldErrors) {
  const shown = Object.keys(filter.errors).length > 0 ? filter.errors : server
  return (field: keyof FieldErrors) => shown[field]
}

/**
 * The filters (design §4.1): the Status, Type and Unit facets with every value and its count (E06-c), Date, Amount and
 * Origin; Search in too where the query bar has no room for it (the phone sheet). Used by the desktop column, where a
 * change searches after a pause, and by the sheet, where Show results does.
 */
export function FilterFields({
  filter,
  facets,
  nameOf,
  server,
  withSources = false,
}: {
  filter: FilterDraft
  facets?: SearchFacetsView
  nameOf: NameOf
  server: FieldErrors
  withSources?: boolean
}) {
  const intl = useIntl()
  const { draft, change } = filter
  const descriptor = messageOf(filter, server)
  const message = (field: keyof FieldErrors) => {
    const m = descriptor(field)
    return m ? intl.formatMessage(m) : undefined
  }
  const filters = descriptor('filters')
  return (
    <div className="flex flex-col gap-5">
      {filters ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {intl.formatMessage(filters)}
        </p>
      ) : null}
      {withSources ? (
        <Group legend={intl.formatMessage(sm.searchIn)} error={message('in')}>
          {SOURCES.map((source) => (
            <CheckRow
              key={source}
              checked={draft.in.includes(source)}
              onChange={(on) => {
                change({ in: on ? [...draft.in, source] : draft.in.filter((s) => s !== source) })
              }}
            >
              {intl.formatMessage(sourceLabels[source])}
            </CheckRow>
          ))}
        </Group>
      ) : null}
      {FACETS.map((facet) => {
        const options = facetOptions(facets?.[facet] ?? [], draft[facet])
        if (options.length === 0) return null
        return (
          <Group key={facet} legend={intl.formatMessage(facetLabels[facet])} error={message(facet)}>
            {options.map((o) => {
              const label = facet === 'status' ? statusLabel(intl, o.value) : (o.label ?? nameOf(facet, o.value))
              return (
                <CheckRow
                  key={o.value}
                  checked={draft[facet].includes(o.value)}
                  count={o.count === undefined ? undefined : intl.formatNumber(o.count)}
                  name={
                    o.count === undefined ? undefined : intl.formatMessage(smv.facetOption, { label, count: o.count })
                  }
                  onChange={(on) => {
                    change({
                      [facet]: on ? [...draft[facet], o.value] : draft[facet].filter((v) => v !== o.value),
                    })
                  }}
                >
                  {label}
                </CheckRow>
              )
            })}
          </Group>
        )
      })}
      <Group legend={intl.formatMessage(sm.date)}>
        <Field label={intl.formatMessage(sm.from)} error={message('from')}>
          {(p) => (
            <DatePicker
              {...p}
              value={draft.from}
              onChange={(from) => {
                change({ from })
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(sm.to)} error={message('to')}>
          {(p) => (
            <DatePicker
              {...p}
              value={draft.to}
              onChange={(to) => {
                change({ to })
              }}
            />
          )}
        </Field>
      </Group>
      <Group legend={intl.formatMessage(sm.amount)}>
        <div className="grid grid-cols-2 gap-2">
          <Field label={intl.formatMessage(sm.amountMin)} error={message('amountMin')}>
            {(p) => (
              <Input
                {...p}
                type="text"
                name="amountMin"
                inputMode="decimal"
                autoComplete="off"
                className="text-end"
                value={draft.amountMin}
                onChange={(e) => {
                  change({ amountMin: e.target.value })
                }}
              />
            )}
          </Field>
          <Field label={intl.formatMessage(sm.amountMax)} error={message('amountMax')}>
            {(p) => (
              <Input
                {...p}
                type="text"
                name="amountMax"
                inputMode="decimal"
                autoComplete="off"
                className="text-end"
                value={draft.amountMax}
                onChange={(e) => {
                  change({ amountMax: e.target.value })
                }}
              />
            )}
          </Field>
        </div>
      </Group>
      <Group legend={intl.formatMessage(sm.origin)}>
        <RadioGroup
          aria-label={intl.formatMessage(sm.origin)}
          name="origin"
          value={draft.origin}
          onValueChange={(origin: '' | Origin) => {
            change({ origin })
          }}
        >
          {(['', ...ORIGINS] as const).map((origin) => (
            <label key={origin || 'all'} className="flex min-h-8 items-center gap-2 text-sm touch:min-h-11">
              <RadioGroupItem value={origin} />
              {origin ? intl.formatMessage(originLabels[origin]) : intl.formatMessage(sm.originAll)}
            </label>
          ))}
        </RadioGroup>
      </Group>
    </div>
  )
}

/**
 * Search in (Details, Notes, Documents) as pills inside the desktop query bar (design §4.1); at least one stays on. A
 * change searches after the same pause as the filters.
 */
export function SourcePills({ filter, server }: { filter: FilterDraft; server: FieldErrors }) {
  const intl = useIntl()
  const id = useId()
  const { draft, change } = filter
  const error = messageOf(filter, server)('in')
  return (
    <fieldset aria-describedby={error ? id : undefined} className="flex flex-wrap items-center gap-2">
      <legend className="float-start me-1 text-[0.8125rem] text-muted-foreground">
        {intl.formatMessage(sm.searchIn)}
      </legend>
      {SOURCES.map((source) => {
        const on = draft.in.includes(source)
        return (
          <label
            key={source}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[0.8125rem] touch:h-11',
              on ? 'border-border-strong bg-muted text-foreground' : 'bg-background text-muted-foreground',
            )}
          >
            <Checkbox
              checked={on}
              onCheckedChange={(checked) => {
                change({ in: checked ? [...draft.in, source] : draft.in.filter((s) => s !== source) })
              }}
            />
            {intl.formatMessage(sourceLabels[source])}
          </label>
        )
      })}
      {error ? (
        <p id={id} className="basis-full text-xs font-medium text-destructive">
          {intl.formatMessage(error)}
        </p>
      ) : null}
    </fieldset>
  )
}

/**
 * The filters below 1024 px (design §4.1, E06-D2): a sheet (a tall bottom sheet on phones) with Clear and Show results.
 * Nothing searches until Show results; closing it otherwise keeps the search as it was.
 */
export function FilterSheet({
  params,
  facets,
  nameOf,
  server,
  withSources,
  onApply,
  onClose,
}: {
  params: SearchParams
  facets?: SearchFacetsView
  nameOf: NameOf
  server: FieldErrors
  withSources: boolean
  onApply: (next: SearchParams) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const filter = useFilterDraft(params, onApply, false)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(sm.filters)}
      side="end"
      footer={
        <>
          <Button variant="outline" onClick={filter.clear}>
            {intl.formatMessage(sm.clear)}
          </Button>
          <Button
            onClick={() => {
              if (filter.apply()) onClose()
            }}
          >
            {intl.formatMessage(sm.showResults)}
          </Button>
        </>
      }
    >
      <FilterFields filter={filter} facets={facets} nameOf={nameOf} server={server} withSources={withSources} />
    </Dialog>
  )
}

/** The facet's values with their counts, plus values chosen earlier that no longer match anything (no count). */
function facetOptions(values: FacetView[], chosen: string[]): { value: string; label?: string; count?: number }[] {
  const listed = new Set(values.map((v) => v.value))
  return [...values, ...chosen.filter((c) => !listed.has(c)).map((value) => ({ value }))]
}

function Group({ legend, error, children }: { legend: string; error?: string; children: ReactNode }) {
  const id = useId()
  return (
    <fieldset aria-describedby={error ? id : undefined} className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1.5 text-[0.8125rem] font-semibold">{legend}</legend>
      {children}
      {error ? (
        <p id={id} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

/** A checkbox row: the value, and its count at the end (read as "In review (3)"). */
function CheckRow({
  checked,
  count,
  name,
  onChange,
  children,
}: {
  checked: boolean
  count?: string
  name?: string
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="-mx-1.5 flex min-h-[1.875rem] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[0.8125rem] hover:bg-accent touch:min-h-11">
      <Checkbox checked={checked} onCheckedChange={onChange} aria-label={name} />
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {count === undefined ? null : (
        <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </label>
  )
}
