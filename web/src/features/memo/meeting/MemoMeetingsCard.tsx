import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { MemoMeetingResponse, MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { CardFrame } from '../aside/state-card'
import { tm, tmv } from './meeting-messages'
import { useMemoMeetings } from './use-memo-meetings'

const OVER = new Set<MemoMeetingResponse['status']>(['HELD', 'MINUTES_APPROVED', 'CLOSED'])

/**
 * "Meetings" (memo board 6, ADR-0086): the meetings without a committee the memo is on, for the people invited to them;
 * afterwards with what was agreed, which the memo's other readers see too where the organiser allows it. It never
 * reads as an approval.
 */
export function MemoMeetingsCard({ view }: { view: MemoView }) {
  const intl = useIntl()
  const meetings = useMemoMeetings(view.id).data?.meetings ?? []
  if (!meetings.length) return null
  return (
    <CardFrame id="memo-meetings" title={intl.formatMessage(tm.meetings)} className="text-sm">
      <ul className="flex flex-col gap-4">
        {meetings.map((m) => (
          <Meeting key={m.itemId} meeting={m} view={view} />
        ))}
      </ul>
    </CardFrame>
  )
}

function Meeting({ meeting: m, view }: { meeting: MemoMeetingResponse; view: MemoView }) {
  const intl = useIntl()
  const over = OVER.has(m.status)
  const date = intl.formatDate(m.startsAt, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(over ? {} : { hour: 'numeric', minute: '2-digit' }),
    timeZone: m.timeZone,
  })
  const waiting = view.status === 'IN_REVIEW' ? view.holders.map((h) => h.name) : []
  return (
    <li className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5">
        <span dir="auto" className="font-medium">
          {over ? intl.formatMessage(tmv.discussedAt, { name: m.title }) : m.title}
        </span>
        <span className="text-muted-foreground">
          {!over && m.number ? intl.formatMessage(tmv.asItem, { date, number: m.number }) : date}
        </span>
      </div>
      {m.agreed ? (
        <div className="flex flex-col gap-1 rounded-md border border-status-ok-border bg-status-ok-bg px-3 py-2.5">
          <span className="font-semibold text-status-ok-fg">{intl.formatMessage(tm.agreed)}</span>
          <p dir="auto" className="whitespace-pre-line">
            {m.agreed}
          </p>
        </div>
      ) : null}
      {m.agreed && !m.meetingId ? (
        <p className="text-muted-foreground">
          {[
            intl.formatMessage(tm.notApproval),
            waiting.length
              ? intl.formatMessage(tmv.stillWaiting, { names: intl.formatList(waiting, { type: 'conjunction' }) })
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
      {m.meetingId ? (
        <Button
          variant="outline"
          className="self-start"
          render={<Link to="/meetings/$meetingId" params={{ meetingId: m.meetingId }} />}
        >
          {intl.formatMessage(tm.openMeeting)}
        </Button>
      ) : null}
    </li>
  )
}
