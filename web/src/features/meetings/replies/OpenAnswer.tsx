import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { rm, rmv } from './messages'

/**
 * "Your answer" for a meeting without a committee (memo-meeting board 1): how many replied for its organiser, and for
 * someone invited their answer, or Reply, which opens the meeting where they are asked.
 */
export function OpenAnswer({ meeting: m, titleId }: { meeting: MeetingSummaryResponse; titleId: string }) {
  const intl = useIntl()
  if (m.status === 'DRAFT' || m.status === 'CANCELLED') return null
  if (m.replies) return <span className="text-meta">{intl.formatMessage(rmv.replied, m.replies)}</span>
  const r = m.rsvp
  if (!r) return null
  if (r.answer && !r.stale) {
    return (
      <span className="text-meta">{intl.formatMessage(r.answer === 'APOLOGIES' ? rm.cannotAttend : rm.youAttend)}</span>
    )
  }
  if (!r.canAnswer) return null
  const replyId = `${titleId}-reply`
  return (
    <Button
      id={replyId}
      variant="outline"
      size="sm"
      aria-labelledby={`${replyId} ${titleId}`}
      render={<Link to="/meetings/$meetingId" params={{ meetingId: m.id }} />}
    >
      {intl.formatMessage(rm.reply)}
    </Button>
  )
}
