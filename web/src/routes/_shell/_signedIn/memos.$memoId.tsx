import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { MemoPage } from '@/features/memo/MemoPage'
import { parseMemoSearch } from '@/features/memo/page/memo-search'

const crumbs = defineMessages({
  page: { id: 'nav.memo', defaultMessage: 'Memo' },
})

/**
 * A memo the user takes part in; others get "not found" from the API, whether it exists or not. The address keeps the
 * tab (`?tab=notes`) and where the reader came from (`?from=search`); the page draws its own way back from it (redesign
 * E05 design §4.1), so the route declares none.
 */
export const Route = createFileRoute('/_shell/_signedIn/memos/$memoId')({
  validateSearch: parseMemoSearch,
  component: MemoRoute,
  staticData: { crumb: crumbs.page },
})

function MemoRoute() {
  const { memoId } = Route.useParams()
  return <MemoPage key={memoId} memoId={memoId} search={Route.useSearch()} />
}
