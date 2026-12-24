import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { RolePage } from '@/features/access/RolePage'

const crumbs = defineMessages({
  page: { id: 'nav.role', defaultMessage: 'Role' },
  roles: { id: 'nav.roles', defaultMessage: 'Roles' },
})

/** The menu shows it only to permission holders; the API answers 403 to anyone else. */
export const Route = createFileRoute('/_shell/_signedIn/admin/roles_/$roleId')({
  component: RoleRoute,
  staticData: { crumb: crumbs.page, back: { to: '/admin/roles', label: crumbs.roles } },
})

function RoleRoute() {
  const { roleId } = Route.useParams()
  return <RolePage roleId={roleId} />
}
