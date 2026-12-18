import { Link } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { fullName } from '@/features/meetings/shared'
import { whenIn } from '@/features/meetings/time'
import { ACTIONS, actionOf, tm, tmv, type Action } from './minutes-to-read-words'

/**
 * "Minutes to read" in "My meetings" (flow AF1, design E06 §3's `minutes.myAction`): the draft minutes the viewer is
 * asked to review, comment on or approve, first those waiting for them; each opens the minutes page. One card of compact
 * rows (the MyMeetings boards, 2026-12-17): the meeting as a link, its date and what is asked under it, and an outline
 * "Open the minutes" at the end (under them, the row's width, on a phone).
 */
export function MinutesToRead({ meetings }: { meetings: MeetingSummaryResponse[] }) {
  const intl = useIntl()
  const due = meetings
    .map((m) => ({ m, action: actionOf(m) }))
    .filter((x): x is { m: MeetingSummaryResponse; action: Action } => Boolean(x.action))
    .sort((a, b) => ACTIONS.indexOf(a.action) - ACTIONS.indexOf(b.action))
  if (!due.length) return null
  return (
    <section aria-labelledby="my-minutes" className="flex flex-col gap-2">
      <h2 id="my-minutes" className="flex items-center gap-2 text-[0.9375rem] font-semibold">
        <FileText aria-hidden="true" className="size-4" />
        {intl.formatMessage(tm.title)}
      </h2>
      <ul className="overflow-hidden rounded-[10px] border bg-card text-card-foreground">
        {due.map(({ m, action }) => {
          const name = fullName(intl, m)
          const { date } = whenIn(intl, m, m.timeZone)
          return (
            <li
              key={m.id}
              className="flex items-center gap-4 border-t border-hover px-4 py-3 first:border-t-0 max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:px-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  to="/meetings/$meetingId/minutes"
                  params={{ meetingId: m.id }}
                  className="text-sm font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
                >
                  {name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {intl.formatMessage(tmv.dot, { first: date, second: intl.formatMessage(tm[action]) })}
                </p>
              </div>
              <Button
                variant="outline"
                className="shrink-0"
                render={
                  <Link
                    to="/meetings/$meetingId/minutes"
                    params={{ meetingId: m.id }}
                    aria-label={intl.formatMessage(tmv.openNamed, { name })}
                  />
                }
              >
                {intl.formatMessage(tm.open)}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
