import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { PlacesPage } from '@/features/memo/signatures/PlacesPage'

const crumbs = defineMessages({
  page: { id: 'nav.memoSignatures', defaultMessage: 'Places for signatures' },
})

/** Where each approver signs on the memo's document (ADR-0084); the API lets only its initiator change them. */
export const Route = createFileRoute('/_shell/_signedIn/memos/$memoId_/signatures')({
  component: PlacesRoute,
  staticData: { crumb: crumbs.page, fullWindow: true },
})

function PlacesRoute() {
  const { memoId } = Route.useParams()
  return <PlacesPage key={memoId} memoId={memoId} />
}
