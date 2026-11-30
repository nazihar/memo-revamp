import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { MemoPage } from '@/features/memo/MemoPage'

const crumbs = defineMessages({
  page: { id: 'nav.memo', defaultMessage: 'Memo' },
  inbox: { id: 'nav.inbox', defaultMessage: 'Inbox' },
})

/** A memo the user takes part in; others get "not found" from the API, whether it exists or not. */
export const Route = createFileRoute('/_shell/_signedIn/memos/$memoId')({
  component: MemoRoute,
  // Back to Inbox, as the boards draw it; the memo pages (E05) may name where the reader came from instead.
  staticData: { crumb: crumbs.page, back: { to: '/inbox', label: crumbs.inbox } },
})

function MemoRoute() {
  const { memoId } = Route.useParams()
  return <MemoPage key={memoId} memoId={memoId} />
}
