import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { parseMyMeetingsSearch } from '@/features/meetings/my-meetings-params'
import { MyMeetingsPage } from '@/features/meetings/MyMeetingsPage'

const crumbs = defineMessages({
  page: { id: 'nav.meetings', defaultMessage: 'Meetings' },
})

/**
 * Meetings, the viewer's own (flow N3; until 2026-12-17 "My meetings" in the account menu). Coming up is the default; `?tab=past` opens Past 30 days, and
 * `?committee=…` and `?waiting=true` are the filters: back and forward, reload and links keep them.
 */
export const Route = createFileRoute('/_shell/_signedIn/me/meetings')({
  validateSearch: parseMyMeetingsSearch,
  component: MyMeetingsRoute,
  staticData: { crumb: crumbs.page },
})

function MyMeetingsRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return <MyMeetingsPage search={search} onSearch={(next) => void navigate({ search: next })} />
}
