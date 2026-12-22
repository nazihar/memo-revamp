import { Link } from '@tanstack/react-router'
import { Clock3, Vote } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cityOf, viewerZone } from '@/features/meetings/time'
import { cn } from '@/lib/utils'
import { untilWords, useVotesWaiting } from './votes-waiting'
import { wm, wmv } from './votes-waiting-messages'

/**
 * "Votes waiting for you" (Phase 5 E05 T9, board B4), on Home, on Meetings and in director mode's Votes and signatures
 * (E08): each vote open in a meeting the person may vote in, then each circulation out to them, most pressing first,
 * with the committee, the form, the title, when it closes in the person's own time zone, and Vote. Nothing at all while
 * none waits (or while it loads).
 */
export function VotesWaiting({ className }: { className?: string }) {
  const intl = useIntl()
  const { rows } = useVotesWaiting()
  if (!rows.length) return null
  const zone = intl.timeZone ?? viewerZone()

  return (
    <section
      aria-labelledby="votes-waiting"
      className={cn('flex min-w-0 flex-col rounded-[10px] border bg-card text-card-foreground', className)}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Vote aria-hidden="true" className="size-4 shrink-0" />
        <h2 id="votes-waiting" className="text-base font-semibold">
          {intl.formatMessage(wm.title)}
        </h2>
        <Badge tone="neutral" aria-hidden="true">
          {intl.formatNumber(rows.length)}
        </Badge>
        <span className="sr-only">{intl.formatMessage(wmv.count, { count: rows.length })}</span>
      </div>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const { meeting, title, deadline, urgent, search } = row
          const line =
            row.kind === 'MEETING'
              ? intl.formatMessage(wm.openNow)
              : deadline
                ? intl.formatMessage(wmv.closes, {
                    count: row.lines.length,
                    when: intl.formatDate(deadline, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: zone,
                    }),
                    relative: untilWords(intl, deadline),
                  })
                : ''
          return (
            <li
              key={row.key}
              className="flex items-center gap-2.5 border-t border-hover px-4 py-3 first:border-t-0 max-sm:flex-col max-sm:items-stretch"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={urgent ? 'warn' : 'neutral'} {...(urgent ? { icon: Clock3 } : {})}>
                    {intl.formatMessage(
                      urgent ? wm.inMeeting : wm[`form${row.form === 'MOTION' ? 'CIRCULAR_RESOLUTION' : row.form}`],
                    )}
                  </Badge>
                  {meeting ? (
                    <span className="flex flex-wrap gap-x-1.5 text-meta text-text-2">
                      {meeting.label ? <span className="font-mono">{meeting.label}</span> : null}
                      {meeting.label ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                      <span>{meeting.forumName}</span>
                    </span>
                  ) : null}
                </span>
                {/* An inline link in its line, as a title is: Vote is the row's control (WCAG 2.5.8's inline exception). */}
                <span className="text-sm font-medium" dir="auto">
                  <Link
                    to="/meetings/$meetingId"
                    params={{ meetingId: row.meetingId }}
                    search={search}
                    className="hover:underline"
                  >
                    {title}
                  </Link>
                </span>
                <span className="text-xs text-muted-foreground">{line}</span>
              </span>
              <Button
                variant={urgent ? 'default' : 'outline'}
                aria-label={intl.formatMessage(wmv.voteAria, { title })}
                render={<Link to="/meetings/$meetingId" params={{ meetingId: row.meetingId }} search={search} />}
              >
                {intl.formatMessage(wm.vote)}
              </Button>
            </li>
          )
        })}
      </ul>
      <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
        {intl.formatMessage(wmv.footer, { city: cityOf(zone) })}
      </p>
    </section>
  )
}
