import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useDeferredValue, useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { listPlatformTenantsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ListPlatformTenantsData, PlatformTenant } from '@/api/generated/types.gen'
import { AdminList, type AdminListTab } from '@/components/admin/AdminList'
import { adminKitMessages as akm } from '@/components/admin/admin-kit-messages'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/lib/use-media-query'
import { TENANT_TABS, type TenantTab } from './tenant-tabs'
import { hostOf, statusMessage, tm, tmv } from './tenants-messages'

/** What each tab asks the server (T2's `status` and `hasAdmin` filters, design §5 E08-a). */
const TAB_QUERY: Record<TenantTab, NonNullable<ListPlatformTenantsData['query']>> = {
  all: {},
  active: { status: 'ACTIVE' },
  suspended: { status: 'SUSPENDED' },
  'no-admin': { hasAdmin: false },
}

const TAB_LABEL = {
  all: tm.tabAll,
  active: tm.tabActive,
  suspended: tm.tabSuspended,
  'no-admin': tm.tabNoAdmin,
} as const

export function TenantStatusBadge({ status }: { status: PlatformTenant['status'] }) {
  const intl = useIntl()
  return <Badge tone={status === 'ACTIVE' ? 'ok' : 'danger'}>{intl.formatMessage(statusMessage(status))}</Badge>
}

/** "Yes", or "No administrator yet" in the warning text colour (design §4.2). */
export function AdminPresence({ hasAdmin }: { hasAdmin: boolean | null | undefined }) {
  const intl = useIntl()
  return hasAdmin ? (
    intl.formatMessage(tm.adminYes)
  ) : (
    <span className="text-status-warn-fg">{intl.formatMessage(tm.adminNo)}</span>
  )
}

/**
 * `/platform` (redesign E08 T3, design §4.2, board `OpTenants`): every organisation's registry entry on the admin
 * list, with All, Active, Suspended and No administrator as tabs (`?tab=`), a search the server answers as one types,
 * the Administrator column, "{n} shown" and Show more, and the two empty states. No row menu: the actions are on the
 * organisation's page.
 */
export function TenantsPage({ tab, onTab }: { tab: TenantTab; onTab: (tab: TenantTab) => void }) {
  const intl = useIntl()
  const phone = usePhone()
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const tenants = useShowMore(
    (limit) => listPlatformTenantsInfiniteOptions({ query: { limit, ...TAB_QUERY[tab], ...(q ? { q } : {}) } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const { query } = tenants
  // The No administrator scan stops after a few hundred organisations and may answer an empty page with a cursor
  // (T2): carry on until there is a row or no cursor, so the list never says "No organisations match." too early.
  const scanning = tenants.rows.length === 0 && query.hasNextPage
  useEffect(() => {
    if (scanning && !query.isFetchingNextPage && !query.isFetchNextPageError) void query.fetchNextPage()
  }, [scanning, query])
  const table = scanning
    ? {
        ...tenants.table,
        state: query.isFetchNextPageError ? ('error' as const) : ('loading' as const),
        error: { onRetry: () => void query.fetchNextPage() },
      }
    : tenants.table

  const tabs: AdminListTab[] = TENANT_TABS.map((value) => ({ value, label: intl.formatMessage(TAB_LABEL[value]) }))
  const newTenant = intl.formatMessage(tm.newTenant)
  const newButton = (
    <Button render={<Link to="/platform/tenants/new" />} aria-label={phone ? newTenant : undefined}>
      <Plus aria-hidden="true" />
      {phone ? intl.formatMessage(tm.newShort) : newTenant}
    </Button>
  )

  const columns: DataTableColumn<PlatformTenant>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(tm.colName),
      cell: ({ row }) => (
        <Link
          to="/platform/tenants/$tenantId"
          params={{ tenantId: row.original.id }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'address',
      phone: 'meta',
      header: intl.formatMessage(tm.colAddress),
      cell: ({ row }) => (
        <span dir="ltr" className="font-mono text-meta">
          {hostOf(row.original.address ?? row.original.slug)}
        </span>
      ),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(tm.colStatus),
      cell: ({ row }) => <TenantStatusBadge status={row.original.status} />,
    },
    {
      id: 'admin',
      phone: { line: 1 },
      header: intl.formatMessage(tm.colAdmin),
      cell: ({ row }) =>
        phone ? (
          // On a card there is no column header to say what "Yes" answers.
          intl.formatMessage(tmv.adminLine, {
            admin: intl.formatMessage(row.original.hasAdmin ? tm.adminYes : tm.adminNo),
          })
        ) : (
          <AdminPresence hasAdmin={row.original.hasAdmin} />
        ),
    },
    {
      id: 'created',
      phone: 'hidden',
      header: intl.formatMessage(tm.colCreated),
      cell: ({ row }) => intl.formatDate(row.original.createdAt, { dateStyle: 'medium' }),
    },
  ]

  return (
    <section aria-labelledby="tenants-title">
      <PageHeader
        title={<span id="tenants-title">{intl.formatMessage(tm.title)}</span>}
        description={intl.formatMessage(tm.lead)}
        actions={newButton}
      />
      <AdminList
        tabs={{
          label: intl.formatMessage(tm.tabs),
          items: tabs,
          value: tab,
          onValueChange: (value) => {
            onTab(value as TenantTab)
          },
        }}
        filter={{
          label: intl.formatMessage(tm.search),
          placeholder: intl.formatMessage(tm.searchPlaceholder),
          value: search,
          onValueChange: setSearch,
        }}
        empty={{
          title: intl.formatMessage(tm.emptyTitle),
          description: intl.formatMessage(tm.emptyLead),
          action: <Button render={<Link to="/platform/tenants/new" />}>{newTenant}</Button>,
        }}
        noMatch={{
          title: intl.formatMessage(tm.noMatch),
          description: intl.formatMessage(tm.noMatchLead),
          action: (
            <Button
              variant="outline"
              onClick={() => {
                setSearch('')
                onTab('all')
              }}
            >
              {intl.formatMessage(akm.clearFilter)}
            </Button>
          ),
        }}
        caption={intl.formatMessage(tm.caption)}
        columns={columns}
        getRowId={(t) => t.id}
        {...table}
      />
    </section>
  )
}
