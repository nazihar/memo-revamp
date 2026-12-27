import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CircleCheck, Clock3, Lock, Pencil } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getMeetingRsvpsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { StateBanner } from '@/components/page/StateBanner'
import { Button } from '@/components/ui/button'
import { mn } from '@/features/minutes/messages'
import { useMinutesStanding, WITH_MINUTES } from '@/features/minutes/standing'
import { AtTheMeeting } from '../attendance/AtTheMeeting'
import { QuorumBanner } from '../attendance/QuorumBanner'
import { WillYouAttend } from '../replies/WillYouAttend'
import { sm, smv } from './messages'
import { withTab } from './search'

/**
 * Where the meeting stands and what happens next, in the reader's words (the `Meeting` boards, 2026-12-16), in place of
 * the reply, quorum and minutes cards: a draft, cancelled with its reason, read-only for a reader outside the audience;
 * once scheduled "Will you attend?" for whoever answers it and the replies so far for its secretaries; while it runs the
 * quorum (secretaries) or how the reader is recorded; once held, where the minutes stand.
 */
export function MeetingBanner({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const label = intl.formatMessage(sm.whereItStands)
  const officer = m.relation === 'OFFICER'
  if (m.status === 'CANCELLED') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={Lock}
        title={intl.formatMessage(sm.cancelled)}
        lines={m.statusReason ? [intl.formatMessage(smv.reason, { reason: m.statusReason })] : []}
      />
    )
  }
  if (m.status === 'DRAFT') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={Pencil}
        title={intl.formatMessage(sm.draft)}
        lines={[intl.formatMessage(m.canManage ? sm.draftOfficer : sm.draftOther)]}
        className="print:hidden"
      />
    )
  }
  if (WITH_MINUTES.includes(m.status)) return <HeldBanner meeting={m} />
  if (m.relation === 'READER') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={Lock}
        title={intl.formatMessage(sm.reader)}
        lines={[intl.formatMessage(sm.readerLine)]}
        className="print:hidden"
      />
    )
  }
  if (m.status === 'IN_PROGRESS') return officer ? <QuorumBanner meeting={m} /> : <AtTheMeeting meeting={m} />
  // Scheduled: whoever answers the meeting is asked first (a secretary who is also a member included).
  if (m.rsvp) return <WillYouAttend meeting={m} />
  if (officer) return <RepliesBanner meeting={m} />
  return (
    <StateBanner
      label={label}
      tone="info"
      icon={Clock3}
      title={intl.formatMessage(sm.scheduled)}
      className="print:hidden"
    />
  )
}

/** The secretaries' replies so far: "Scheduled: 6 of 9 have replied", who has not, and the way to the replies. */
function RepliesBanner({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const replies = useQuery(getMeetingRsvpsOptions({ path: { meetingId: m.id } }))
  const counts = replies.data?.counts
  const waiting = counts ? counts.noAnswer + counts.stale : 0
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone="info"
      icon={Clock3}
      title={
        counts
          ? intl.formatMessage(smv.replied, { replied: counts.total - waiting, total: counts.total })
          : intl.formatMessage(sm.scheduled)
      }
      lines={
        counts
          ? [
              waiting
                ? intl.formatMessage(smv.notAnswered, { count: waiting })
                : intl.formatMessage(sm.everyoneAnswered),
            ]
          : []
      }
      className="print:hidden"
      action={
        <Button
          variant="outline"
          onClick={() => {
            void navigate({ search: (prev) => withTab(prev, 'replies'), replace: true })
          }}
        >
          {intl.formatMessage(sm.seeReplies)}
        </Button>
      }
    />
  )
}

/**
 * Held: for the secretaries "the minutes are next" (or approved) with where they stand; for the reviewing chair and the
 * approver the same line with "Open the minutes"; for a reader of circulated minutes the date, their card under it;
 * for everyone else when it was held and that the minutes come once approved.
 */
function HeldBanner({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const standing = useMinutesStanding(m)
  const label = intl.formatMessage(sm.whereItStands)
  const heldOn = intl.formatMessage(smv.heldOn, {
    date: intl.formatDate(m.startsAt, { day: 'numeric', month: 'short', year: 'numeric', timeZone: m.timeZone }),
  })
  if (m.relation === 'OFFICER') {
    return (
      <StateBanner
        label={label}
        tone={standing?.approved ? 'ok' : 'info'}
        icon={standing?.approved ? CircleCheck : Pencil}
        title={intl.formatMessage(standing?.approved ? sm.minutesApproved : sm.minutesNext)}
        lines={standing ? [standing.line] : []}
        className="print:hidden"
      />
    )
  }
  if (standing && !standing.readerCard) {
    return (
      <StateBanner
        label={label}
        tone={standing.mine ? 'info' : 'neutral'}
        icon={standing.mine ? Pencil : CircleCheck}
        title={heldOn}
        lines={[standing.line]}
        className="print:hidden"
        action={
          standing.mine ? (
            <Button render={<Link to="/meetings/$meetingId/minutes" params={{ meetingId: m.id }} />}>
              {intl.formatMessage(mn.openMinutes)}
            </Button>
          ) : undefined
        }
      />
    )
  }
  return (
    <StateBanner
      label={label}
      tone="neutral"
      icon={CircleCheck}
      title={heldOn}
      lines={
        standing?.readerCard
          ? []
          : m.relation === 'READER'
            ? [intl.formatMessage(sm.readerHeld)]
            : m.status === 'HELD'
              ? [intl.formatMessage(sm.minutesLater)]
              : []
      }
      className="print:hidden"
    />
  )
}
