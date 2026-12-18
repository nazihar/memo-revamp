import { lazy, Suspense, useId, useState } from 'react'
import { useIntl } from 'react-intl'
import type { MeetingSummaryResponse, MyRsvpResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { rm, rmv } from './messages'
import { useAnswer, useMyAnswer } from './useAnswer'
import { answerRefusal, offeredFor, type Answer } from './words'

/**
 * The apologies dialog brings the form kit (TanStack Form, the fields and their popups): it loads when someone chooses
 * to send apologies, while their answer is read, not with Home (NFR P5).
 */
const loadApologies = () => import('./ApologiesDialog')
const ApologiesDialog = lazy(async () => ({ default: (await loadApologies()).ApologiesDialog }))

/**
 * The answer on a "My meetings" row (flow V6; the MyMeetings boards, 2026-12-17): "You said: Yes, in person" or "You
 * sent your apologies", quiet; while the meeting may be answered and has no current answer, "Will you attend?" (or
 * "Reply again: the time changed") with the answers its mode offers as small buttons, "Apologies" last ([titleId] names
 * the meeting for them). A yes is saved at once; Apologies opens its dialog with the alternate (flow V3). Changing an
 * answer is on the meeting page. Under a "Your answer" column ([column]) the answer alone ("Yes, in person"); on a
 * phone ([phone]) each button keeps its words on one line, and whole buttons wrap.
 */
export function CardReply({
  meeting: m,
  titleId,
  phone = false,
  column = false,
}: {
  meeting: MeetingSummaryResponse
  titleId: string
  phone?: boolean
  column?: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const answer = useAnswer(m.id)
  const loadMine = useMyAnswer(m.id)
  const questionId = useId()
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const [apologizing, setApologizing] = useState<MyRsvpResponse>()
  const r = m.rsvp
  if (!r || m.status === 'DRAFT' || m.status === 'CANCELLED') return null
  const asking = r.canAnswer && (!r.answer || r.stale)
  const line =
    r.answer && !r.stale
      ? r.answer === 'APOLOGIES'
        ? intl.formatMessage(rm.sentApologies)
        : column
          ? intl.formatMessage(rm[r.answer])
          : intl.formatMessage(rmv.youSaid, { answer: intl.formatMessage(rm[r.answer]) })
      : !r.canAnswer
        ? null
        : r.stale
          ? intl.formatMessage(rm.replyAgain)
          : intl.formatMessage(rm.title)
  if (!line) return null

  const choose = async (choice: Answer) => {
    setBusy(true)
    setRefusal(undefined)
    try {
      if (choice === 'APOLOGIES') {
        const [mine] = await Promise.all([loadMine(), loadApologies()])
        setApologizing(mine)
        return
      }
      const result = await answer({ answer: choice })
      if (result.refusal !== undefined) setRefusal(result.refusal)
      else toast.show(intl.formatMessage(rm.saved), 'success')
    } catch (problem) {
      setRefusal(answerRefusal(intl, terms, problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p
        id={questionId}
        className={
          asking ? 'text-xs font-semibold text-status-warn-fg' : cn('text-[0.8125rem]', !column && 'text-text-2')
        }
      >
        {line}
      </p>
      {asking ? (
        <div role="group" aria-labelledby={`${questionId} ${titleId}`} className="flex flex-wrap gap-1.5">
          {offeredFor(m.mode).map((choice) => (
            <Button
              key={choice}
              variant="outline"
              size="sm"
              className={cn('h-auto', phone ? 'whitespace-nowrap' : 'whitespace-normal')}
              disabled={busy}
              onClick={() => void choose(choice)}
            >
              {intl.formatMessage(choice === 'APOLOGIES' ? rm.apologiesShort : rm[choice])}
            </Button>
          ))}
        </div>
      ) : null}
      {refusal ? (
        <p role="alert" className="text-sm text-destructive">
          {refusal}
        </p>
      ) : null}
      {apologizing ? (
        <Suspense fallback={null}>
          <ApologiesDialog
            mine={apologizing}
            onSend={async (alternateAttends, note) => {
              const result = await answer({ answer: 'APOLOGIES', alternateAttends, note }, apologizing)
              if (result.refusal !== undefined) return result.refusal
              const alternate = result.mine.alternateStandingIn ? result.mine.alternate?.name : undefined
              toast.show(
                alternate
                  ? intl.formatMessage(rmv.alternateAsked, { name: alternate })
                  : intl.formatMessage(rm.apologiesSaved),
                'success',
              )
              setApologizing(undefined)
              return undefined
            }}
            onClose={() => {
              setApologizing(undefined)
            }}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
