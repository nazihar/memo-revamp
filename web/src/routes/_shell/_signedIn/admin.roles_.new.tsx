import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { RolePage } from '@/features/access/RolePage'

const crumbs = defineMessages({
  page: { id: 'nav.newRole', defaultMessage: 'New role' },
  roles: { id: 'nav.roles', defaultMessage: 'Roles' },
})

/** `from` is a role whose permissions the new one starts with (Copy to a new role). The API answers 403 to anyone else. */
export const Route = createFileRoute('/_shell/_signedIn/admin/roles_/new')({
  validateSearch: (search: Record<string, unknown>): { from?: string } =>
    typeof search.from === 'string' ? { from: search.from } : {},
  component: NewRoleRoute,
  staticData: { crumb: crumbs.page, back: { to: '/admin/roles', label: crumbs.roles } },
})

function NewRoleRoute() {
  const { from } = Route.useSearch()
  return <RolePage from={from} />
}
