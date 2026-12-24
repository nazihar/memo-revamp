import { Download } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { queryAuditInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { AuditEvent } from '@/api/generated/types.gen'
import { exportAudit } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { EmptyState } from '@/components/page/States'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { RowActions } from '@/components/page/RowActions'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { ListFilters } from '@/components/page/ListFilters'
import { instant, lastSevenDays, period, periodProblem } from '@/lib/audit-period'
import { browserTimeZone } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { am } from './admin-messages'
import { ACTIONS_SHOWN, actionChoices, actionFilterName, actionFilterText, actionText } from './audit-actions'
import type { AuditChange } from './audit-changes'
import { humanised } from '@/lib/humanised'
import { fieldWords } from './audit-words'
import { useAuditChanges } from './audit-entry'
import { AuditEntryPanel } from './AuditEntryPanel'
import { AuditDates } from './AuditDates'
import { aum, auv, objectTypeChoices, objectTypeName } from './audit-messages'

interface Filters {
  from: string
  to: string
  action: string
  objectType: string
}

/** The page opens on the last seven days, with nothing else narrowing it. */
function defaults(): Filters {
  return { ...lastSevenDays(), action: '', objectType: '' }
}

const same = (a: Filters, b: Filters) =>
  a.from === b.from && a.to === b.to && a.action === b.action && a.objectType === b.objectType

/** The Change column's one line: the field with its values, or the names of the fields changed. */
function changeSummary(intl: IntlShape, changes: AuditChange[]): string | null {
  const [first] = changes
  if (!first) return null
  if (changes.length === 1) return intl.formatMessage(auv.oneChange, { ...first, field: fieldWords(first.field) })
  const shown = changes.slice(0, 3).map((c) => fieldWords(c.field))
  return intl.formatMessage(auv.fieldsChanged, { fields: intl.formatList(shown), more: changes.length - shown.length })
}

/** An object type in words, one this page does not know read from its code. */
function objectTypeText(intl: IntlShape, type: string): string {
  const name = objectTypeName(type)
  return name ? intl.formatMessage(name) : humanised(type)
}

/** The entry's object: its type in words beside what it is called (X11), else the type as recorded. */
function objectText(intl: IntlShape, event: AuditEvent): string {
  const type = objectTypeText(intl, event.objectType)
  return event.objectLabel ? intl.formatMessage(auv.object, { type, label: event.objectLabel }) : type
}

/**
 * `/admin/audit` (ADR-0033, redesign E07 T11): filter, read newest first, and download the verifiable export. The
 * filters are the list kit's (owner feedback 2026-12-19): the recorded action, found by its words, the object type and
 * the dates, and Clear filters while one of them is on. Actions, objects and values are in plain words; Details opens
 * the entry in a side panel, with the codes as recorded (feature updates, items 20 and 21).
 */
export function AuditPage() {
  const intl = useIntl()
  const [start] = useState(defaults)
  const actions = useMemo(() => actionChoices(intl), [intl])
  const [values, setValues] = useState(start)
  const [open, setOpen] = useState<AuditEvent>()
  const [exporting, setExporting] = useState(false)
  const current: Filters = values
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
  const periodOn = values.from !== start.from || values.to !== start.to
  const narrowed = periodOn || current.action !== '' || current.objectType !== ''
  const people = Object.assign({}, ...(audit.query.data?.pages.map((page) => page.people) ?? [])) as Record<
    string,
    string
  >
  const changesOf = useAuditChanges(people)
  const clear = () => {
    setValues(start)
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
      cell: ({ row }) => <span className="font-medium">{actionText(intl, row.original.action)}</span>,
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
      cell: ({ row }) => changeSummary(intl, changesOf(row.original)),
    },
    {
      id: 'details',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(aum.details)}</span>,
      cell: ({ row }) => (
        <RowActions>
          <Button
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={() => {
              setOpen(row.original)
            }}
          >
            {intl.formatMessage(aum.details)}
          </Button>
        </RowActions>
      ),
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
      <ListFilters
        label={intl.formatMessage(aum.filters)}
        filters={[
          {
            id: 'action',
            label: intl.formatMessage(actionFilterName),
            kind: 'one',
            options: actions,
            atMost: ACTIONS_SHOWN,
            value: values.action ? [values.action] : [],
            onChange: (chosen) => {
              setValues((v) => ({ ...v, action: chosen.at(-1) ?? '' }))
            },
            className: 'w-80',
          },
          {
            id: 'objectType',
            label: intl.formatMessage(aum.objectType),
            kind: 'one',
            options: objectTypeChoices(intl),
            value: values.objectType ? [values.objectType] : [],
            onChange: (chosen) => {
              setValues((v) => ({ ...v, objectType: chosen.at(-1) ?? '' }))
            },
          },
        ]}
        extra={{
          node: (
            <AuditDates
              label={intl.formatMessage(aum.period)}
              value={{ from: values.from, to: values.to }}
              onChange={(range) => {
                setValues((v) => ({ ...v, ...range }))
              }}
              onClear={() => {
                setValues((v) => ({ ...v, from: start.from, to: start.to }))
              }}
              error={problem ? intl.formatMessage(problem === 'afterTo' ? aum.afterTo : aum.tooLong) : undefined}
            />
          ),
          active: periodOn,
        }}
        showLabel={intl.formatMessage(aum.show)}
        onClear={clear}
      />
      {nothing ? (
        <EmptyState
          title={intl.formatMessage(aum.empty)}
          description={intl.formatMessage(aum.emptyText)}
          action={
            narrowed ? (
              <Button variant="outline" onClick={clear}>
                {intl.formatMessage(aum.clearFilters)}
              </Button>
            ) : undefined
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
      {open ? (
        <AuditEntryPanel
          entry={open}
          who={actor(open)}
          object={objectText(intl, open)}
          people={people}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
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

/**
 * Export (design §4.9, threat model "the export carries more than the filters show"): the list's own filters, said
 * in the dialog, with the warning that a filtered export cannot prove that nothing is missing. It goes through step-up;
 * a cancelled step-up says nothing, and a refusal stays in the dialog.
 */
function ExportDialog({ filters, onClose }: { filters: Filters; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const days = period(filters.from, filters.to)
  const narrowing = [
    filters.action ? intl.formatMessage(auv.actionFilter, { value: actionFilterText(intl, filters.action) }) : null,
    filters.objectType
      ? intl.formatMessage(auv.objectTypeFilter, { value: objectTypeText(intl, filters.objectType) })
      : null,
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
