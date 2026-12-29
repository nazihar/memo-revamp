import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { MailSettingsPage } from '@/features/notifications/MailSettingsPage'

const crumbs = defineMessages({
  page: { id: 'nav.email', defaultMessage: 'Email' },
})

/** The menu shows it only to holders of notification.settings.manage; the API answers 403 to anyone else. */
export const Route = createFileRoute('/_shell/_signedIn/admin/email')({
  // The overview's link opens the log on the emails that failed.
  validateSearch: (search: Record<string, unknown>): { log?: 'failed' } =>
    search.log === 'failed' ? { log: 'failed' } : {},
  component: EmailRoute,
  staticData: { crumb: crumbs.page },
})

function EmailRoute() {
  const { log } = Route.useSearch()
  return <MailSettingsPage {...(log ? { log } : {})} />
}
