import { Link } from '@tanstack/react-router'
import { useDeferredValue, useState } from 'react'
import { useIntl } from 'react-intl'
import { listPlatformTenantsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PlatformTenant } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { useShowMore } from '@/components/page/use-show-more'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/form-controls'
import { pm, statusMessage } from './platform-messages'

/** `/platform` (design E07 §7): every organisation's registry entry, by address, with search. */
export function TenantsPage() {
  const intl = useIntl()
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const tenants = useShowMore(
    (limit) => listPlatformTenantsInfiniteOptions({ query: { limit, ...(q ? { q } : {}) } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const columns: DataTableColumn<PlatformTenant>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(pm.colName),
      cell: ({ row }) => (
        <Link
          to="/platform/tenants/$tenantId"
          params={{ tenantId: row.original.id }}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    { id: 'slug', header: intl.formatMessage(pm.colSlug), cell: ({ row }) => <code>{row.original.slug}</code> },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(pm.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.status === 'ACTIVE' ? 'ok' : 'warn'}>
          {intl.formatMessage(statusMessage(row.original.status))}
        </Badge>
      ),
    },
    {
      id: 'created',
      header: intl.formatMessage(pm.colCreated),
      cell: ({ row }) => intl.formatDate(row.original.createdAt, { dateStyle: 'medium' }),
    },
  ]
  return (
    <section aria-labelledby="tenants-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="tenants-title">{intl.formatMessage(pm.tenantsTitle)}</span>}
        description={intl.formatMessage(pm.tenantsLead)}
        actions={
          <Button asChild>
            <Link to="/platform/tenants/new">{intl.formatMessage(pm.newTenant)}</Link>
          </Button>
        }
      />
      <div className="max-w-sm">
        <Field label={intl.formatMessage(pm.tenantsSearch)}>
          {(p) => (
            <Input
              {...p}
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
      <DataTable
        caption={intl.formatMessage(pm.tenantsCaption)}
        columns={columns}
        getRowId={(r) => r.id}
        {...tenants.table}
        empty={intl.formatMessage(pm.tenantsEmpty)}
      />
    </section>
  )
}
