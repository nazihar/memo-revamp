import { createContext, useContext, useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { FacetView, SearchFacetsView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DateRangePicker } from '@/components/ui/date-range-picker'
import { Dialog } from '@/components/ui/dialog'
import { Field, FieldError } from '@/components/ui/field'
import { formatFormError } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { FACETS, facetLabels, originLabels, sourceLabels, statusLabel, type NameOf } from './search-chips'
import { sm, smv } from './search-messages'
import { ORIGINS, SOURCES, type Origin, type SearchParams, type Source } from './search-params'
import type { FieldErrors } from './search-problems'
import { useFilterDraft, type FilterDraft } from './use-filter-draft'

/** The draft's own mistakes first; else what the server said about the last search. */
function messageOf(filter: FilterDraft, server: FieldErrors) {
  const shown = Object.keys(filter.errors).length > 0 ? filter.errors : server
  return (field: keyof FieldErrors) => shown[field]
}

/**
 * The filters (design §4.1, redrawn 2026-12-15): the Found in, Status, Type and Unit facets with every value and its
 * count (E06-c), each hidden while it offers a single value; then Date, Amount and Origin. Used by the desktop column,
 * where a change searches after a pause, and by the sheet, where Show results does.
 */
export function FilterFields({
  filter,
  facets,
  nameOf,
  server,
}: {
  filter: FilterDraft
  facets?: SearchFacetsView
  nameOf: NameOf
  server: FieldErrors
}) {
  const intl = useIntl()
  const { draft, change } = filter
  const descriptor = messageOf(filter, server)
  const message = (field: keyof FieldErrors) => {
    return formatFormError(intl, descriptor(field))
  }
  return (
    <div className="flex flex-col gap-5">
      {/* A problem with the filters as a whole (too many values), in the kit's look above them. */}
      <FieldError>{message('filters')}</FieldError>
      {(() => {
        const options = facetOptions(facets?.source ?? [], draft.in).filter((o) => isSource(o.value))
        if (options.length < 2 && draft.in.length === 0 && !message('in')) return null
        return (
          <Group legend={intl.formatMessage(sm.facetSource)} error={message('in')}>
            {options.map((o) => {
              const source = o.value as Source
              const label = intl.formatMessage(sourceLabels[source])
              return (
                <CheckRow
                  key={source}
                  checked={draft.in.includes(source)}
                  count={o.count === undefined ? undefined : intl.formatNumber(o.count)}
                  name={
                    o.count === undefined ? undefined : intl.formatMessage(smv.facetOption, { label, count: o.count })
                  }
                  onChange={(on) => {
                    change({ in: on ? [...draft.in, source] : draft.in.filter((s) => s !== source) })
                  }}
                >
                  {label}
                </CheckRow>
              )
            })}
          </Group>
        )
      })()}
      {FACETS.map((facet) => {
        const options = facetOptions(facets?.[facet] ?? [], draft[facet])
        if (options.length < 2 && draft[facet].length === 0 && !message(facet)) return null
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
      <Field label={intl.formatMessage(sm.date)} error={message('from') ?? message('to')}>
        {(p) => (
          <DateRangePicker
            {...p}
            value={{ from: draft.from, to: draft.to }}
            onChange={(range) => {
              change(range)
            }}
          />
        )}
      </Field>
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
 * The filters below 1024 px (design §4.1, E06-D2): a sheet (a tall bottom sheet on phones) with Clear filters and Show
 * results. Nothing searches until Show results; closing it otherwise keeps the search as it was.
 */
export function FilterSheet({
  params,
  facets,
  nameOf,
  server,
  onApply,
  onClose,
}: {
  params: SearchParams
  facets?: SearchFacetsView
  nameOf: NameOf
  server: FieldErrors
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
            {intl.formatMessage(sm.clearFilters)}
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
      <FilterFields filter={filter} facets={facets} nameOf={nameOf} server={server} />
    </Dialog>
  )
}

function isSource(value: string): value is Source {
  return (SOURCES as readonly string[]).includes(value)
}

/** The facet's values with their counts, plus values chosen earlier that no longer match anything (no count). */
function facetOptions(values: FacetView[], chosen: string[]): { value: string; label?: string; count?: number }[] {
  const listed = new Set(values.map((v) => v.value))
  return [...values, ...chosen.filter((c) => !listed.has(c)).map((value) => ({ value }))]
}

/**
 * A group of filters under its legend; its error in the kit's look under it (owner feedback 2026-12-19), which each box
 * in it names (`aria-describedby`) and turns red with (`aria-invalid`, through [GroupError]).
 */
function Group({ legend, error, children }: { legend: string; error?: string; children: ReactNode }) {
  const id = useId()
  return (
    <fieldset
      data-slot="field"
      data-invalid={error ? '' : undefined}
      aria-describedby={error ? id : undefined}
      className="flex min-w-0 flex-col gap-1"
    >
      <legend className="mb-1.5 text-meta font-semibold">{legend}</legend>
      <GroupError.Provider value={error ? id : undefined}>{children}</GroupError.Provider>
      <FieldError id={id}>{error}</FieldError>
    </fieldset>
  )
}

/** The id of the error of the [Group] around a box, while it has one. */
const GroupError = createContext<string | undefined>(undefined)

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
  const errorId = useContext(GroupError)
  return (
    <label className="-mx-1.5 flex min-h-[1.875rem] cursor-pointer items-center gap-2 rounded-md px-1.5 text-meta hover:bg-accent touch:min-h-11">
      <Checkbox
        checked={checked}
        onCheckedChange={onChange}
        aria-label={name}
        aria-describedby={errorId}
        aria-invalid={errorId ? true : undefined}
      />
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {count === undefined ? null : (
        <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </label>
  )
}
