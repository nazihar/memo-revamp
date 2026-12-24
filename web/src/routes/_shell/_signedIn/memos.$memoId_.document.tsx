import { createFileRoute } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { defineMessages } from 'react-intl'
import { LoadingState } from '@/components/page/States'
import { DocumentEditorPage } from '@/features/memo/DocumentEditorPage'

// Reading and marking (feature updates, item 2) loads apart from the editor's page.
const MemoReader = lazy(() => import('@/features/memo/reader/MemoReader'))

const crumbs = defineMessages({
  page: { id: 'nav.memoDocument', defaultMessage: 'Document' },
})

/**
 * The memo's document: read with the viewer and its marking tools, or edited in the browser editor (ADR-0037); the API
 * decides whether this user may edit. `comment` is a comment sent with a decision or a note, shown on its page.
 */
export const Route = createFileRoute('/_shell/_signedIn/memos/$memoId_/document')({
  validateSearch: (search: Record<string, unknown>): { mode?: 'edit' | 'view'; comment?: string } => ({
    ...(search.mode === 'edit' || search.mode === 'view' ? { mode: search.mode } : {}),
    ...(typeof search.comment === 'string' ? { comment: search.comment } : {}),
  }),
  component: DocumentRoute,
  staticData: { crumb: crumbs.page, fullWindow: true },
})

function DocumentRoute() {
  const { memoId } = Route.useParams()
  const { mode, comment } = Route.useSearch()
  if (mode === 'edit') return <DocumentEditorPage key={memoId} memoId={memoId} />
  return (
    <Suspense fallback={<LoadingState />}>
      <MemoReader key={`${memoId}-${comment ?? ''}`} memoId={memoId} comment={comment} />
    </Suspense>
  )
}
