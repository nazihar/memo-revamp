import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { parseNotificationsSearch } from '@/features/notifications/notifications-search'

const crumbs = defineMessages({
  page: { id: 'nav.notifications', defaultMessage: 'Notifications' },
})

/** My notifications (redesign E06 §4.2); All or Unread and one category are in the address, fixed words only. */
export const Route = createFileRoute('/_shell/_signedIn/notifications')({
  validateSearch: parseNotificationsSearch,
  component: NotificationsRoute,
  staticData: { crumb: crumbs.page, director: true },
})

function NotificationsRoute() {
  return <NotificationsPage search={Route.useSearch()} />
}
