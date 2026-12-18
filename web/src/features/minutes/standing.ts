import { useIntl } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { useMinutes } from './data'
import { mn, mnv } from './messages'
import { day } from './words'

/** Statuses of a meeting that has minutes. */
export const WITH_MINUTES: MeetingResponse['status'][] = ['HELD', 'MINUTES_APPROVED', 'CLOSED']

/**
 * Where the meeting's minutes stand for the reader, for the meeting page's banner (the `Meeting` boards, 2026-12-16):
 * for the secretaries, the reviewing chair and the approver a line ("Ready for your review", "The minutes: Draft",
 * "Approved on 19 December 2026"), whether it is theirs to act on, and whether they are approved; `reader` when the
 * reader gets the "Minutes to read" card instead. Nothing for anyone who does not read them (guests and item attendees
 * never do), nor before the meeting is held.
 */
export function useMinutesStanding(m: MeetingResponse) {
  const intl = useIntl()
  const asked = WITH_MINUTES.includes(m.status) && m.relation !== 'GUEST' && m.relation !== 'ATTENDEE'
  const minutes = useMinutes(m.id, asked)
  const page = asked ? minutes.data : undefined
  if (!page) return undefined
  const reader = (page.viewerAccess === 'READER' || page.viewerAccess === 'LINKED') && !page.mayConfirm
  const line =
    page.myAction === 'REVIEW'
      ? intl.formatMessage(mn.reviewReady)
      : page.myAction === 'CONFIRM'
        ? intl.formatMessage(mn.approveTitle)
        : page.state === 'APPROVED' && page.approvedAt
          ? intl.formatMessage(mnv.approvedOn, { date: day(intl, page.approvedAt, m.timeZone) })
          : intl.formatMessage(mnv.cardStage, { stage: intl.formatMessage(mn[page.state]) })
  return {
    page,
    line,
    mine: page.myAction != null,
    approved: page.state === 'APPROVED',
    /** The "Minutes to read" card shows instead of a line. */
    readerCard: reader && page.state !== 'APPROVED' && page.mayReadCopy,
  }
}
