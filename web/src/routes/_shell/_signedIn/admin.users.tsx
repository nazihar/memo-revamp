import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { USER_STATUSES, type UserStatus } from '@/features/admin/user-action-rules'
import { UsersPage } from '@/features/admin/UsersPage'

const crumbs = defineMessages({
  users: { id: 'nav.users', defaultMessage: 'Users' },
})

/** Tenant admins only: the menu hides it for others and the API answers 403. The overview's links open on one status. */
export const Route = createFileRoute('/_shell/_signedIn/admin/users')({
  validateSearch: (search: Record<string, unknown>): { status?: UserStatus } => {
    const status = USER_STATUSES.find((s) => s === search.status)
    return status ? { status } : {}
  },
  component: UsersRoute,
  staticData: { crumb: crumbs.users },
})

function UsersRoute() {
  const { status } = Route.useSearch()
  return <UsersPage {...(status ? { status } : {})} />
}
