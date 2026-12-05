import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { NewMemoPage } from '@/features/memo/NewMemoPage'
import { parseNewMemoSearch } from '@/features/memo/create/new-memo-search'

const crumbs = defineMessages({
  page: { id: 'nav.newMemo', defaultMessage: 'New memo' },
  inbox: { id: 'nav.inbox', defaultMessage: 'Inbox' },
})

/**
 * Every active user may create memos (`memo.create`, held through the user role). `?followsUp={id}` starts a follow-up
 * of that memo (redesign E05 T10, design §10.2): an id only, never words.
 */
export const Route = createFileRoute('/_shell/_signedIn/memos/new')({
  validateSearch: parseNewMemoSearch,
  component: NewMemoRoute,
  staticData: { crumb: crumbs.page, back: { to: '/inbox', label: crumbs.inbox } },
})

function NewMemoRoute() {
  const { followsUp } = Route.useSearch()
  // No key on the follow-up: removing it keeps what was typed.
  return <NewMemoPage {...(followsUp ? { followsUp } : {})} />
}
