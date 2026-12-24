import { Link } from '@tanstack/react-router'
import { Clock3 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { viewerZone } from '@/features/meetings/time'
import { closesInWords, formWords, useVotesWaiting, type VoteRow } from '@/features/voting/votes-waiting'
import { wm, wmv } from '@/features/voting/votes-waiting-messages'
import { dueTone } from '@/lib/due'
import { cn } from '@/lib/utils'
import { CARD_LIST, CARD_ROW, HomeSection } from './HomeSection'

/**
 * "Votes waiting for you" on Home (Phase 5 E05 T9; the heading and rows of "Needs your decision" since the feature
 * updates, item 6): the vote's title as a link, then its type, motions, when it closes and the meeting, the time left as
 * the due chip, and Vote. Most pressing first: a vote open in a meeting now has an amber chip saying so and the filled
 * Vote. Nothing at all while none waits.
 */
export function VotesToCast() {
  const intl = useIntl()
  const { rows } = useVotesWaiting()
  if (!rows.length) return null
  return (
    <HomeSection id="votes-waiting" title={intl.formatMessage(wm.title)}>
      <ul className={CARD_LIST}>
        {rows.map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ul>
    </HomeSection>
  )
}

function Row({ row }: { row: VoteRow }) {
  const intl = useIntl()
  const { meeting, title, deadline, urgent, search } = row
  const closes = urgent
    ? intl.formatMessage(wm.openNow)
    : deadline
      ? intl.formatMessage(wmv.closesOn, {
          count: row.lines.length,
          when: intl.formatDate(deadline, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
            timeZone: intl.timeZone ?? viewerZone(),
          }),
        })
      : undefined
  const second = [urgent ? undefined : formWords(intl, row), closes, meeting?.label, meeting?.forumName]
    .filter((part): part is string => Boolean(part))
    .reduce((first, next) => (first ? intl.formatMessage(wmv.dot, { first, second: next }) : next), '')
  return (
    <li className={cn(CARD_ROW, 'flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 ps-4 pe-3.5')}>
      <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
        <Link
          to="/meetings/$meetingId"
          params={{ meetingId: row.meetingId }}
          search={search}
          dir="auto"
          className="truncate font-medium [text-align:match-parent] underline-offset-4 hover:underline touch:min-h-11 touch:content-center"
        >
          {title}
        </Link>
        <span className="text-xs text-muted-foreground">{second}</span>
      </div>
      {urgent ? (
        <Badge tone="warn" icon={Clock3} className="whitespace-nowrap">
          {formWords(intl, row)}
        </Badge>
      ) : deadline ? (
        <Badge tone={dueTone(deadline) === 'neutral' ? 'neutral' : 'warn'} className="whitespace-nowrap">
          {closesInWords(intl, deadline)}
        </Badge>
      ) : null}
      <Button
        variant={urgent ? 'default' : 'outline'}
        size="sm"
        aria-label={intl.formatMessage(wmv.voteAria, { title })}
        render={<Link to="/meetings/$meetingId" params={{ meetingId: row.meetingId }} search={search} />}
      >
        {intl.formatMessage(wm.vote)}
      </Button>
    </li>
  )
}
