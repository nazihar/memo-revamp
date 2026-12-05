import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { DoaPage } from '@/features/workflows/DoaPage'

const crumbs = defineMessages({
  page: { id: 'nav.doa', defaultMessage: 'Delegation of authority' },
})

/**
 * The menu shows it to holders of `workflow.doa.manage` or `.approve`; the API answers 403 to anyone else. The version
 * shown is in the address, so a link (the overview's "waiting for your review") opens it.
 */
export const Route = createFileRoute('/_shell/_signedIn/admin/workflow/doa')({
  validateSearch: (search: Record<string, unknown>): { version?: number } =>
    typeof search.version === 'number' && Number.isInteger(search.version) ? { version: search.version } : {},
  component: DoaRoute,
  staticData: { crumb: crumbs.page },
})

function DoaRoute() {
  const { version } = Route.useSearch()
  return <DoaPage {...(version ? { version } : {})} />
}
