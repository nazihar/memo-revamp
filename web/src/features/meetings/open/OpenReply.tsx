import { useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleHelp, CircleX, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { getMyMeetingRsvpOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse, MyRsvpResponse } from '@/api/generated/types.gen'
import { StateBanner } from '@/components/page/StateBanner'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { sm } from '../page/messages'
import { useAnswer } from '../replies/useAnswer'
import { offeredFor, type Answer } from '../replies/words'
import { om, omv } from './messages'
import { shortDay } from './words'

/** The answers as buttons: a meeting held one way asks only "Attend", one held both ways asks how. */
function answerLabel(answer: Answer, hybrid: boolean): MessageDescriptor {
  if (answer === 'APOLOGIES') return om.cannotAttend
  if (!hybrid) return om.attend
  return answer === 'REMOTE' ? om.attendOnline : om.attendInPerson
}

function answered(answer: Answer, hybrid: boolean): MessageDescriptor {
  if (answer === 'APOLOGIES') return om.youCannot
  if (!hybrid) return om.youAttend
  return answer === 'REMOTE' ? om.youAttendOnline : om.youAttendInPerson
}

/**
 * "Will you attend?" for someone invited to a meeting without a committee (board 4): who invited them, and one press to
 * answer. Answered, it says so with "Change my answer"; after a new date or time it asks again. From the start of the
 * meeting nothing is asked any more.
 */
export function OpenReply({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const mine = useQuery(getMyMeetingRsvpOptions({ path: { meetingId: m.id } }))
  if (mine.data) return <Question meeting={m} mine={mine.data} />
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone="info"
      icon={CircleHelp}
      title={intl.formatMessage(om.willYouAttend)}
      className="print:hidden"
    >
      {mine.isError ? <ErrorState error={mine.error} onRetry={() => void mine.refetch()} /> : <LoadingState rows={1} />}
    </StateBanner>
  )
}

function Question({ meeting: m, mine }: { meeting: MeetingResponse; mine: MyRsvpResponse }) {
  const intl = useIntl()
  const answer = useAnswer(m.id)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const title = useRef<HTMLParagraphElement>(null)
  const buttons = useRef<HTMLDivElement>(null)
  // The pressed button goes with the answer: the title takes the focus, or the answers when they are asked for again.
  const focus = useRef<'title' | 'buttons'>(undefined)
  useEffect(() => {
    const target =
      focus.current === 'title' ? title.current : focus.current ? buttons.current?.querySelector('button') : undefined
    if (!target) return
    target.focus()
    focus.current = undefined
  })
  const hybrid = m.mode === 'HYBRID'
  const asking = mine.canAnswer && (!mine.answer || mine.stale || changing)
  const name = m.organiser?.name ?? ''
  const sentAt = m.invitation?.sentAt
  const invited = sentAt
    ? intl.formatMessage(omv.invitedBy, { name, date: shortDay(intl, sentAt) })
    : intl.formatMessage(omv.invitedByOnly, { name })

  const choose = async (choice: Answer) => {
    setBusy(true)
    setRefusal(undefined)
    const result = await answer({ answer: choice, note: mine.note ?? null }, mine)
    setBusy(false)
    if (result.refusal !== undefined) {
      setRefusal(result.refusal)
      return
    }
    focus.current = 'title'
    setChanging(false)
  }

  // "Can't attend" first and quiet, the yes last and filled, where a banner's main button is.
  const offered = [...(mine.offered.length ? mine.offered : offeredFor(m.mode))].sort(
    (a, b) => Number(b === 'APOLOGIES') - Number(a === 'APOLOGIES'),
  )
  const no = mine.answer === 'APOLOGIES'
  const asked: MessageDescriptor = mine.stale ? om.moved : om.willYouAttend
  const words: MessageDescriptor = asking ? asked : mine.answer ? answered(mine.answer, hybrid) : om.running
  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone={asking ? (mine.stale ? 'warn' : 'info') : no ? 'neutral' : 'ok'}
      icon={asking ? (mine.stale ? TriangleAlert : CircleHelp) : no ? CircleX : CircleCheck}
      title={intl.formatMessage(words)}
      titleRef={title}
      lines={asking ? [invited] : mine.canAnswer ? [intl.formatMessage(om.canChange)] : [invited]}
      className="print:hidden"
      action={
        asking ? (
          <div
            ref={buttons}
            role="group"
            aria-label={intl.formatMessage(om.willYouAttend)}
            className="flex flex-wrap gap-2 max-sm:*:flex-1"
          >
            {offered.map((choice) => (
              <Button
                key={choice}
                variant={choice === 'APOLOGIES' ? 'outline' : 'default'}
                className="h-auto whitespace-normal"
                disabled={busy}
                onClick={() => void choose(choice)}
              >
                {intl.formatMessage(answerLabel(choice, hybrid))}
              </Button>
            ))}
          </div>
        ) : mine.canAnswer ? (
          <Button
            variant="outline"
            onClick={() => {
              focus.current = 'buttons'
              setChanging(true)
            }}
          >
            {intl.formatMessage(om.change)}
          </Button>
        ) : undefined
      }
    >
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </StateBanner>
  )
}
