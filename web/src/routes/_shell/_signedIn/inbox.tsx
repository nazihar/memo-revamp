import { createFileRoute, redirect, useLocation } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { parseActionsSearch } from '@/features/actions/actions-params'
import { parseInboxSearch } from '@/features/inbox/inbox-params'
import { InboxPage } from '@/features/inbox/InboxPage'

const crumbs = defineMessages({
  page: { id: 'nav.inbox', defaultMessage: 'Memos' },
})

/**
 * Memos: what waits for me, my memos and the team view (redesign E04 design §4.1). The tab and each
 * tab's filters and order are in the address, so they survive a reload and a link; My tasks' words are in the fragment.
 */
export const Route = createFileRoute('/_shell/_signedIn/inbox')({
  validateSearch: parseInboxSearch,
  // Committee actions was a tab here; its old address, with its filters and words, opens Actions (item 5).
  beforeLoad: ({ location }) => {
    const old = new URLSearchParams(location.searchStr)
    if (old.get('tab') === 'actions') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
      throw redirect({
        to: '/actions',
        search: parseActionsSearch(Object.fromEntries(old)),
        hash: location.hash,
        replace: true,
      })
    }
  },
  component: InboxRoute,
  staticData: { crumb: crumbs.page },
})

function InboxRoute() {
  const hash = useLocation({ select: (location) => location.hash })
  return <InboxPage search={Route.useSearch()} hash={hash} />
}
