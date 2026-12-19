import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, ChevronDown } from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { listForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTerms } from '@/features/terms/terms'
import { mm, mmt } from './messages'

/**
 * "Schedule a meeting" on Meetings (2026-12-17, the owner: no meeting creation action on the page): for the secretaries
 * and administrators of an active committee, as on its Meetings tab. One such committee: the button opens its "Schedule a
 * meeting" page; more: a menu of them first ("For which committee?"). The page's Back returns here. Nobody else sees the
 * button.
 */
export function ScheduleAction() {
  const intl = useIntl()
  const terms = useTerms()
  const forums = useQuery(listForumsOptions())
  const navigate = useNavigate()
  const whichId = useId()
  const runs = (forums.data ?? [])
    .filter((f) => f.canManageMembers && f.status === 'ACTIVE')
    .sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const only = runs.length === 1 ? runs[0] : undefined
  if (!runs.length) return null
  const words = (
    <>
      <CalendarPlus aria-hidden="true" />
      {intl.formatMessage(mm.schedule)}
    </>
  )
  return (
    <>
      {only ? (
        <Button
          render={
            <Link to="/committees/$forumId/meetings/new" params={{ forumId: only.id }} search={{ from: 'meetings' }} />
          }
        >
          {words}
        </Button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button />}>
            {words}
            <ChevronDown aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuGroup aria-labelledby={whichId}>
              <DropdownMenuLabel id={whichId}>{intl.formatMessage(mmt.scheduleWhich, terms)}</DropdownMenuLabel>
              {runs.map((f) => (
                <DropdownMenuItem
                  key={f.id}
                  onSelect={() => {
                    void navigate({
                      to: '/committees/$forumId/meetings/new',
                      params: { forumId: f.id },
                      search: { from: 'meetings' },
                    })
                  }}
                >
                  {f.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  )
}
