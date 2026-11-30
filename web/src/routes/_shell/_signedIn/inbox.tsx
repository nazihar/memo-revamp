import { createFileRoute, useLocation } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { parseInboxSearch } from '@/features/inbox/inbox-params'
import { InboxPage } from '@/features/inbox/InboxPage'

const crumbs = defineMessages({
  page: { id: 'nav.inbox', defaultMessage: 'Inbox' },
})

/**
 * My tasks and my memos, the memos I watch, My actions and the team view (redesign E04 design §4.1). The tab and each
 * tab's filters and order are in the address, so they survive a reload and a link; My tasks' words are in the fragment.
 */
export const Route = createFileRoute('/_shell/_signedIn/inbox')({
  validateSearch: parseInboxSearch,
  component: InboxRoute,
  staticData: { crumb: crumbs.page },
})

function InboxRoute() {
  const hash = useLocation({ select: (location) => location.hash })
  return <InboxPage search={Route.useSearch()} hash={hash} />
}
