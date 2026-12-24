import { useIntl } from 'react-intl'
import { Badge, type Tone } from '@/components/ui/badge'
import { mms, mmv } from './messages'
import type { Meeting, MeetingStatus } from './shared'
import { longPast, votingOpen } from './time'

const TONES: Record<MeetingStatus, Tone> = {
  DRAFT: 'neutral',
  SCHEDULED: 'info',
  IN_PROGRESS: 'info',
  HELD: 'ok',
  MINUTES_APPROVED: 'ok',
  CLOSED: 'neutral',
  CANCELLED: 'neutral',
}

/**
 * A vote in writing that has opened says so, and until when: "Voting open, closes 29 Dec" (feature updates, item 24).
 * Otherwise the meeting's state in words; to its [officer]s, a scheduled meeting that ended more than a day ago also says
 * "Not marked as held" (design §1.1).
 */
export function StatusBadge({
  meeting,
  officer = false,
}: {
  meeting: Pick<Meeting, 'kind' | 'status' | 'startsAt' | 'endsAt' | 'timeZone'>
  officer?: boolean
}) {
  const intl = useIntl()
  if (votingOpen(meeting)) {
    const date = intl.formatDate(meeting.endsAt, { day: 'numeric', month: 'short', timeZone: meeting.timeZone })
    return <Badge tone="info">{intl.formatMessage(mmv.votingOpen, { date })}</Badge>
  }
  if (officer && meeting.status === 'SCHEDULED' && longPast(meeting)) {
    return <Badge tone="warn">{intl.formatMessage(mms.notHeld)}</Badge>
  }
  return <Badge tone={TONES[meeting.status]}>{intl.formatMessage(mms[meeting.status])}</Badge>
}
