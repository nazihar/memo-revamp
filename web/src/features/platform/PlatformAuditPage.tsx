import { useDeferredValue, useState } from 'react'
import { useIntl } from 'react-intl'
import { queryPlatformAuditInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PlatformAuditEvent } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { useShowMore } from '@/components/page/use-show-more'
import { PageHeader } from '@/components/page/PageHeader'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/form-controls'
import { pm } from './platform-messages'

/** `/platform/audit` (ADR-0031): the platform chain, newest first, filtered by action prefix. */
export function PlatformAuditPage() {
  const intl = useIntl()
  const [action, setAction] = useState('')
  const filter = useDeferredValue(action.trim())
  const audit = useShowMore(
    (limit) => queryPlatformAuditInfiniteOptions({ query: { limit, ...(filter ? { action: filter } : {}) } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const columns: DataTableColumn<PlatformAuditEvent>[] = [
    {
      id: 'time',
      phone: 'meta',
      header: intl.formatMessage(pm.colTime),
      cell: ({ row }) => intl.formatDate(row.original.occurredAt, { dateStyle: 'medium', timeStyle: 'medium' }),
    },
    {
      id: 'action',
      phone: 'title',
      header: intl.formatMessage(pm.colAction),
      cell: ({ row }) => <code>{row.original.action}</code>,
    },
    {
      id: 'actor',
      header: intl.formatMessage(pm.colActor),
      cell: ({ row }) => [row.original.actorType, row.original.actorId].filter(Boolean).join(' '),
    },
    {
      id: 'object',
      header: intl.formatMessage(pm.colObject),
      cell: ({ row }) => [row.original.objectType, row.original.objectId].filter(Boolean).join(' '),
    },
  ]
  return (
    <section aria-labelledby="platform-audit-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="platform-audit-title">{intl.formatMessage(pm.auditTitle)}</span>}
        description={intl.formatMessage(pm.auditLead)}
      />
      <div className="max-w-sm">
        <Field label={intl.formatMessage(pm.auditFilter)}>
          {(p) => (
            <Input
              {...p}
              value={action}
              onChange={(e) => {
                setAction(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
      <DataTable
        caption={intl.formatMessage(pm.auditCaption)}
        columns={columns}
        getRowId={(r) => String(r.seq)}
        {...audit.table}
      />
    </section>
  )
}
