import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Clock3, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingCommitteeOptions } from '@/api/generated/@tanstack/react-query.gen'
import { withdrawCommitteeRequest } from '@/api/generated/sdk.gen'
import type { LinkedMeetingResponse, MeetingResponse } from '@/api/generated/types.gen'
import { StateBanner } from '@/components/page/StateBanner'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { useStep } from '../open/use-step'
import { omv } from '../open/messages'
import { organises } from '../open/words'
import { fm, fmv } from './messages'

const useCommitteeState = (meetingId: string) => useQuery(getMeetingCommitteeOptions({ path: { meetingId } }))

/** What the organiser asked of a committee: waiting for its secretary, or declined and why. */
export function CommitteeRequestBanner({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const { run, busy } = useStep()
  const [refusal, setRefusal] = useState<string>()
  const request = useCommitteeState(m.id).data?.request
  if (!organises(m) || !request || m.status === 'CANCELLED') return null
  if (request.status === 'DECLINED') {
    const title = intl.formatMessage(fmv.declinedBy, { committee: request.committee })
    return (
      <StateBanner
        label={title}
        tone="warn"
        icon={Undo2}
        title={title}
        lines={[intl.formatMessage(omv.reason, { reason: request.reason ?? '' })]}
        className="print:hidden"
      />
    )
  }
  if (request.status !== 'PENDING') return null
  const title = intl.formatMessage(fmv.waiting, { committee: request.committee })
  const takeBack = async () => {
    setRefusal(undefined)
    setRefusal(
      await run(
        () => withdrawCommitteeRequest({ path: { meetingId: m.id }, throwOnError: true }),
        intl.formatMessage(fm.takenBack),
      ),
    )
  }
  return (
    <StateBanner
      label={title}
      tone="info"
      icon={Clock3}
      title={title}
      className="print:hidden"
      action={
        <Button variant="outline" disabled={busy} onClick={() => void takeBack()}>
          {intl.formatMessage(fm.takeBack)}
        </Button>
      }
    >
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </StateBanner>
  )
}

/** The meetings linked with this one as rows of "About this meeting", drawn by the card's own [row]. */
export function LinkedMeetings({
  meetingId,
  row,
}: {
  meetingId: string
  row: (key: string, label: string, children: ReactNode) => ReactNode
}) {
  const intl = useIntl()
  const state = useCommitteeState(meetingId).data
  const link = (m: LinkedMeetingResponse) => (
    <Link
      key={m.meetingId}
      to="/meetings/$meetingId"
      params={{ meetingId: m.meetingId }}
      className="w-fit underline underline-offset-4"
    >
      {m.name ?? m.committee ?? intl.formatMessage(fm.aMeeting)}
    </Link>
  )
  return (
    <>
      {state?.continuedIn.length
        ? row('continuedIn', intl.formatMessage(fm.continuedIn), state.continuedIn.map(link))
        : null}
      {state?.continues ? row('continues', intl.formatMessage(fm.continues), link(state.continues)) : null}
    </>
  )
}
