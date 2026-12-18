import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleHelp, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMyMeetingRsvpOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse, MyRsvpResponse } from '@/api/generated/types.gen'
import { StateBanner } from '@/components/page/StateBanner'
import { STATE_EDGE, type StateTone } from '@/components/page/state-tones'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useAppForm, useFormSubmit } from '@/components/ui/form'
import { NoteField } from '@/features/meetings/declarations/fields'
import { atMost } from '@/features/meetings/declarations/validators'
import { cn } from '@/lib/utils'
import { sm, smv } from '../page/messages'
import { ApologiesDialog, MAX_NOTE } from './ApologiesDialog'
import { rm, rmv } from './messages'
import { useAnswer } from './useAnswer'
import { BIG, howWords, meetingWhen, offeredFor, shortWhen, type Answer } from './words'

/**
 * "Will you attend?" on the meeting page (flow V2–V4) for whoever answers the meeting (a member, an alternate standing
 * in, a guest; `rsvp` on the meeting), said in the page's banner (the `Meeting` boards, 2026-12-16): the answers the
 * meeting's mode offers as large buttons in it, a yes saved at once and apologies through their dialog (V3, with the
 * alternate), with the reply-by date and that a calendar's Accept and Decline do not reach the secretary. Answered, it
 * says "You said: Yes, online" with when, "Change my answer" and the note for the secretary. After a new date or time
 * it asks again: "The meeting moved: will you still attend?" (V4). From the start of the meeting the answer is shown
 * without changes.
 */
export function WillYouAttend({ meeting: m }: { meeting: MeetingResponse }) {
  const shown = m.rsvp != null && m.status !== 'DRAFT' && m.status !== 'CANCELLED'
  const mine = useQuery({ ...getMyMeetingRsvpOptions({ path: { meetingId: m.id } }), enabled: shown })
  if (!shown) return null
  // One banner throughout, so the region stays the same while the answer loads.
  return (
    <Question
      meeting={m}
      mine={mine.data}
      waiting={
        mine.isPending ? (
          <LoadingState rows={1} />
        ) : mine.isError ? (
          <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />
        ) : null
      }
    />
  )
}

function Question({
  meeting: m,
  mine,
  waiting,
}: {
  meeting: MeetingResponse
  mine: MyRsvpResponse | undefined
  waiting: ReactNode
}) {
  const intl = useIntl()
  const answer = useAnswer(m.id)
  const [changing, setChanging] = useState(false)
  const [apologizing, setApologizing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const [done, setDone] = useState<string>()
  // The note for the secretary opens on request (the `Meeting` boards, 2026-12-17), or open when there is one.
  const [noteOpen, setNoteOpen] = useState(false)
  // Where focus goes after the next render: to the banner's title (the saved answer), or to the answers.
  const focus = useRef<'result' | 'answers' | undefined>(undefined)
  const setFocus = (to: 'result' | 'answers') => {
    focus.current = to
  }
  const resultRef = useRef<HTMLParagraphElement>(null)
  const answersRef = useRef<HTMLDivElement>(null)

  // The wanted target may not be drawn yet (the answer is saved, then the meeting reloads): keep asking until it is,
  // so focus never falls to the page (WCAG 2.4.3; CI showed it on a busy runner).
  useEffect(() => {
    const target =
      focus.current === 'result'
        ? resultRef.current
        : focus.current === 'answers'
          ? answersRef.current?.querySelector<HTMLButtonElement>('button')
          : null
    if (!target) return
    target.focus()
    focus.current = undefined
  })

  if (!mine) {
    return (
      <StateBanner
        label={intl.formatMessage(sm.whereItStands)}
        tone="info"
        icon={CircleHelp}
        title={intl.formatMessage(rm.title)}
        titleRef={resultRef}
        className="print:hidden"
      >
        {waiting}
      </StateBanner>
    )
  }
  const asking = mine.canAnswer && (!mine.answer || mine.stale || changing)
  const offered = mine.offered.length ? mine.offered : offeredFor(m.mode)
  const stale = Boolean(mine.answer && mine.stale && mine.forStartsAt)

  const send = async (body: { answer: Answer; alternateAttends?: boolean; note?: string | null }, saved: string) => {
    setBusy(true)
    setRefusal(undefined)
    setDone(undefined)
    try {
      const result = await answer(body, mine)
      if (result.refusal !== undefined) return result.refusal
      setChanging(false)
      const alternate = result.mine.alternateStandingIn ? result.mine.alternate?.name : undefined
      setDone(
        body.answer === 'APOLOGIES' && alternate && !mine.alternateStandingIn
          ? intl.formatMessage(rmv.alternateAsked, { name: alternate })
          : saved,
      )
      setFocus('result')
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const choose = async (choice: Answer) => {
    if (choice === 'APOLOGIES') {
      setApologizing(true)
      return
    }
    const refused = await send({ answer: choice, note: mine.note ?? null }, intl.formatMessage(rm.saved))
    if (refused) setRefusal(refused)
  }

  const replyBy = mine.replyBy
    ? intl.formatDate(`${mine.replyBy}T00:00:00Z`, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : undefined
  const staleWas =
    stale && mine.answer && mine.forStartsAt
      ? intl.formatMessage(rmv.staleWas, {
          answer: intl.formatMessage(rm[mine.answer]),
          when: meetingWhen(intl, mine.forStartsAt, m.timeZone),
        })
      : undefined
  const standingIn = mine.standingInFor
    ? intl.formatMessage(rmv.standingInFor, { name: mine.standingInFor.name })
    : undefined

  // What the banner says: asked (again), answered, or not answered once answers have closed.
  let tone: StateTone
  let Icon = CircleHelp
  let title: string
  const lines: ReactNode[] = standingIn ? [standingIn] : []
  if (asking && stale && !changing) {
    tone = 'warn'
    Icon = TriangleAlert
    title = intl.formatMessage(sm.moved)
    if (staleWas) lines.push(staleWas)
  } else if (asking) {
    tone = 'info'
    title = intl.formatMessage(rm.title)
    if (replyBy) lines.push(intl.formatMessage(rmv.replyBy, { date: replyBy }))
    if (!changing) lines.push(intl.formatMessage(rm.calendarHint))
  } else if (mine.answer) {
    const at = mine.answeredAt ? shortWhen(intl, mine.answeredAt) : undefined
    tone = mine.answer === 'APOLOGIES' ? 'neutral' : 'ok'
    Icon = CircleCheck
    title =
      mine.answer === 'APOLOGIES'
        ? intl.formatMessage(rm.sentApologies)
        : intl.formatMessage(rmv.youSaid, { answer: intl.formatMessage(rm[mine.answer]) })
    if (staleWas) lines.push(staleWas)
    else if (at) lines.push(intl.formatMessage(smv.answeredOn, { at }))
    if (mine.answer === 'APOLOGIES' && mine.alternateAttends) {
      lines.push(
        mine.alternateStandingIn && mine.alternate
          ? intl.formatMessage(rmv.alternateAttends, { name: mine.alternate.name })
          : intl.formatMessage(rm.alternateNotStanding),
      )
    }
    if (mine.recordedBy && mine.how && mine.how !== 'IN_APP') {
      lines.push(intl.formatMessage(rmv.recordedBy, { name: mine.recordedBy.name, how: howWords(intl, mine.how) }))
    }
    lines.push(intl.formatMessage(mine.canAnswer ? sm.canChange : rm.closed))
  } else {
    tone = 'neutral'
    title = intl.formatMessage(rm.noReply)
    if (m.status === 'IN_PROGRESS') lines.push(intl.formatMessage(rm.closed))
  }
  const canChange = mine.canAnswer && mine.answer && !mine.stale && !changing

  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone={tone}
      icon={Icon}
      title={title}
      lines={lines}
      titleRef={resultRef}
      className="print:hidden"
      action={
        canChange ? (
          <Button
            variant="outline"
            onClick={() => {
              setDone(undefined)
              setChanging(true)
              setFocus('answers')
            }}
          >
            {intl.formatMessage(rm.changeAnswer)}
          </Button>
        ) : undefined
      }
    >
      {asking ? (
        <div className="flex flex-col gap-2 sm:ps-[50px]">
          <div
            ref={answersRef}
            role="group"
            aria-label={intl.formatMessage(rm.title)}
            className="flex flex-wrap gap-2 max-sm:flex-col"
          >
            {offered.map((choice) => (
              <Button
                key={choice}
                variant={changing && !mine.stale && mine.answer === choice ? 'default' : 'outline'}
                aria-pressed={changing && !mine.stale ? mine.answer === choice : undefined}
                className={BIG}
                disabled={busy}
                onClick={() => void choose(choice)}
              >
                {intl.formatMessage(rm[choice])}
              </Button>
            ))}
          </div>
          {changing ? (
            <div>
              <Button
                variant="ghost"
                onClick={() => {
                  setChanging(false)
                  setFocus('result')
                }}
              >
                {intl.formatMessage(rm.keepAnswer)}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {canChange ? (
        noteOpen || mine.note ? (
          <div className={cn('border-t pt-2.5', STATE_EDGE[tone])}>
            <NoteForm
              key={mine.version ?? 0}
              mine={mine}
              focusOnMount={noteOpen && !mine.note}
              onSave={(note) =>
                send(
                  { answer: mine.answer ?? 'APOLOGIES', alternateAttends: mine.alternateAttends, note },
                  intl.formatMessage(rm.noteSaved),
                )
              }
            />
          </div>
        ) : (
          <div>
            <Button
              variant="outline"
              onClick={() => {
                setNoteOpen(true)
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(rm.addNote)}
            </Button>
          </div>
        )
      ) : null}
      {refusal ? (
        <p
          role="alert"
          className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-fg"
        >
          {refusal}
        </p>
      ) : null}
      <p role="status" className="text-sm text-status-ok-fg empty:hidden">
        {done}
      </p>
      {apologizing ? (
        <ApologiesDialog
          mine={mine}
          onSend={async (alternateAttends, note) => {
            const refused = await send(
              { answer: 'APOLOGIES', alternateAttends, note },
              intl.formatMessage(rm.apologiesSaved),
            )
            if (!refused) setApologizing(false)
            return refused
          }}
          onClose={() => {
            setApologizing(false)
          }}
        />
      ) : null}
    </StateBanner>
  )
}

/**
 * "A note for the secretary (optional)", saved with the answer as it is: the kit's form (redesign E02 T6c), with the
 * length rule and a refusal said under the note.
 */
function NoteForm({
  mine,
  onSave,
  focusOnMount = false,
}: {
  mine: MyRsvpResponse
  onSave: (note: string | null) => Promise<string | undefined>
  /** Opened by "Add a note for the secretary": the box takes focus. */
  focusOnMount?: boolean
}) {
  const intl = useIntl()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusOnMount) box.current?.querySelector('textarea')?.focus()
  }, [focusOnMount])
  const form = useAppForm({ defaultValues: { note: mine.note ?? '' } })
  const { ref, submit, busy } = useFormSubmit(form)
  const note = useSelector(form.store, (st) => st.values.note)
  const changed = note.trim() !== (mine.note ?? '')
  return (
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(async (value) => {
          const refused = await onSave(value.note.trim() || null)
          return refused ? { fields: { note: refused } } : undefined
        })
      }}
    >
      <div ref={box}>
        <form.AppField name="note" validators={{ onDynamic: atMost(MAX_NOTE, intl.formatMessage(rm.noteHint)) }}>
          {(field) => (
            <NoteField
              label={intl.formatMessage(rm.noteLabel)}
              optionalLabel={intl.formatMessage(rm.optional)}
              // The hint is the rule; once broken it is the error instead, said once.
              hint={field.state.meta.errors.length ? undefined : intl.formatMessage(rm.noteHint)}
            />
          )}
        </form.AppField>
      </div>
      {changed ? (
        <div>
          <Button type="submit" variant="outline" disabled={busy}>
            {intl.formatMessage(rm.saveNote)}
          </Button>
        </div>
      ) : null}
    </form>
  )
}
