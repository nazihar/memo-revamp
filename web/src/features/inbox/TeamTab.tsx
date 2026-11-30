import { useIntl } from 'react-intl'
import { EmptyState, LoadingState } from '@/components/page/States'
import { im } from './inbox-messages'
import { inboxSearch, teamStatusOf } from './inbox-params'
import type { TabProps } from './tabs'
import { useTeamAccess } from './team-access'
import { TeamList } from './TeamList'

/**
 * The Team tab in the Inbox's frame: the unit and status in the address, as the Dashboard links to them. Opened by its
 * address without a team view, it says what the view is for. E04 T8 builds the board's table here.
 */
export function TeamTab({ search, go }: TabProps) {
  const intl = useIntl()
  const team = useTeamAccess()
  if (team.pending) return <LoadingState />
  if (!team.visible) return <EmptyState title={intl.formatMessage(im.noTeam)} />
  return (
    <TeamList
      units={team.units}
      unit={search.unit}
      status={teamStatusOf(search)}
      onFilters={({ unit, status }) => {
        go(inboxSearch('team', { unit, person: search.person, ...(status === 'overdue' ? { status } : {}) }))
      }}
    />
  )
}

export default TeamTab
