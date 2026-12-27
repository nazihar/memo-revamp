import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, CircleCheck, Clock3, FilePen, Lock, Send, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingRsvpsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { resendMeetingInvitations, shareMeetingAgreed } from '@/api/generated/sdk.gen'
import type { MeetingResponse, ReplyResponse } from '@/api/generated/types.gen'
import { StateBanner } from '@/components/page/StateBanner'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { newIdempotencyKey } from '@/lib/idempotency'
import { sm } from '../page/messages'
import { ifMatch } from '../shared'
import { om, omv } from './messages'
import { OpenReply } from './OpenReply'
import { useStep } from './use-step'
import { meetingDay, organises, shortDay } from './words'

/** Where a meeting without a committee stands (boards 4 to 6), for its organiser and for someone invited. */
export function OpenBanner({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const label = intl.formatMessage(sm.whereItStands)
  if (m.status === 'CANCELLED') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={XCircle}
        title={intl.formatMessage(om.cancelled)}
        lines={m.statusReason ? [intl.formatMessage(omv.reason, { reason: m.statusReason })] : []}
        className="print:hidden"
      />
    )
  }
  if (!organises(m)) {
    if (m.status === 'SCHEDULED') return <OpenReply meeting={m} />
    if (m.status === 'IN_PROGRESS') {
      return (
        <StateBanner
          label={label}
          tone="info"
          icon={Clock3}
          title={intl.formatMessage(om.running)}
          className="print:hidden"
        />
      )
    }
    return <Held meeting={m} />
  }
  if (m.status === 'DRAFT') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={FilePen}
        title={intl.formatMessage(om.draftTitle)}
        lines={[intl.formatMessage(om.draftLine)]}
        className="print:hidden"
      />
    )
  }
  if (m.status === 'SCHEDULED') return <Sent meeting={m} />
  if (m.status === 'IN_PROGRESS') {
    return (
      <StateBanner
        label={label}
        tone="info"
        icon={Lock}
        title={intl.formatMessage(om.onlyYou)}
        lines={[intl.formatMessage(om.onlyYouLine)]}
        className="print:hidden"
      />
    )
  }
  return m.agreedSharedAt ? <Held meeting={m} /> : <Share meeting={m} />
}

/** Still to answer for the meeting's current time. */
const waiting = (people: readonly ReplyResponse[]) => people.filter((p) => !p.answer || p.stale)

/** The organiser's: the invitation went out, who attends, who has not replied, and a reminder to them. */
function Sent({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const { run, busy } = useStep()
  const [refusal, setRefusal] = useState<string>()
  const replies = useQuery(getMeetingRsvpsOptions({ path: { meetingId: m.id } }))
  const people = (replies.data?.people ?? []).filter((p) => p.userId !== m.organiser?.id)
  const left = waiting(people)
  const yes = people.filter((p) => p.answer && !p.stale && p.answer !== 'APOLOGIES').length
  const sentAt = m.invitation?.sentAt
  const lines = replies.data
    ? [
        [
          intl.formatMessage(omv.attending, { count: yes }),
          left.length
            ? intl.formatMessage(omv.notReplied, {
                count: left.length,
                names: intl.formatList(
                  left.map((p) => p.name),
                  { type: 'conjunction' },
                ),
              })
            : intl.formatMessage(om.everyoneReplied),
        ].join(' '),
      ]
    : []
  const remind = async () => {
    setRefusal(undefined)
    setRefusal(
      await run(
        () =>
          resendMeetingInvitations({
            path: { meetingId: m.id },
            headers: { 'Idempotency-Key': newIdempotencyKey() },
            body: { userIds: left.map((p) => p.userId) },
            throwOnError: true,
          }),
        intl.formatMessage(omv.reminded, { count: left.length }),
      ),
    )
  }
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone="info"
      icon={Send}
      title={sentAt ? intl.formatMessage(omv.sentOn, { date: shortDay(intl, sentAt) }) : intl.formatMessage(om.sending)}
      lines={lines}
      className="print:hidden"
      action={
        sentAt && left.length ? (
          <Button variant="outline" disabled={busy} onClick={() => void remind()}>
            {intl.formatMessage(om.remind)}
          </Button>
        ) : undefined
      }
    >
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </StateBanner>
  )
}

/** The organiser's, once the meeting has ended: read it through, then share what was agreed. */
function Share({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const { run, busy } = useStep()
  const [refusal, setRefusal] = useState<string>()
  const share = async () => {
    setRefusal(undefined)
    setRefusal(
      await run(
        () => shareMeetingAgreed({ path: { meetingId: m.id }, headers: ifMatch(m), throwOnError: true }),
        intl.formatMessage(om.shared),
      ),
    )
  }
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone="info"
      icon={Send}
      title={intl.formatMessage(om.shareTitle)}
      lines={[intl.formatMessage(omv.shareLine, { count: m.guests.length })]}
      className="print:hidden"
      action={
        <Button variant="submit" disabled={busy} onClick={() => void share()}>
          {intl.formatMessage(om.share)}
        </Button>
      }
    >
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </StateBanner>
  )
}

/** "Held on 4 Jan 2027", and whether what was agreed is shared. */
function Held({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const shared = m.agreedSharedAt
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone={shared ? 'ok' : 'neutral'}
      icon={shared ? CircleCheck : CalendarCheck}
      title={intl.formatMessage(omv.heldOn, { date: meetingDay(intl, m) })}
      lines={[
        shared
          ? organises(m)
            ? intl.formatMessage(om.youShared)
            : intl.formatMessage(omv.sharedBy, { name: m.organiser?.name ?? '', date: shortDay(intl, shared) })
          : intl.formatMessage(om.notShared),
      ]}
      className="print:hidden"
    />
  )
}
