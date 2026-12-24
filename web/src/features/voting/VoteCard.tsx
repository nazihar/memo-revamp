import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Clock3, Info, Lock, Users, Vote, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { castBallot, castCastingVote } from '@/api/generated/sdk.gen'
import type { MeetingResponse, VoteResponse } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { ag } from '@/features/autograph/messages'
import { PlacedSignature } from '@/features/autograph/PlacedSignature'
import { signatureChanged, useMySignature } from '@/features/autograph/saved'
import type { OutcomeChoice } from '@/features/decisions/shared'
import { useInDirectorFrame } from '@/features/director/mode'
import { useLiveAgenda } from '@/features/meetings/live/live-agenda'
import { ballotBody, inWriting } from './ballot'
import { ifMatch, refreshVotes, stale, useKeyedWrite, voteRefusal, type Choice, type Names } from './data'
import { um, umv } from './member-messages'
import { vm, vmv } from './messages'
import { ruleLine } from './rule-words'
import { Callout, MotionBlock, ResultBox } from './VotePanel'
import { stateTone, stateWord } from './words'

type Form = VoteResponse['form']

/** A form's choices in its own words: For, Against, Abstain; Approve…; I consent, I do not consent (no abstaining). */
function choicesOf(intl: IntlShape, form: Form): { choice: Choice; label: string }[] {
  if (form === 'WRITTEN_CONSENT') {
    return [
      { choice: 'FOR', label: intl.formatMessage(um.consent) },
      { choice: 'AGAINST', label: intl.formatMessage(um.notConsent) },
    ]
  }
  if (form === 'APPROVAL') {
    return [
      { choice: 'FOR', label: intl.formatMessage(um.approve) },
      { choice: 'AGAINST', label: intl.formatMessage(um.notApprove) },
      { choice: 'ABSTAIN', label: intl.formatMessage(vm.ABSTAIN) },
    ]
  }
  return (['FOR', 'AGAINST', 'ABSTAIN'] as const).map((choice) => ({ choice, label: intl.formatMessage(vm[choice]) }))
}

function askOf(intl: IntlShape, form: Form): string {
  if (form === 'WRITTEN_CONSENT') return intl.formatMessage(um.doYouConsent)
  if (form === 'APPROVAL') return intl.formatMessage(um.doYouApprove)
  return intl.formatMessage(um.howDoYouVote)
}

const WHY = {
  NOT_VOTING: um.whyNOT_VOTING,
  STEPPED_OUT: um.whySTEPPED_OUT,
  NOT_PRESENT: um.whyNOT_PRESENT,
  NON_VOTING_SEAT: um.whyNON_VOTING_SEAT,
  NO_SEAT: um.whyNO_SEAT,
  SEAT_TAKEN: um.whySEAT_TAKEN,
  RECUSED: um.whyRECUSED,
} as const

/** A line with a green tick: "You voted For at 09:49. You cannot change your vote." */
function Done({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
      <span>{children}</span>
    </p>
  )
}

/**
 * A member's vote on an item (Phase 5 E05 T9): in a meeting, the card under the item on the agenda (board B3); on a
 * circulation, the item's own lines (board B4). The motion, then what the member may do now: the three plain choices
 * (colour only on results), what they voted, why they are not voting, the chair's casting vote, the result or the
 * cancellation. A recused member is not shown the vote at all (the item says why).
 */
export function MemberVote({
  meeting: m,
  vote,
  item,
  number,
  title,
  names,
  outcomes,
}: {
  meeting: MeetingResponse
  vote: VoteResponse
  /** "item 5", inside sentences. */
  item: string
  /** The item's number and title, for the confirmation. */
  number: string | null | undefined
  title: string
  names: Names
  outcomes: OutcomeChoice[]
}) {
  const intl = useIntl()
  const circulation = m.kind === 'CIRCULATION'
  const [pending, setPending] = useState<Choice>()
  const [casting, setCasting] = useState<'FOR' | 'AGAINST'>()
  // The presenter's screen may be on show to the room (L3): the choices wait behind "Vote here".
  const presenting = useLiveAgenda()?.presenter === true
  const [here, setHere] = useState(false)
  const choicesRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (here) choicesRef.current?.querySelector('button')?.focus()
  }, [here])
  // After a ballot or a casting vote the button pressed is gone: focus goes to the card, not to the top of the page.
  const cardRef = useRef<HTMLElement & HTMLDivElement>(null)
  const [refocus, setRefocus] = useState(0)
  useEffect(() => {
    if (refocus) cardRef.current?.focus({ preventScroll: true })
  }, [refocus])
  const me = vote.me
  const choices = choicesOf(intl, vote.form)
  const word = (choice: Choice | undefined) => choices.find((c) => c.choice === choice)?.label ?? ''
  const at = (iso: string) =>
    circulation
      ? intl.formatDate(iso, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: m.timeZone,
        })
      : intl.formatTime(iso, { timeStyle: 'short', timeZone: m.timeZone })
  const progress = vote.progress
  const count = progress ? (
    <p className="text-meta text-muted-foreground">
      {intl.formatMessage(vmv.votedOf, { voted: progress.voted, of: progress.of })}
    </p>
  ) : null

  let body: ReactNode = null
  if (vote.state === 'OPEN') {
    const ballot = me.ballot
    if (ballot) {
      const holder = ballot.forUserId ? names(ballot.forUserId) : undefined
      const time = at(ballot.castAt)
      const line =
        ballot.how !== 'IN_APP' && ballot.recordedBy
          ? intl.formatMessage(umv.recordedFor, {
              name: names(ballot.recordedBy) ?? '',
              time,
              how: ballot.how,
              choice: word(ballot.choice),
            })
          : vote.secret || !ballot.choice
            ? holder
              ? intl.formatMessage(umv.votedSecretFor, { holder, time })
              : intl.formatMessage(umv.votedSecret, { time })
            : holder
              ? intl.formatMessage(umv.votedOpenFor, { choice: word(ballot.choice), holder, time })
              : intl.formatMessage(umv.votedOpen, { choice: word(ballot.choice), time })
      body = (
        <>
          <Done>{line}</Done>
          {vote.secret ? <p className="text-meta text-text-2">{intl.formatMessage(um.secretDone)}</p> : null}
          {count}
          {circulation ? null : <p className="text-meta text-muted-foreground">{intl.formatMessage(um.resultLater)}</p>}
        </>
      )
    } else if (me.seatVoted) {
      body = (
        <>
          <Done>{intl.formatMessage(um.seatVoted)}</Done>
          {count}
        </>
      )
    } else if (me.eligible) {
      body = (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-semibold">{askOf(intl, vote.form)}</strong>
            {vote.secret ? (
              <Badge tone="muted" icon={Lock}>
                {intl.formatMessage(vm.secretBallot)}
              </Badge>
            ) : null}
          </div>
          {presenting && !here ? (
            <Callout icon={Info}>
              <p className="font-semibold">{intl.formatMessage(um.presenting)}</p>
              <p className="text-meta text-text-2">{intl.formatMessage(um.presentingLine)}</p>
              <div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setHere(true)
                  }}
                >
                  {intl.formatMessage(um.voteHere)}
                </Button>
              </div>
            </Callout>
          ) : (
            <div
              ref={choicesRef}
              role="group"
              aria-label={intl.formatMessage(um.yourVote)}
              className="grid w-fit auto-cols-fr grid-flow-col gap-2 max-sm:w-full max-sm:grid-flow-row"
            >
              {choices.map((c) => (
                <Button
                  key={c.choice}
                  variant="outline"
                  size="lg"
                  // Plain and all as wide as each other, whatever their words (feature updates, item 9).
                  className="min-w-32 director:text-base"
                  aria-label={intl.formatMessage(umv.choiceAria, { choice: c.label, item })}
                  onClick={() => {
                    setPending(c.choice)
                  }}
                >
                  {c.label}
                </Button>
              ))}
            </div>
          )}
          {vote.secret ? (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(um.secretSealed)}</p>
          ) : null}
          {count}
        </div>
      )
    } else {
      body = (
        <>
          <Callout icon={Info}>
            <p className="font-semibold">{intl.formatMessage(um.notYou)}</p>
            {me.reason ? <p className="text-meta text-text-2">{intl.formatMessage(WHY[me.reason])}</p> : null}
          </Callout>
          {count}
        </>
      )
    }
  } else if (vote.state === 'AWAITING_CASTING_VOTE' && vote.tie) {
    const head = intl.formatMessage(umv.tiedHead, { for: vote.tie.votesFor, against: vote.tie.votesAgainst })
    body = me.casting ? (
      <>
        <Callout tone="warn" icon={Users}>
          <p className="font-semibold">{head}</p>
          <p className="text-meta text-text-2">{intl.formatMessage(um.castingLead)}</p>
        </Callout>
        <div
          role="group"
          aria-label={intl.formatMessage(um.yourCasting)}
          className="grid w-fit auto-cols-fr grid-flow-col gap-2 max-sm:w-full max-sm:grid-flow-row"
        >
          {(['FOR', 'AGAINST'] as const).map((c) => (
            <Button
              key={c}
              variant="outline"
              size="lg"
              className="min-w-32 director:text-base"
              onClick={() => {
                setCasting(c)
              }}
            >
              {intl.formatMessage(c === 'FOR' ? um.castFor : um.castAgainst)}
            </Button>
          ))}
        </div>
      </>
    ) : (
      <Callout tone="warn" icon={Users}>
        <p className="font-semibold">{head}</p>
        <p className="text-meta text-text-2">
          {intl.formatMessage(umv.tiedWait, {
            name: names(vote.tie.chairId) ?? 'none',
            role: vote.tie.chairRole ?? 'CHAIR',
          })}
        </p>
      </Callout>
    )
  } else if (vote.state === 'CLOSED' && vote.result) {
    const r = vote.result
    const decided = r.decisionId
      ? r.outcome === 'CARRIED'
        ? vote.carriedOutcome
        : vote.notCarried === 'REJECT'
          ? 'REJECTED'
          : undefined
      : undefined
    const label = decided ? (outcomes.find((o) => o.kind === decided)?.label ?? decided) : undefined
    body = (
      <ResultBox vote={vote} names={names}>
        <p className="text-meta">
          {label
            ? intl.formatMessage(umv.decisionLine, {
                outcome: () => (
                  <strong key="o" className="font-semibold">
                    {label}
                  </strong>
                ),
              })
            : intl.formatMessage(um.undecided)}
        </p>
      </ResultBox>
    )
  } else if (vote.state === 'CANCELLED') {
    body = (
      <Callout icon={X}>
        <p className="font-semibold">{intl.formatMessage(um.cancelled)}</p>
      </Callout>
    )
  }

  const dialogs = (
    <>
      {pending ? (
        <ConfirmBallot
          vote={vote}
          choice={pending}
          label={word(pending)}
          item={item}
          number={number ?? 'none'}
          title={title}
          circulation={circulation}
          onClose={() => {
            setPending(undefined)
          }}
          onDone={() => {
            setPending(undefined)
            setRefocus((n) => n + 1)
          }}
        />
      ) : null}
      {casting && vote.tie ? (
        <CastingDialog
          vote={vote}
          choice={casting}
          onClose={() => {
            setCasting(undefined)
          }}
          onDone={() => {
            setCasting(undefined)
            setRefocus((n) => n + 1)
          }}
        />
      ) : null}
    </>
  )

  if (circulation) {
    return (
      <div
        ref={cardRef}
        tabIndex={-1}
        role="group"
        aria-label={intl.formatMessage(vmv.panelTitleItem, { item })}
        className="flex flex-col gap-2.5 focus:outline-none focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MotionBlock vote={vote} outcomes={outcomes} circulation />
        {body}
        {dialogs}
      </div>
    )
  }
  const open = vote.state === 'OPEN' || vote.state === 'AWAITING_CASTING_VOTE'
  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      aria-label={intl.formatMessage(vmv.panelTitleItem, { item })}
      className="flex flex-col gap-3 rounded-[10px] border border-info-border bg-background px-4 py-3.5 focus:outline-none focus-visible:outline-2 focus-visible:outline-ring max-sm:p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Vote aria-hidden="true" className="size-4 text-info-fg" />
        <h3 className="text-sm font-semibold">{intl.formatMessage(vm.panelTitle)}</h3>
        <Badge
          tone={stateTone(vote.state)}
          {...(open ? { icon: Clock3 } : vote.state === 'CANCELLED' ? { icon: X } : {})}
        >
          {stateWord(intl, vote.state)}
        </Badge>
      </div>
      <MotionBlock vote={vote} outcomes={outcomes} />
      {vote.rule ? <p className="text-meta text-muted-foreground">{ruleLine(intl, vote.rule, true)}</p> : null}
      {body}
      {dialogs}
    </section>
  )
}

/** "You are voting For. You cannot change your vote." Then the step-up when the second factor is not fresh, then done. */
function ConfirmBallot({
  vote,
  choice,
  label,
  item,
  number,
  title,
  circulation,
  onClose,
  onDone,
}: {
  vote: VoteResponse
  choice: Choice
  label: string
  item: string
  number: string
  title: string
  circulation: boolean
  onClose: () => void
  /** The ballot was cast. */
  onDone: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const withStepUp = useWithStepUp()
  const inFrame = useInDirectorFrame()
  // An open answer in writing prints the member's signature on the decision's last page; a secret ballot never does.
  const signs = inWriting(vote)
  const mine = useMySignature(signs)
  return (
    <FormDialog
      large={inFrame}
      waiting={signs && !mine.data}
      // A secret ballot's choice is not in the title or on the button (the screen may be on show): once, in the body.
      title={
        vote.secret
          ? intl.formatMessage(um.confirmSecretTitle)
          : intl.formatMessage(umv.confirmTitle, { choice: label })
      }
      description={intl.formatMessage(um.confirmLead)}
      submitLabel={
        vote.secret
          ? intl.formatMessage(um.confirmSecretSubmit)
          : circulation
            ? label
            : intl.formatMessage(umv.confirmSubmit, { choice: label })
      }
      cancelLabel={intl.formatMessage(um.goBack)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        const body = signs ? { ...ballotBody(choice), signatureId: mine.data?.id ?? null } : ballotBody(choice)
        try {
          await write([vote.id, body], (key) =>
            withStepUp(() =>
              castBallot({ path: { voteId: vote.id }, headers: { 'Idempotency-Key': key }, body, throwOnError: true }),
            ),
          )
          await refreshVotes(queryClient, vote.meetingId, vote.id)
          toast.show(
            circulation
              ? intl.formatMessage(umv.recordedOnItem, { item })
              : vote.secret
                ? intl.formatMessage(um.recordedSecret)
                : intl.formatMessage(umv.recordedChoice, { choice: label }),
            'success',
          )
          onDone()
          return undefined
        } catch (problem) {
          // The step-up was cancelled: nothing was sent; the member may confirm again.
          if (problemType(problem) === PROBLEM.stepUpRequired) return {}
          if (signatureChanged(queryClient, problem)) return intl.formatMessage(ag.changed)
          if (stale(problem)) await refreshVotes(queryClient, vote.meetingId, vote.id)
          return ballotRefusal(intl, problem, circulation)
        }
      }}
      onClose={onClose}
    >
      {vote.secret ? <p className="text-sm">{intl.formatMessage(umv.confirmSecretChoice, { choice: label })}</p> : null}
      <p className="text-sm text-text-2">{intl.formatMessage(umv.confirmItem, { number, title })}</p>
      {signs ? (
        <PlacedSignature
          title={intl.formatMessage(um.whatGoesOn)}
          time={intl.formatMessage(ag.timeAddedAnswer)}
          placing={mine.data && { signatureId: mine.data.id ?? null, name: mine.data.name }}
          failed={mine.isError}
          onRetry={() => void mine.refetch()}
        />
      ) : null}
    </FormDialog>
  )
}

function ballotRefusal(intl: IntlShape, problem: unknown, circulation: boolean): string {
  if (isProblem(problem)) {
    switch (problem.reason) {
      case 'VOTE_NOT_OPEN':
      case 'WRONG_STATE':
        return intl.formatMessage(circulation ? um.refusedDeadline : um.refusedClosed)
      case 'ALREADY_VOTED':
        return intl.formatMessage(um.refusedVoted)
      case 'NOT_ELIGIBLE':
      case 'RECUSED':
        return intl.formatMessage(um.refusedNotEligible)
    }
    if (problem.status === 404) return intl.formatMessage(um.refusedNotEligible)
  }
  return voteRefusal(intl, problem)
}

/** The chair's casting vote on a tie: always through the step-up; it decides the motion and is minuted. */
function CastingDialog({
  vote,
  choice,
  onClose,
  onDone,
}: {
  vote: VoteResponse
  choice: 'FOR' | 'AGAINST'
  onClose: () => void
  /** The casting vote was given. */
  onDone: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const write = useKeyedWrite()
  const withStepUp = useWithStepUp()
  const inFrame = useInDirectorFrame()
  const tie = vote.tie
  return (
    <FormDialog
      large={inFrame}
      title={intl.formatMessage(umv.castingTitle, { choice })}
      description={intl.formatMessage(umv.castingTieLead, {
        for: tie?.votesFor ?? 0,
        against: tie?.votesAgainst ?? 0,
      })}
      submitLabel={intl.formatMessage(um.castingSubmit)}
      cancelLabel={intl.formatMessage(um.goBack)}
      onSubmit={async (): Promise<Refusal | undefined> => {
        try {
          await write([vote.id, 'casting', choice], (key) =>
            withStepUp(() =>
              castCastingVote({
                path: { voteId: vote.id },
                headers: { 'Idempotency-Key': key, ...ifMatch(vote) },
                body: { choice },
                throwOnError: true,
              }),
            ),
          )
          await refreshVotes(queryClient, vote.meetingId, vote.id)
          toast.show(intl.formatMessage(um.castingDone), 'success')
          onDone()
          return undefined
        } catch (problem) {
          if (problemType(problem) === PROBLEM.stepUpRequired) return {}
          if (stale(problem)) {
            await refreshVotes(queryClient, vote.meetingId, vote.id)
            return intl.formatMessage(um.castingRefused)
          }
          return voteRefusal(intl, problem)
        }
      }}
      onClose={onClose}
    />
  )
}
