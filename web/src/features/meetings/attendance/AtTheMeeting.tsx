import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getMeetingAttendanceOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { CircleCheck, Clock3, TriangleAlert } from 'lucide-react'
import { StateBanner } from '@/components/page/StateBanner'
import { useLiveInterval } from '@/lib/live/live'
import { sm } from '../page/messages'
import { am, amv } from './messages'
import { clock, LIVE_REFRESH_MS, type Person } from './words'

/**
 * The meeting page during the meeting for its audience (flows V2 and Y1): how the secretary has recorded the viewer
 * ("You are recorded as present (online)", "You sent your apologies") and, for members and alternates, whether the
 * meeting is quorate, in a sentence ("The meeting is quorate." or "The meeting is waiting for quorum."); refreshed as
 * soon as the register changes while the live channel is live (E07 T4), every 15 seconds otherwise. Nothing to do here:
 * the secretary records who attends. Said in the page's banner (the `Meeting` boards, 2026-12-16), in place of "Will
 * you attend?".
 */
export function AtTheMeeting({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const refetchInterval = useLiveInterval(LIVE_REFRESH_MS, m.id)
  const register = useQuery({
    ...getMeetingAttendanceOptions({ path: { meetingId: m.id } }),
    refetchInterval,
  })
  const mine = register.data?.mine
  const quorum = register.data?.quorum
  const lines = [
    mine?.standingInFor ? intl.formatMessage(amv.youStandIn, { name: mine.standingInFor.name }) : undefined,
    quorum ? intl.formatMessage(quorum.quorate ? am.summaryQuorate : am.summaryWaiting) : undefined,
    register.isError ? intl.formatMessage(am.quorumUnavailable) : undefined,
  ].filter((l): l is string => Boolean(l))
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone={quorum && !quorum.quorate ? 'warn' : quorum ? 'ok' : 'info'}
      icon={quorum && !quorum.quorate ? TriangleAlert : quorum ? CircleCheck : Clock3}
      title={
        register.isPending
          ? intl.formatMessage(am.quorumLoading)
          : mine
            ? mineWords(intl, mine, m.timeZone)
            : intl.formatMessage(am.atTheMeeting)
      }
      lines={lines}
      className="print:hidden"
    />
  )
}

function mineWords(intl: ReturnType<typeof useIntl>, p: Person, timeZone: string): string {
  switch (p.state) {
    case 'PRESENT':
      return intl.formatMessage(p.mode === 'REMOTE' ? am.youPresentOnline : am.youPresentInPerson)
    case 'APOLOGIES':
      return intl.formatMessage(am.youApologies)
    case 'ABSENT':
      return intl.formatMessage(am.youAbsent)
    case 'LEFT':
      return p.lastLeftAt
        ? intl.formatMessage(amv.youLeft, { at: clock(intl, p.lastLeftAt, timeZone) })
        : intl.formatMessage(am.youLeftNoTime)
    case 'EXPECTED':
      return intl.formatMessage(am.youExpected)
  }
}
