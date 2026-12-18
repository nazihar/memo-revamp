import { createFileRoute, redirect } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { forumSearchOf, type ForumSearch } from '@/features/forums/forum-tabs'
import { ForumPage } from '@/features/forums/ForumPage'

const crumbs = defineMessages({
  page: { id: 'nav.forum', defaultMessage: '{Forum}' },
  forums: { id: 'nav.forums', defaultMessage: '{Forums}' },
})

/**
 * One committee: a strip of what people come for, then its members (in office on a date, or every term), its meetings,
 * its papers (officers), its decisions and its actions, with About in a side sheet; a committee the user may not see is
 * not found. The tab, Members' view and About go in the address (replacing it), so a reload, Back and a change of
 * language keep them; the old `?tab=history` and `?tab=policy` lead to Every term and About. "Back to Committees" above
 * the title (redesign E09 T4).
 */
export const Route = createFileRoute('/_shell/_signedIn/committees/$forumId')({
  validateSearch: (search: Record<string, unknown>): ForumSearch => forumSearchOf(search),
  // The old History and Policy tabs: the address is rewritten to Every term and About.
  beforeLoad: ({ location, params }) => {
    const raw = location.search as Record<string, unknown>
    if (raw.tab === 'history' || raw.tab === 'policy')
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect() is designed to be thrown
      throw redirect({ to: '/committees/$forumId', params, search: forumSearchOf(raw), replace: true })
  },
  component: ForumRoute,
  staticData: { crumb: crumbs.page, back: { to: '/committees', label: crumbs.forums } },
})

function ForumRoute() {
  const { forumId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ForumPage
      key={forumId}
      forumId={forumId}
      search={search}
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  )
}
