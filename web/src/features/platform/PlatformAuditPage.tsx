import { Link } from '@tanstack/react-router'
import { useDeferredValue, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { queryPlatformAuditInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PlatformAuditEvent } from '@/api/generated/types.gen'
import { EmptyState } from '@/components/page/States'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { ACTIONS_SHOWN, actionChoices, actionFilterName, actionText } from '@/features/admin/audit-actions'
import { humanised } from '@/features/admin/audit-words'
import { AuditDates } from '@/features/admin/AuditDates'
import { AuditEntryPanel } from '@/features/admin/AuditEntryPanel'
import { RowActions } from '@/components/page/RowActions'
import { ListFilters } from '@/components/page/ListFilters'
import { instant, lastSevenDays, periodProblem } from '@/lib/audit-period'
import { browserTimeZone } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { objectMessage, pam, pamv } from './platform-audit-messages'

/** The kinds of actions the platform's own record holds. */
const PLATFORM_KINDS = ['platform', 'tenant', 'identity', 'audit', 'files'] as const

interface Filters {
  from: string
  to: string
  action: string
}

/** The page opens on the last seven days, with no action prefix (as the organisation's Audit). */
function defaults(): Filters {
  return { ...lastSevenDays(), action: '' }
}

const same = (a: Filters, b: Filters) => a.from === b.from && a.to === b.to && a.action === b.action

/**
 * `/platform/audit` (ADR-0031, redesign E08 T4, design §4.5): the platform chain, newest first, with the organisation
 * Audit's filters (the recorded action, the dates; owner feedback 2026-12-19) and side panel (feature updates, items 20 and
 * 21) and its period checks before the server is asked.
 * Who is the operator by name (looked up when read; "Not signed in" and "System" in muted italics); Object is
 * "Organisation · {name}" linking to its page, "Operator · {email}", or the type in words when the server has no label.
 */
export function PlatformAuditPage() {
  const intl = useIntl()
  const [start] = useState(defaults)
  const [values, setValues] = useState(start)
  const [open, setOpen] = useState<PlatformAuditEvent>()
  const actions = useMemo(() => actionChoices(intl, PLATFORM_KINDS), [intl])
  const current: Filters = values
  const problem = periodProblem(values.from, values.to)
  // The list keeps the last period the server would take while From or To is being corrected.
  const [applied, setApplied] = useState(current)
  if (!problem && !same(applied, current)) setApplied(current)
  const filters = useDeferredValue(applied)
  const audit = useShowMore(
    (limit) =>
      queryPlatformAuditInfiniteOptions({
        query: {
          limit,
          from: instant(filters.from),
          to: instant(filters.to, true),
          ...(filters.action ? { action: filters.action } : {}),
        },
      }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const periodOn = values.from !== start.from || values.to !== start.to
  const narrowed = periodOn || current.action !== ''
  const clear = () => {
    setValues(start)
  }

  const who = (e: PlatformAuditEvent): { text: string; muted: boolean } => {
    switch (e.actorType) {
      case 'PLATFORM_OPERATOR':
        if (e.actorName) return { text: e.actorName, muted: false }
        if (e.actorEmail) return { text: e.actorEmail, muted: false }
        return { text: intl.formatMessage(pam.formerOperator), muted: true }
      case 'ANONYMOUS':
        return { text: intl.formatMessage(pam.anonymous), muted: true }
      default:
        return { text: intl.formatMessage(pam.system), muted: true }
    }
  }
  const object = (e: PlatformAuditEvent) => {
    if (e.objectLabel && e.objectType === 'tenant' && e.objectId) {
      return intl.formatMessage(objectMessage, {
        type: intl.formatMessage(pam.organisation),
        label: (
          <Link
            key="label"
            to="/platform/tenants/$tenantId"
            params={{ tenantId: e.objectId }}
            className="underline-offset-4 hover:underline"
          >
            {e.objectLabel}
          </Link>
        ),
      })
    }
    if (e.objectLabel && e.objectType === 'platform.operator') {
      return intl.formatMessage(objectMessage, { type: intl.formatMessage(pam.operator), label: e.objectLabel })
    }
    // No name: what kind of thing it was; its id is on the details.
    if (e.objectType === 'tenant') return intl.formatMessage(pam.organisation)
    if (e.objectType === 'platform.operator') return intl.formatMessage(pam.operator)
    return humanised(e.objectType)
  }

  const columns: DataTableColumn<PlatformAuditEvent>[] = [
    {
      id: 'time',
      phone: 'meta',
      header: intl.formatMessage(pam.colTime),
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          {intl.formatDate(row.original.occurredAt, { dateStyle: 'medium', timeStyle: 'medium' })}
        </span>
      ),
    },
    {
      id: 'actor',
      phone: 'meta',
      header: intl.formatMessage(pam.colWho),
      cell: ({ row }) => {
        const { text, muted } = who(row.original)
        return (
          <span data-actor={row.original.actorType} className={cn(muted && 'text-muted-foreground italic')}>
            {text}
          </span>
        )
      },
    },
    {
      id: 'action',
      phone: 'title',
      header: intl.formatMessage(pam.colAction),
      cell: ({ row }) => <span className="font-medium">{actionText(intl, row.original.action)}</span>,
    },
    {
      id: 'object',
      phone: 'meta',
      header: intl.formatMessage(pam.colObject),
      cell: ({ row }) => object(row.original),
    },
    {
      id: 'details',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(pam.details)}</span>,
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
            {intl.formatMessage(pam.details)}
          </Button>
        </RowActions>
      ),
    },
  ]

  const nothing = audit.table.state === 'ready' && audit.rows.length === 0
  return (
    <section aria-labelledby="platform-audit-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="platform-audit-title">{intl.formatMessage(pam.title)}</span>}
        description={intl.formatMessage(pam.lead)}
      />
      <ListFilters
        label={intl.formatMessage(pam.filters)}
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
        ]}
        extra={{
          node: (
            <AuditDates
              label={intl.formatMessage(pam.period)}
              value={{ from: values.from, to: values.to }}
              onChange={(range) => {
                setValues((v) => ({ ...v, ...range }))
              }}
              onClear={() => {
                setValues((v) => ({ ...v, from: start.from, to: start.to }))
              }}
              error={problem ? intl.formatMessage(problem === 'afterTo' ? pam.afterTo : pam.tooLong) : undefined}
            />
          ),
          active: periodOn,
        }}
        showLabel={intl.formatMessage(pam.show)}
        onClear={clear}
      />
      {nothing ? (
        <EmptyState
          title={intl.formatMessage(pam.empty)}
          description={intl.formatMessage(pam.emptyText)}
          action={
            narrowed ? (
              <Button variant="outline" onClick={clear}>
                {intl.formatMessage(pam.clearFilters)}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          caption={intl.formatMessage(pam.caption)}
          columns={columns}
          getRowId={(r) => String(r.seq)}
          {...audit.table}
          note={intl.formatMessage(pamv.times, { zone: browserTimeZone() })}
        />
      )}
      {open ? (
        <AuditEntryPanel
          entry={open}
          who={who(open).text}
          object={object(open)}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
    </section>
  )
}
