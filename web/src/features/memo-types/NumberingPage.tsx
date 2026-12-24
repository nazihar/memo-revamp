import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Hash, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import {
  getNumberRegisterInfiniteOptions,
  listNumberSeriesOptions,
  listNumberSeriesQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { startNumberCounter } from '@/api/generated/sdk.gen'
import type { NumberCounterView, NumberSeriesView, RegisterEntry } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { statusLabels } from '@/features/memo/memo-messages'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { humanised } from '@/lib/humanised'
import { newIdempotencyKey } from '@/lib/idempotency'

const m = defineMessages({
  title: { id: 'memoNumbering.title', defaultMessage: 'Memo numbering' },
  lead: {
    id: 'memoNumbering.lead',
    defaultMessage:
      'Every number given, in order, by series and period. Numbers are never reused: those of withdrawn or cancelled memos are void.',
  },
  period: { id: 'memoNumbering.period', defaultMessage: 'Period' },
  unit: { id: 'memoNumbering.unit', defaultMessage: 'Unit' },
  last: { id: 'memoNumbering.last', defaultMessage: 'Last number' },
  started: { id: 'memoNumbering.started', defaultMessage: 'Started by an administrator' },
  open: { id: 'memoNumbering.open', defaultMessage: 'Register' },
  showing: { id: 'memoNumbering.showing', defaultMessage: 'Showing' },
  none: { id: 'memoNumbering.none', defaultMessage: 'No numbers given yet.' },
  noneLead: {
    id: 'memoNumbering.none.lead',
    defaultMessage: 'Each period’s counter appears here once the first number is given.',
  },
  registerEmpty: { id: 'memoNumbering.register.none', defaultMessage: 'No numbers in this register yet.' },
  registerEmptyLead: {
    id: 'memoNumbering.register.none.lead',
    defaultMessage: 'Each number given in this period appears here, in order.',
  },
  noSeries: { id: 'memoNumbering.noSeries', defaultMessage: 'No numbering series yet.' },
  noSeriesLead: {
    id: 'memoNumbering.noSeries.lead',
    defaultMessage: 'A memo type that numbers its memos starts a series when it is published.',
  },
  number: { id: 'memoNumbering.number', defaultMessage: 'Number' },
  memo: { id: 'memoNumbering.memo', defaultMessage: 'Memo' },
  status: { id: 'memoNumbering.status', defaultMessage: 'Status' },
  void: { id: 'memoNumbering.void', defaultMessage: 'Void' },
  hidden: { id: 'memoNumbering.hidden', defaultMessage: 'Not visible to you' },
  complete: { id: 'memoNumbering.complete', defaultMessage: 'Complete: every number up to the last has its memo.' },
  pick: { id: 'memoNumbering.pick', defaultMessage: 'Choose a counter’s Register to see its numbers.' },
  perUnit: { id: 'memoNumbering.countPer.unit', defaultMessage: 'Counted per unit' },
  perSeries: { id: 'memoNumbering.countPer.series', defaultMessage: 'One counter for the whole organisation' },
  NEVER: { id: 'memoNumbering.reset.never', defaultMessage: 'never starts again' },
  YEARLY: { id: 'memoNumbering.reset.yearly', defaultMessage: 'starts again each calendar year' },
  FINANCIAL_YEAR: { id: 'memoNumbering.reset.financialYear', defaultMessage: 'starts again each financial year' },
  start: { id: 'memoNumbering.start', defaultMessage: 'Set a starting number' },
  startLead: {
    id: 'memoNumbering.startLead',
    defaultMessage:
      'To continue an existing paper or legacy series: the first number this counter gives. Possible only before it gives any.',
  },
  startPeriod: { id: 'memoNumbering.startPeriod.label', defaultMessage: 'Period' },
  startPeriodHint: { id: 'memoNumbering.startPeriod.hint', defaultMessage: 'For example 2026 or FY2026-27.' },
  startUnit: { id: 'memoNumbering.startUnit', defaultMessage: 'Unit' },
  startUnitHint: { id: 'memoNumbering.startUnit.hint', defaultMessage: 'This series keeps a counter for each unit.' },
  startNext: { id: 'memoNumbering.startNext', defaultMessage: 'First number' },
  wholeNumber: { id: 'memoNumbering.wholeNumber', defaultMessage: 'Must be a whole number, 1 or more.' },
  save: { id: 'memoNumbering.save', defaultMessage: 'Set' },
  cancel: { id: 'memoNumbering.cancel', defaultMessage: 'Cancel' },
  saved: { id: 'memoNumbering.saved', defaultMessage: 'Saved.' },
  failed: { id: 'memoNumbering.failed', defaultMessage: 'That did not work. Try again.' },
  ALREADY_STARTED: {
    id: 'memoNumbering.refused.alreadyStarted',
    defaultMessage: 'This counter has given numbers already; its first number cannot be set.',
  },
  caption: { id: 'memoNumbering.caption', defaultMessage: 'Counters of the series' },
  registerCaption: { id: 'memoNumbering.registerCaption', defaultMessage: 'Numbers in order' },
})

const NONE = '—'

/** A series in words: named after the memo types that number in it, or after itself when none does now. */
function seriesName(intl: IntlShape, series: NumberSeriesView): string {
  const types = series.types.map((t) => t.name)
  return intl.formatMessage(mv.numbersOf, {
    types: types.length > 0 ? intl.formatList(types, { type: 'conjunction' }) : humanised(series.series),
  })
}

const mv = defineMessages<{
  numbersOf: { types: string }
  missing: { count: number; first: string }
  registerOf: { series: string; period: string }
  registerOfUnit: { series: string; period: string; unit: string }
  startFor: { series: string }
  how: { per: string; reset: string }
}>({
  numbersOf: { id: 'memoNumbering.numbersOf', defaultMessage: '{types} numbers' },
  registerOf: { id: 'memoNumbering.registerOf', defaultMessage: 'Register of {series} · {period}' },
  registerOfUnit: { id: 'memoNumbering.registerOfUnit', defaultMessage: 'Register of {series} · {period} · {unit}' },
  missing: {
    id: 'memoNumbering.missing',
    defaultMessage: '{count, plural, one {# number has} other {# numbers have}} no memo: {first}',
  },
  startFor: { id: 'memoNumbering.startFor', defaultMessage: 'Set a starting number for {series}' },
  how: { id: 'memoNumbering.how', defaultMessage: '{per}; the count {reset}.' },
})

interface Shown {
  series: string
  name: string
  counter: NumberCounterView
}

const counterKey = (c: NumberCounterView) => `${c.period}|${c.scope}`

/**
 * `/admin/memo-numbering` (redesign E07 T6, design §4.4; board `MemoNumbering`; ADR-0044): the series, each with the
 * types numbering in it, whether it counts per unit and when it starts again, and its counters; after them the
 * register of the first counter, loaded with the page (one column: a register table and a counters table side by side
 * would each be narrower than a table's 40rem at 1280 px and scroll sideways; choosing a counter's Register moves focus
 * to the register), whose rows link to their memos and whose missing numbers are
 * written as the memos show them (E07-a). A starting number for a counter not used yet (`memo.types.approve`, after a
 * step-up) asks for a unit only for a series counted per unit (X10).
 */
export function NumberingPage() {
  const intl = useIntl()
  const access = useMyAccess()
  const series = useQuery(listNumberSeriesOptions())
  const [chosen, setChosen] = useState<Shown>()
  const [starting, setStarting] = useState<NumberSeriesView>()
  const approve = holds(access.data, PERMISSION.memoTypesApprove)

  if (series.isPending) return <LoadingState />
  if (series.isError) return <ErrorState error={series.error} onRetry={() => void series.refetch()} />

  const first = series.data.find((s) => s.counters.length > 0)
  const shown: Shown | undefined =
    chosen ??
    (first?.counters[0]
      ? { series: first.series, name: seriesName(intl, first), counter: first.counters[0] }
      : undefined)

  return (
    <section aria-labelledby="numbering-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="numbering-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
      />
      {series.data.length === 0 ? (
        <EmptyState title={intl.formatMessage(m.noSeries)} description={intl.formatMessage(m.noSeriesLead)} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-3">
            {series.data.map((s) => (
              <SeriesCard
                key={s.series}
                series={s}
                shown={shown?.series === s.series ? counterKey(shown.counter) : undefined}
                onShow={(counter) => {
                  setChosen({ series: s.series, name: seriesName(intl, s), counter })
                }}
                onStart={
                  approve
                    ? () => {
                        setStarting(s)
                      }
                    : undefined
                }
              />
            ))}
          </div>
          {shown ? (
            <Register key={`${shown.series}|${counterKey(shown.counter)}`} {...shown} focus={chosen !== undefined} />
          ) : (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(m.pick)}</p>
          )}
        </div>
      )}
      {starting ? (
        <StartDialog
          series={starting}
          onClose={() => {
            setStarting(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

function SeriesCard({
  series,
  shown,
  onShow,
  onStart,
}: {
  series: NumberSeriesView
  shown: string | undefined
  onShow: (counter: NumberCounterView) => void
  onStart: (() => void) | undefined
}) {
  const intl = useIntl()
  const perUnit = series.countPer === 'UNIT'
  const columns: DataTableColumn<NumberCounterView>[] = [
    { id: 'period', phone: 'title', header: intl.formatMessage(m.period), cell: ({ row }) => row.original.period },
    {
      id: 'unit',
      phone: 'meta',
      header: intl.formatMessage(m.unit),
      cell: ({ row }) => row.original.scopeName ?? NONE,
    },
    {
      id: 'last',
      phone: 'meta',
      phoneLabel: true,
      header: intl.formatMessage(m.last),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-mono text-xs">
            {row.original.lastNumber}
          </span>
          {row.original.startedByAdmin ? <Badge tone="neutral">{intl.formatMessage(m.started)}</Badge> : null}
        </span>
      ),
    },
    {
      id: 'open',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.open)}</span>,
      cell: ({ row }) => {
        const on = shown === counterKey(row.original)
        return (
          <RowActions>
            <Button
              variant={on ? 'default' : 'outline'}
              size="sm"
              aria-pressed={on}
              data-row-open=""
              onClick={() => {
                onShow(row.original)
              }}
            >
              {intl.formatMessage(on ? m.showing : m.open)}
            </Button>
          </RowActions>
        )
      },
    },
  ]
  const how =
    series.countPer && series.reset
      ? intl.formatMessage(mv.how, {
          per: intl.formatMessage(perUnit ? m.perUnit : m.perSeries),
          reset: intl.formatMessage(m[series.reset]),
        })
      : undefined

  return (
    <Card role="region" aria-labelledby={`series-${series.series}`} size="sm" className="pb-0">
      <CardHeader>
        <CardTitle as="h2" id={`series-${series.series}`}>
          {seriesName(intl, series)}
        </CardTitle>
        {how ? <CardDescription>{how}</CardDescription> : null}
        {onStart ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(mv.startFor, { series: seriesName(intl, series) })}
              onClick={onStart}
            >
              {intl.formatMessage(m.start)}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        {series.counters.length ? (
          <DataTable
            caption={intl.formatMessage(m.caption)}
            columns={columns}
            rows={series.counters}
            getRowId={counterKey}
            rowState={(row) => (shown === counterKey(row) ? 'selected' : undefined)}
          />
        ) : (
          <EmptyState icon={Hash} title={intl.formatMessage(m.none)} description={intl.formatMessage(m.noneLead)} />
        )}
      </CardContent>
    </Card>
  )
}

function Register({ series, name, counter, focus }: Shown & { focus: boolean }) {
  const intl = useIntl()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // Chosen with a counter's Register button: the register it opened is where the reader goes next.
    if (focus) heading.current?.focus()
  }, [focus])
  const register = useShowMore(
    (limit) =>
      getNumberRegisterInfiniteOptions({
        path: { series },
        query: { period: counter.period, scope: counter.scope, limit },
      }),
    (page) => ({ items: page.entries, next: page.next }),
  )
  const columns: DataTableColumn<RegisterEntry>[] = [
    {
      id: 'number',
      phone: 'title',
      header: intl.formatMessage(m.number),
      cell: ({ row }) => (
        <span dir="ltr" className="font-mono text-xs">
          {row.original.number}
        </span>
      ),
    },
    {
      id: 'memo',
      phone: 'meta',
      header: intl.formatMessage(m.memo),
      cell: ({ row }) =>
        row.original.subject ? (
          <Link
            to="/memos/$memoId"
            params={{ memoId: row.original.memoId }}
            className="underline-offset-4 hover:underline"
          >
            {row.original.subject}
          </Link>
        ) : (
          <span className="text-muted-foreground italic">{intl.formatMessage(m.hidden)}</span>
        ),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(m.status),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          {intl.formatMessage(statusLabels[row.original.status])}
          {row.original.void ? <Badge tone="danger">{intl.formatMessage(m.void)}</Badge> : null}
        </span>
      ),
    },
  ]
  const data = register.query.data?.pages.at(-1)
  const missing = data ? (data.missingFormatted.length ? data.missingFormatted : data.missing.map(String)) : []
  return (
    <section aria-labelledby="register-title" className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4">
      <h2 ref={heading} id="register-title" tabIndex={-1} className="text-base font-semibold outline-none">
        {counter.scopeName
          ? intl.formatMessage(mv.registerOfUnit, { series: name, period: counter.period, unit: counter.scopeName })
          : intl.formatMessage(mv.registerOf, { series: name, period: counter.period })}
      </h2>
      <div role="status">
        {!data ? null : data.missingCount === 0 ? (
          <p className="text-sm text-status-ok-fg">{intl.formatMessage(m.complete)}</p>
        ) : (
          <Alert variant="destructive" role={undefined}>
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>
              <span dir="auto">
                {intl.formatMessage(mv.missing, { count: data.missingCount, first: missing.join(', ') })}
              </span>
            </AlertDescription>
          </Alert>
        )}
      </div>
      <DataTable
        caption={intl.formatMessage(m.registerCaption)}
        columns={columns}
        getRowId={(row) => String(row.sequence)}
        empty={
          <EmptyState
            icon={Hash}
            title={intl.formatMessage(m.registerEmpty)}
            description={intl.formatMessage(m.registerEmptyLead)}
          />
        }
        {...register.table}
      />
    </section>
  )
}

function StartDialog({ series, onClose }: { series: NumberSeriesView; onClose: () => void }) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const queryClient = useQueryClient()
  const [key] = useState(() => newIdempotencyKey())
  const perUnit = series.countPer === 'UNIT'
  const form = useAppForm({
    defaultValues: { period: '', unit: undefined as Picked | undefined, next: '' },
  })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(mv.startFor, { series: seriesName(intl, series) })}
      description={intl.formatMessage(m.startLead)}
      submitLabel={intl.formatMessage(m.save)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.saved)}
      problemMessage={(problem) => {
        // A refusal stays in the dialog (Rules §6): on its field when the server names one, else in the "Not done" alert.
        const p = isProblem(problem) ? problem : undefined
        if (p?.errors?.length) return { fields: Object.fromEntries(p.errors.map((e) => [e.field, e.message])) }
        return intl.formatMessage(p?.reason === 'ALREADY_STARTED' ? m.ALREADY_STARTED : m.failed)
      }}
      onSubmit={async (value) => {
        await withStepUp(() =>
          startNumberCounter({
            path: { series: series.series },
            headers: { 'Idempotency-Key': key },
            body: {
              period: value.period.trim(),
              scope: perUnit ? (value.unit?.id ?? '') : '',
              next: Number.parseInt(value.next, 10),
            },
            throwOnError: true,
          }),
        )
        await queryClient.invalidateQueries({ queryKey: listNumberSeriesQueryKey() })
      }}
      onClose={onClose}
    >
      <form.AppField name="period" validators={{ onDynamic: required }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.startPeriod)}
            hint={intl.formatMessage(m.startPeriodHint)}
            required
            autoComplete="off"
            dir="ltr"
          />
        )}
      </form.AppField>
      {perUnit ? (
        <form.AppField name="unit" validators={{ onDynamic: required }}>
          {(field) => (
            <field.CustomField
              label={intl.formatMessage(m.startUnit)}
              hint={intl.formatMessage(m.startUnitHint)}
              required
            >
              {(p) => (
                <PeoplePicker
                  id={p.id}
                  describedBy={p['aria-describedby']}
                  invalid={p['aria-invalid']}
                  kind="unit"
                  value={field.state.value}
                  onChange={(picked) => {
                    field.handleChange(picked)
                    field.handleBlur()
                  }}
                />
              )}
            </field.CustomField>
          )}
        </form.AppField>
      ) : null}
      <form.AppField
        name="next"
        validators={{
          onDynamic: ({ value }) => required({ value }) ?? (/^\s*[1-9]\d*\s*$/.test(value) ? undefined : m.wholeNumber),
        }}
      >
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.startNext)}
            required
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            controlClassName="w-32"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
