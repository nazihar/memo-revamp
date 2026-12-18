import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { FORUMS_TABS, type ForumsTab } from '@/features/forums/forums-tabs'
import { ForumsPage } from '@/features/forums/ForumsPage'

const crumbs = defineMessages({
  page: { id: 'nav.forums', defaultMessage: '{Forums}' },
})

/**
 * Every signed-in user sees the committees they sit on or may read; the API decides which (ADR-0056). Mine is the
 * default; `?tab=all` and `?tab=former` open the others, and the tab chosen is a new address, as on the Inbox.
 */
export const Route = createFileRoute('/_shell/_signedIn/committees/')({
  validateSearch: (search: Record<string, unknown>): { tab?: Exclude<ForumsTab, 'mine'> } => {
    const tab = FORUMS_TABS.find((t) => t !== 'mine' && t === search.tab)
    return tab && tab !== 'mine' ? { tab } : {}
  },
  component: ForumsRoute,
  staticData: { crumb: crumbs.page },
})

function ForumsRoute() {
  const { tab } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ForumsPage tab={tab ?? 'mine'} onTab={(next) => void navigate({ search: next === 'mine' ? {} : { tab: next } })} />
  )
}
