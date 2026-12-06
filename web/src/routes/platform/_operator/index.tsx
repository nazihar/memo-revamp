import { createFileRoute } from '@tanstack/react-router'
import { TENANT_TABS, type TenantTab } from '@/features/platform/tenant-tabs'
import { TenantsPage } from '@/features/platform/TenantsPage'
import { CatalogueGate } from '@/i18n/CatalogueGate'

/**
 * Organisations (redesign E08 T3, design §4.2). The tab lives in `?tab=` (All, the default, is not written), so a
 * reload, Back and a change of language keep it. The admin list's words (adminKit) load here too.
 */
export const Route = createFileRoute('/platform/_operator/')({
  validateSearch: (search: Record<string, unknown>): { tab?: TenantTab } => {
    const tab = TENANT_TABS.find((t) => t !== 'all' && t === search.tab)
    return tab ? { tab } : {}
  },
  component: TenantsRoute,
})

function TenantsRoute() {
  const { tab } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <CatalogueGate parts={['adminKit']}>
      <TenantsPage
        tab={tab ?? 'all'}
        onTab={(next) => void navigate({ search: next === 'all' ? {} : { tab: next }, replace: true })}
      />
    </CatalogueGate>
  )
}
