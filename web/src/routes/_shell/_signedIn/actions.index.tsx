import { createFileRoute, useLocation } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { parseActionsSearch } from '@/features/actions/actions-params'
import { ActionsPage } from '@/features/actions/ActionsPage'

// The crumb lives here, not in the actions' messages: route options are in the first page's script (NFR P5).
const crumbs = defineMessages({
  page: { id: 'nav.actions', defaultMessage: 'Actions' },
})

/** What committees gave the reader to do (feature updates, item 31). Its filters are in the address, its words in the fragment. */
export const Route = createFileRoute('/_shell/_signedIn/actions/')({
  validateSearch: parseActionsSearch,
  component: ActionsRoute,
  staticData: { crumb: crumbs.page },
})

function ActionsRoute() {
  const hash = useLocation({ select: (location) => location.hash })
  return <ActionsPage search={Route.useSearch()} hash={hash} />
}
