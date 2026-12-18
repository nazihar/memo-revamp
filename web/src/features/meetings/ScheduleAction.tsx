import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { getForumPolicyOptions, listForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { today } from '@/features/forums/shared'
import { useTerms } from '@/features/terms/terms'
import { mm, mmt } from './messages'
import { ScheduleSheet } from './ScheduleSheet'

/**
 * "Schedule a meeting" on Meetings (2026-12-17, the owner: no meeting creation action on the page): for the secretaries
 * and administrators of an active committee, as on its Meetings tab. One such committee: the button opens its sheet; more:
 * a menu of them first ("For which committee?"). Nobody else sees the button.
 */
export function ScheduleAction() {
  const intl = useIntl()
  const terms = useTerms()
  const forums = useQuery(listForumsOptions())
  const [chosen, setChosen] = useState<ForumResponse>()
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
          onClick={() => {
            setChosen(only)
          }}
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
                    setChosen(f)
                  }}
                >
                  {f.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {chosen ? (
        <ChosenSheet
          forum={chosen}
          onClose={() => {
            setChosen(undefined)
          }}
        />
      ) : null}
    </>
  )
}

/** The sheet for [forum], once its policy (the level a meeting starts from) has loaded, or failed to. */
function ChosenSheet({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const policy = useQuery(getForumPolicyOptions({ path: { forumId: forum.id }, query: { on: today() } }))
  if (policy.isPending) return null
  return <ScheduleSheet forum={forum} policy={policy.data} onClose={onClose} />
}
