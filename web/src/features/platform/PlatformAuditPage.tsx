import { Link } from '@tanstack/react-router'
import { useDeferredValue, useState } from 'react'
import { useIntl } from 'react-intl'
import { queryPlatformAuditInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PlatformAuditEvent } from '@/api/generated/types.gen'
import { AdminEmpty } from '@/components/admin/AdminList'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { AuditDates } from '@/features/admin/AuditDates'
import { ListFilters } from '@/features/inbox/ListFilters'
import { instant, lastSevenDays, periodProblem } from '@/lib/audit-period'
import { browserTimeZone } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { objectMessage, pam, pamv } from './platform-audit-messages'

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
 * Audit's filters (the action's first words, Dates, and Clear filters while the dates are changed; owner feedback
 * 2026-12-19) and its period checks before the server is asked.
 * Who is the operator by name (looked up when read; "Not signed in" and "System" in muted italics); Object is
 * "Organisation · {name}" linking to its page, "Operator · {email}", or the type and id when the server has no label.
 */
export function PlatformAuditPage() {
  const intl = useIntl()
  const [start] = useState(defaults)
  const [values, setValues] = useState(start)
  const current: Filters = { ...values, action: values.action.trim() }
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
    return (
      <span dir="ltr" className="font-mono text-xs break-all">
        {[e.objectType, e.objectId].filter(Boolean).join(' ')}
      </span>
    )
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
      cell: ({ row }) => (
        <code dir="ltr" className="font-mono text-xs break-all">
          {row.original.action}
        </code>
      ),
    },
    {
      id: 'object',
      phone: 'meta',
      header: intl.formatMessage(pam.colObject),
      cell: ({ row }) => object(row.original),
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
        words={current.action}
        wordsLabel={intl.formatMessage(pam.action)}
        placeholder={intl.formatMessage(pam.actionPlaceholder)}
        onWords={(action) => {
          setValues((v) => ({ ...v, action }))
        }}
        filters={[]}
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
        onClear={() => {
          setValues((v) => ({ ...start, action: v.action }))
        }}
      />
      {nothing ? (
        <AdminEmpty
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
    </section>
  )
}
