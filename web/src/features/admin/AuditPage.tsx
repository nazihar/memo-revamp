import { Download } from 'lucide-react'
import { useDeferredValue, useId, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { queryAuditInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { AuditEvent } from '@/api/generated/types.gen'
import { exportAudit } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AdminEmpty } from '@/components/admin/AdminList'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { TableScroll } from '@/components/page/TableScroll'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { browserTimeZone } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { am } from './admin-messages'
import { auditChanges, type AuditChange } from './audit-changes'
import { aum, auv, objectTypeName } from './audit-messages'

const DAY = 24 * 60 * 60 * 1000
/** The server answers at most a year at a time (`AuditViews.MAX_RANGE`). */
const MAX_DAYS = 366

/** `yyyy-mm-dd` of [date] in local time, for the date pickers. */
function day(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

/** Start of the local day [value] as an ISO instant; the end date includes its whole day. */
function instant(value: string, endOfDay = false): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const start = new Date(`${value}T00:00:00`)
  return new Date(start.getTime() + (endOfDay ? DAY : 0)).toISOString()
}

interface Filters {
  from: string
  to: string
  action: string
  objectType: string
}

/** The page opens on the last seven days, with nothing else narrowing it. */
function defaults(): Filters {
  return { from: day(new Date(Date.now() - 7 * DAY)), to: day(new Date()), action: '', objectType: '' }
}

const same = (a: Filters, b: Filters) =>
  a.from === b.from && a.to === b.to && a.action === b.action && a.objectType === b.objectType

/**
 * The days the server reads for [filters]: an empty To is today, an empty From the week before To (as the server
 * defaults them), so the export says and sends exactly what the list shows.
 */
function period(filters: Filters): { from: string; to: string } {
  const to = instant(filters.to) ? filters.to : day(new Date())
  const from = instant(filters.from) ? filters.from : day(new Date(Date.parse(`${to}T00:00:00`) - 6 * DAY))
  return { from, to }
}

/** What is wrong with the period, said under From before the server is asked (it refuses the same). */
function periodProblem(from: string, to: string): 'afterTo' | 'tooLong' | undefined {
  const start = instant(from)
  const end = instant(to, true)
  if (!start || !end) return undefined
  const days = (Date.parse(end) - Date.parse(start)) / DAY
  if (days <= 0) return 'afterTo'
  return days > MAX_DAYS ? 'tooLong' : undefined
}

/** The Change column's one line: the field with its values, or the names of the fields changed. */
function changeSummary(intl: IntlShape, changes: AuditChange[]): string | null {
  const [first] = changes
  if (!first) return null
  if (changes.length === 1) return intl.formatMessage(auv.oneChange, { ...first })
  const shown = changes.slice(0, 3).map((c) => c.field)
  return intl.formatMessage(auv.fieldsChanged, { fields: intl.formatList(shown), more: changes.length - shown.length })
}

/** The entry's object: its type in words beside what it is called (X11), else the type as recorded. */
function objectText(intl: IntlShape, event: AuditEvent): string {
  const name = objectTypeName(event.objectType)
  const type = name ? intl.formatMessage(name) : event.objectType
  return event.objectLabel ? intl.formatMessage(auv.object, { type, label: event.objectLabel }) : type
}

/** `/admin/audit` (ADR-0033, redesign E07 T11): filter, read newest first, and download the verifiable export. */
export function AuditPage() {
  const intl = useIntl()
  const [values, setValues] = useState(defaults)
  const [open, setOpen] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const current: Filters = { ...values, action: values.action.trim(), objectType: values.objectType.trim() }
  const problem = periodProblem(values.from, values.to)
  // The list keeps the last period the server would take while From or To is being corrected.
  const [applied, setApplied] = useState(current)
  if (!problem && !same(applied, current)) setApplied(current)
  const filters = useDeferredValue(applied)
  const audit = useShowMore(
    (limit) =>
      queryAuditInfiniteOptions({
        query: {
          limit,
          from: instant(filters.from),
          to: instant(filters.to, true),
          ...(filters.action ? { action: filters.action } : {}),
          ...(filters.objectType ? { objectType: filters.objectType } : {}),
        },
      }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const set = (key: keyof Filters) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }))
  }
  const clear = () => {
    setValues(defaults())
  }

  const actor = (e: AuditEvent) => {
    switch (e.actorType) {
      case 'USER':
        return e.actorName ?? e.actorId ?? ''
      case 'PLATFORM_OPERATOR':
        return intl.formatMessage(aum.platform)
      case 'ANONYMOUS':
        return intl.formatMessage(aum.anonymous)
      default:
        return e.actorId ? `${intl.formatMessage(aum.system)} (${e.actorId})` : intl.formatMessage(aum.system)
    }
  }
  const columns: DataTableColumn<AuditEvent>[] = [
    {
      id: 'time',
      phone: 'meta',
      header: intl.formatMessage(aum.colTime),
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          {intl.formatDate(row.original.occurredAt, { dateStyle: 'medium', timeStyle: 'medium' })}
        </span>
      ),
    },
    {
      id: 'actor',
      phone: 'meta',
      header: intl.formatMessage(aum.colActor),
      cell: ({ row }) => (
        <span className={cn(row.original.actorType !== 'USER' && 'italic text-muted-foreground')}>
          {actor(row.original)}
        </span>
      ),
    },
    {
      id: 'action',
      phone: 'title',
      header: intl.formatMessage(aum.colAction),
      cell: ({ row }) => (
        <code dir="ltr" className="break-all font-mono text-xs">
          {row.original.action}
        </code>
      ),
    },
    {
      id: 'object',
      phone: 'meta',
      header: intl.formatMessage(aum.colObject),
      cell: ({ row }) => objectText(intl, row.original),
    },
    {
      id: 'change',
      phone: 'meta',
      header: intl.formatMessage(aum.colChange),
      cell: ({ row }) => (
        <ChangeCell event={row.original} open={open === row.original.seq} summary={(c) => changeSummary(intl, c)} />
      ),
    },
    {
      id: 'details',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(aum.details)}</span>,
      cell: ({ row }) => {
        const seq = row.original.seq
        if (auditChanges(row.original.before, row.original.after).length === 0) return null
        const shown = open === seq
        return (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={shown}
            aria-controls={shown ? `audit-change-${String(seq)}` : undefined}
            onClick={() => {
              setOpen(shown ? null : seq)
            }}
          >
            {intl.formatMessage(shown ? aum.hide : aum.details)}
          </Button>
        )
      },
    },
  ]

  const nothing = audit.table.state === 'ready' && audit.rows.length === 0
  return (
    <section aria-labelledby="audit-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="audit-title">{intl.formatMessage(aum.title)}</span>}
        description={intl.formatMessage(aum.lead)}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              setExporting(true)
            }}
          >
            <Download aria-hidden="true" />
            {intl.formatMessage(aum.export)}
          </Button>
        }
      />
      <form
        role="search"
        aria-label={intl.formatMessage(aum.filters)}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
        }}
        className="flex flex-wrap items-start gap-2.5"
      >
        <Field
          label={intl.formatMessage(aum.from)}
          error={problem ? intl.formatMessage(problem === 'afterTo' ? aum.afterTo : aum.tooLong) : undefined}
          className="w-40 max-sm:w-[calc(50%-0.3125rem)]"
        >
          {(p) => <DatePicker {...p} value={values.from} onChange={set('from')} />}
        </Field>
        <Field label={intl.formatMessage(aum.to)} className="w-40 max-sm:w-[calc(50%-0.3125rem)]">
          {(p) => <DatePicker {...p} value={values.to} onChange={set('to')} />}
        </Field>
        <Field label={intl.formatMessage(aum.action)} className="w-52 max-sm:w-full">
          {(p) => (
            <Input
              {...p}
              dir="ltr"
              autoComplete="off"
              placeholder={intl.formatMessage(aum.actionPlaceholder)}
              value={values.action}
              onChange={(e) => {
                set('action')(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(aum.objectType)} className="w-44 max-sm:w-full">
          {(p) => (
            <Input
              {...p}
              dir="ltr"
              autoComplete="off"
              placeholder={intl.formatMessage(aum.objectTypePlaceholder)}
              value={values.objectType}
              onChange={(e) => {
                set('objectType')(e.target.value)
              }}
            />
          )}
        </Field>
        {/* The label's height above it, so the button lines up with the fields. */}
        <Button type="button" variant="ghost" onClick={clear} className="mt-6 max-sm:mt-0">
          {intl.formatMessage(aum.clearFilters)}
        </Button>
      </form>
      {nothing ? (
        <AdminEmpty
          title={intl.formatMessage(aum.empty)}
          description={intl.formatMessage(aum.emptyText)}
          action={
            <Button variant="outline" onClick={clear}>
              {intl.formatMessage(aum.clearFilters)}
            </Button>
          }
        />
      ) : (
        <DataTable
          caption={intl.formatMessage(aum.caption)}
          columns={columns}
          getRowId={(r) => String(r.seq)}
          {...audit.table}
          note={intl.formatMessage(auv.times, { zone: browserTimeZone() })}
        />
      )}
      {exporting ? (
        <ExportDialog
          filters={applied}
          onClose={() => {
            setExporting(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** The Change cell: the one-line summary and, while open, each field before and after. */
function ChangeCell({
  event,
  open,
  summary,
}: {
  event: AuditEvent
  open: boolean
  summary: (changes: AuditChange[]) => string | null
}) {
  const intl = useIntl()
  const changes = auditChanges(event.before, event.after)
  const caption = useId()
  return (
    <span className="flex min-w-0 flex-col gap-2">
      <span>{summary(changes)}</span>
      {open && changes.length > 0 ? (
        <TableScroll className="rounded-md">
          <table
            id={`audit-change-${String(event.seq)}`}
            aria-labelledby={caption}
            className="w-full min-w-56 table-fixed rounded-md bg-muted/60 text-xs"
          >
            <caption id={caption} className="sr-only">
              {intl.formatMessage(aum.diffCaption)}
            </caption>
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="px-3 pt-2 text-start font-medium">
                  {intl.formatMessage(aum.field)}
                </th>
                <th scope="col" className="px-3 pt-2 text-start font-medium">
                  {intl.formatMessage(aum.before)}
                </th>
                <th scope="col" className="px-3 pt-2 text-start font-medium">
                  {intl.formatMessage(aum.after)}
                </th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field} className="align-top">
                  <th scope="row" className="break-words px-3 py-1 text-start font-mono font-normal">
                    <bdi>{c.field}</bdi>
                  </th>
                  <td className="break-words px-3 py-1 text-status-danger-fg">{c.before}</td>
                  <td className="break-words px-3 py-1 text-status-ok-fg">{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : null}
    </span>
  )
}

/**
 * Export (design §4.9, threat model "the export carries more than the filters show"): the list's own filters, said
 * in the dialog, with the warning that a filtered export cannot prove that nothing is missing. It goes through step-up;
 * a cancelled step-up says nothing, and a refusal stays in the dialog.
 */
function ExportDialog({ filters, onClose }: { filters: Filters; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const days = period(filters)
  const narrowing = [
    filters.action ? intl.formatMessage(auv.actionFilter, { value: filters.action }) : null,
    filters.objectType ? intl.formatMessage(auv.objectTypeFilter, { value: filters.objectType }) : null,
  ].filter((f): f is string => f !== null)
  const date = (value: string) => intl.formatDate(`${value}T00:00:00`, { dateStyle: 'medium' })

  const download = async (): Promise<string | undefined> => {
    let blob: Blob
    try {
      blob = await withStepUp(async () => {
        const { data } = await exportAudit({
          body: {
            from: instant(days.from) ?? '',
            to: instant(days.to, true) ?? '',
            action: filters.action || undefined,
            objectType: filters.objectType || undefined,
          },
          parseAs: 'blob',
          throwOnError: true,
        })
        return data
      })
    } catch (err) {
      // A cancelled step-up leaves the dialog as it was, with nothing to say.
      if (problemType(err) === PROBLEM.stepUpRequired) return undefined
      if (problemType(err) === PROBLEM.rateLimited) return intl.formatMessage(aum.tooMany)
      if (isProblem(err) && err.status === 400) {
        const code = err.errors?.[0]?.code
        return intl.formatMessage(
          code === 'RANGE_TOO_LONG' ? aum.tooLong : code === 'AFTER_TO' ? aum.afterTo : am.invalid,
        )
      }
      return intl.formatMessage(am.failed)
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `audit-${days.from}-${days.to}.zip`
    link.click()
    URL.revokeObjectURL(url)
    toast.show(intl.formatMessage(aum.exported))
    onClose()
    return undefined
  }

  return (
    <FormDialog
      title={intl.formatMessage(aum.exportTitle)}
      description={intl.formatMessage(aum.exportHint)}
      submitLabel={intl.formatMessage(aum.export)}
      onSubmit={download}
      onClose={onClose}
    >
      <p className="text-sm">{intl.formatMessage(auv.period, { from: date(days.from), to: date(days.to) })}</p>
      {narrowing.length > 0 ? (
        <p
          data-testid="audit-export-filtered"
          className="rounded-md border border-status-warn-border bg-status-warn-bg p-3 text-sm text-status-warn-fg"
        >
          {intl.formatMessage(auv.filtered, { filters: intl.formatList(narrowing) })}
        </p>
      ) : null}
    </FormDialog>
  )
}
