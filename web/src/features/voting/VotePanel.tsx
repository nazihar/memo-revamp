import { useQueryClient } from '@tanstack/react-query'
import { Ban, Clock3, Gavel, Info, Lock, TriangleAlert, UserPlus, Users, Vote } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { openVote } from '@/api/generated/sdk.gen'
import type { LiveQuorumResponse, MeetingResponse, VoteResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { useSession } from '@/features/auth/session'
import { type OutcomeChoice, type PanelItem } from '@/features/decisions/shared'
import { cn } from '@/lib/utils'
import { ACTIVE, ifMatch, refreshVotes, stale, useKeyedWrite, useVote, voteRefusal, type Names } from './data'
import { vm, vmv } from './messages'
import { ruleLine } from './rule-words'
import { CancelDialog, CloseDialog, MotionDialog, OnBehalfDialog } from './VoteDialogs'
import {
  cancelledLine,
  personName,
  reasonWords,
  resultBasis,
  resultHead,
  resultNames,
  resultTone,
  stateTone,
  itemWords,
  stateWord,
} from './words'
import { inWriting } from './ballot'
import { WrittenDecisionButton } from './WrittenDecision'

type Dialog = 'prepare' | 'edit' | 'close' | 'onBehalf' | 'cancel'

/** A callout in the panel: a note, a warning or a result, with its icon. */
export function Callout({
  tone = 'muted',
  icon: Icon,
  role,
  children,
}: {
  tone?: 'muted' | 'warn' | 'ok' | 'danger' | 'info'
  icon: typeof Info
  role?: 'status' | 'note' | 'alert'
  children: ReactNode
}) {
  return (
    <div
      role={role}
      className={cn(
        'flex gap-2.5 rounded-lg border px-3 py-2.5 text-sm',
        tone === 'muted' && 'bg-sidebar',
        tone === 'warn' && 'border-status-warn-border bg-status-warn-bg',
        tone === 'ok' && 'border-status-ok-border bg-status-ok-bg',
        tone === 'danger' && 'border-status-danger-border bg-status-danger-bg',
        tone === 'info' && 'border-info-border bg-info-bg',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0',
          tone === 'muted' && 'text-text-2',
          tone === 'warn' && 'text-status-warn-fg',
          tone === 'ok' && 'text-status-ok-fg',
          tone === 'danger' && 'text-status-danger-fg',
          tone === 'info' && 'text-info-fg',
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
    </div>
  )
}

/** "The motion": its words, its conditions, how long it is valid, and what it decides either way. */
export function MotionBlock({
  vote,
  outcomes,
  circulation = false,
}: {
  vote: Pick<VoteResponse, 'motionText' | 'conditions' | 'validUntil' | 'carriedOutcome' | 'notCarried'>
  outcomes: OutcomeChoice[]
  circulation?: boolean
}) {
  const intl = useIntl()
  const label = (kind: string) => outcomes.find((o) => o.kind === kind)?.label ?? kind
  const rejected = outcomes.find((o) => o.kind === 'REJECTED')?.label
  return (
    <div className="flex flex-col gap-1 rounded-e-md border-s-[3px] border-info-border bg-sidebar px-3 py-2">
      <span className="text-xs font-medium text-muted-foreground">{intl.formatMessage(vm.theMotion)}</span>
      {vote.motionText ? (
        <p dir="auto" className="text-sm leading-[21px] whitespace-pre-line">
          {vote.motionText}
        </p>
      ) : (
        <p className="text-sm text-text-2">{intl.formatMessage(vm.noMotionText)}</p>
      )}
      {vote.conditions.length ? (
        <ol className="list-decimal ps-5 text-sm leading-[21px]">
          {vote.conditions.map((c, i) => (
            <li key={i} dir="auto">
              {c}
            </li>
          ))}
        </ol>
      ) : null}
      {vote.validUntil ? (
        <p className="text-meta text-text-2">
          {intl.formatMessage(vmv.validUntilLine, {
            date: intl.formatDate(`${vote.validUntil}T12:00:00Z`, { dateStyle: 'long', timeZone: 'UTC' }),
          })}
        </p>
      ) : null}
      <p className="flex flex-wrap gap-x-3.5 gap-y-1 text-meta text-text-2">
        <span>
          {intl.formatMessage(vmv.ifCarriedLine, {
            outcome: () => (
              <strong key="o" className="font-semibold text-foreground">
                {label(vote.carriedOutcome)}
              </strong>
            ),
          })}
        </span>
        <span>
          {intl.formatMessage(vmv.ifNotCarriedLine, {
            outcome: () => (
              <strong key="n" className="font-semibold text-foreground">
                {vote.notCarried === 'REJECT' && rejected
                  ? rejected
                  : intl.formatMessage(circulation ? vm.noDecisionDeferred : vm.noDecision)}
              </strong>
            ),
          })}
        </span>
      </p>
    </div>
  )
}

/** A closed vote's result: the counts in the result's colour, the basis, and the names of an open ballot. */
export function ResultBox({ vote, names, children }: { vote: VoteResponse; names: Names; children?: ReactNode }) {
  const intl = useIntl()
  const lines = resultNames(intl, vote, names)
  const tone = resultTone(vote)
  return (
    <Callout tone={tone} icon={Gavel} role="status">
      <p className="font-semibold">{resultHead(intl, vote)}</p>
      <p className="text-meta text-text-2">{resultBasis(intl, vote)}</p>
      {vote.secret ? (
        <p className="text-meta text-text-2">{intl.formatMessage(vm.secretCounts)}</p>
      ) : lines.length ? (
        <ul className="list-disc ps-5 text-sm leading-[21px]">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : null}
      {children}
      {vote.state === 'CLOSED' && inWriting(vote) ? <WrittenDecisionButton vote={vote} /> : null}
    </Callout>
  )
}

/** A list of people under a small heading ("Voted (3)"), with a time beside each where there is one. */
export function People({
  title,
  rows,
  empty,
}: {
  title: string
  rows: { key: string; name: string; at?: string }[]
  empty?: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-meta font-semibold text-text-2">{title}</span>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.key} className="flex items-baseline justify-between gap-2 border-t border-hover py-1.5 text-sm">
              <span>{r.name}</span>
              {r.at ? <span className="text-xs text-muted-foreground tabular-nums">{r.at}</span> : null}
            </li>
          ))}
        </ul>
      ) : empty ? (
        <p className="text-meta text-muted-foreground">{empty}</p>
      ) : null}
    </div>
  )
}

/**
 * The secretary's vote panel on an item (board B2), on the Decisions tab while the meeting is in progress: no vote →
 * "Prepare a vote"; prepared → the motion, who may vote now, Open the vote; open → "3 of 4 have voted", who has voted and
 * who has not (never how), Close the vote, Record a vote for someone (open ballots), Cancel the vote; tied → waiting for
 * the chair's casting vote; closed → the result and the decision it recorded, or "No decision"; cancelled → why, and
 * "Prepare another vote". While a vote is under way it is read again every 5 s, or at once on a live hint.
 */
export function VotePanel({
  meeting: m,
  item,
  voteId,
  quorum,
  outcomes,
  quorumOverride,
  names,
  decided,
  decisionLabel,
}: {
  meeting: MeetingResponse
  item: PanelItem
  /** The item's vote that counts (`itemVote`), if any. */
  voteId: string | undefined
  quorum: LiveQuorumResponse | undefined
  outcomes: OutcomeChoice[]
  quorumOverride: 'NEVER' | 'WITH_REASON' | undefined
  names: Names
  /** The item has a decision. */
  decided: boolean
  /** The decision's outcome in words, for "Recorded as the decision: …". */
  decisionLabel: string | undefined
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const session = useSession()
  const me = session.data?.user?.id
  const write = useKeyedWrite()
  const [dialog, setDialog] = useState<Dialog>()
  const [opening, setOpening] = useState(false)
  const [refused, setRefused] = useState<string>()
  const query = useVote(voteId, m.id)
  const vote = voteId ? query.data : undefined
  const name = itemWords(intl, item)
  // After Open, Close or Cancel the button pressed is gone (the panel shows the next state): focus goes to the
  // panel itself, not to the top of the page (dialog.tsx: the page says where focus goes).
  const sectionRef = useRef<HTMLElement>(null)
  const [refocus, setRefocus] = useState(0)
  useEffect(() => {
    if (refocus) sectionRef.current?.focus({ preventScroll: true })
  }, [refocus])
  const done = () => {
    setDialog(undefined)
    setRefocus((n) => n + 1)
  }
  const live = m.status === 'IN_PROGRESS'
  const canRun = m.canManage && live && !item.recused
  // When the vote leaves OPEN (closed, tied, cancelled by a declaration) the decisions are read again.
  const was = useRef(vote?.state)
  useEffect(() => {
    if (vote && was.current && was.current !== vote.state) void refreshVotes(queryClient, m.id)
    was.current = vote?.state
  }, [vote, queryClient, m.id])

  if (voteId && !vote) return null
  if (!vote && (!canRun || decided)) return null

  const close = () => {
    setDialog(undefined)
  }
  const secretBadge = vote?.secret ? (
    <Badge tone="muted" icon={Lock}>
      {intl.formatMessage(vm.secretBallot)}
    </Badge>
  ) : null
  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="text-sm font-semibold">{intl.formatMessage(vmv.panelTitleItem, { item: name })}</h4>
      {vote ? (
        <Badge
          tone={stateTone(vote.state)}
          icon={vote.state === 'OPEN' || vote.state === 'AWAITING_CASTING_VOTE' ? Clock3 : undefined}
        >
          {stateWord(intl, vote.state)}
        </Badge>
      ) : null}
      {secretBadge}
    </div>
  )
  const progress = vote?.progress
  const voters = progress?.voters ?? []
  const excluded = progress?.excluded ?? []
  const time = (at: string | null | undefined) =>
    at ? intl.formatTime(at, { timeStyle: 'short', timeZone: m.timeZone }) : undefined
  const outRows = excluded.map((x) => ({
    key: x.userId,
    name: intl.formatMessage(vmv.notVotingPerson, { name: names(x.userId) ?? '—', why: reasonWords(intl, x.reason) }),
  }))
  const lost = quorum != null && !quorum.quorate
  const few = vote?.secret === true && progress != null && progress.of < 3
  const runButtons = (children: ReactNode) => <div className="flex flex-wrap items-center gap-2">{children}</div>
  const quietCancel = (
    <Button
      variant="outline"
      className="text-status-danger-fg hover:text-status-danger-fg"
      onClick={() => {
        setDialog('cancel')
      }}
    >
      {intl.formatMessage(vm.cancelVote)}
    </Button>
  )

  const open = async () => {
    if (!vote || opening) return
    setOpening(true)
    setRefused(undefined)
    try {
      await write([vote.id, vote.version, 'open'], (key) =>
        openVote({
          path: { voteId: vote.id },
          headers: { 'Idempotency-Key': key, ...ifMatch(vote) },
          throwOnError: true,
        }),
      )
      await refreshVotes(queryClient, m.id, vote.id)
      toast.show(intl.formatMessage(vm.opened), 'success')
      setRefocus((n) => n + 1)
    } catch (problem) {
      if (stale(problem)) await refreshVotes(queryClient, m.id, vote.id)
      setRefused(voteRefusal(intl, problem))
    } finally {
      setOpening(false)
    }
  }

  let body: ReactNode
  if (!vote) {
    body = (
      <>
        <p className="text-sm">{intl.formatMessage(vm.none)}</p>
        {runButtons(
          <Button
            onClick={() => {
              setDialog('prepare')
            }}
          >
            <Vote aria-hidden="true" />
            {intl.formatMessage(vm.prepare)}
          </Button>,
        )}
      </>
    )
  } else if (vote.state === 'PREPARED') {
    body = (
      <>
        <MotionBlock vote={vote} outcomes={outcomes} />
        {vote.rule ? <p className="text-meta text-muted-foreground">{ruleLine(intl, vote.rule, true)}</p> : null}
        {progress ? (
          <div className="flex flex-col gap-0.5 text-sm">
            <p className="font-semibold">{intl.formatMessage(vmv.mayVoteCount, { count: progress.of })}</p>
            {outRows.length ? (
              <p className="text-meta text-text-2">
                {intl.formatMessage(vmv.notVoting, { names: intl.formatList(outRows.map((r) => r.name)) })}
              </p>
            ) : null}
          </div>
        ) : null}
        {few ? (
          <Callout tone="warn" icon={TriangleAlert}>
            <p>{intl.formatMessage(vmv.fewVoters, { count: progress.of })}</p>
          </Callout>
        ) : null}
        {lost ? (
          <Callout tone="warn" icon={TriangleAlert}>
            <p>{intl.formatMessage(vmv.notQuorate, { present: quorum.present, needed: quorum.needed })}</p>
          </Callout>
        ) : null}
        {canRun
          ? runButtons(
              <>
                <Button disabled={opening} onClick={() => void open()}>
                  {intl.formatMessage(vm.openVote)}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setDialog('edit')
                  }}
                >
                  {intl.formatMessage(vm.editMotion)}
                </Button>
                {quietCancel}
              </>,
            )
          : null}
      </>
    )
  } else if (vote.state === 'OPEN') {
    const voted = voters.filter((v) => v.voted)
    const waiting = voters.filter((v) => !v.voted)
    const of = progress?.of ?? 0
    const count = progress?.voted ?? 0
    body = (
      <>
        <details className="border-t border-hover pt-2.5">
          <summary className="cursor-pointer text-sm font-medium">{intl.formatMessage(vm.theMotion)}</summary>
          <div className="mt-2.5 flex flex-col gap-2">
            <MotionBlock vote={vote} outcomes={outcomes} />
            {vote.rule ? <p className="text-meta text-muted-foreground">{ruleLine(intl, vote.rule, true)}</p> : null}
          </div>
        </details>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <strong className="text-sm font-semibold">{intl.formatMessage(vmv.votedOf, { voted: count, of })}</strong>
            {vote.openedAt ? (
              <span className="text-meta text-muted-foreground">
                {intl.formatMessage(vmv.openSince, { time: time(vote.openedAt) ?? '' })}
              </span>
            ) : null}
          </div>
          <div
            role="progressbar"
            aria-label={intl.formatMessage(vm.votedBar)}
            aria-valuemin={0}
            aria-valuemax={of}
            aria-valuenow={count}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-status-ok-fg" style={{ width: `${of ? (100 * count) / of : 0}%` }} />
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <People
            title={intl.formatMessage(vmv.votedList, { count: voted.length })}
            rows={voted.map((v) => ({
              key: v.userId,
              name: personName(intl, names, v.userId, v.forUserId),
              at: time(v.castAt),
            }))}
            empty={intl.formatMessage(vm.noneYet)}
          />
          <People
            title={intl.formatMessage(vmv.waitingList, { count: waiting.length })}
            rows={waiting.map((v) => ({ key: v.userId, name: personName(intl, names, v.userId, v.forUserId) }))}
          />
        </div>
        {outRows.length ? (
          <People title={intl.formatMessage(vmv.notVotingList, { count: outRows.length })} rows={outRows} />
        ) : null}
        <p className="text-meta text-muted-foreground">{intl.formatMessage(vm.whoSees)}</p>
        {few ? (
          <Callout tone="warn" icon={TriangleAlert}>
            <p>{intl.formatMessage(vmv.fewVotersOpened, { count: of })}</p>
          </Callout>
        ) : null}
        {lost ? (
          <Callout tone="warn" icon={TriangleAlert}>
            <p>{intl.formatMessage(vmv.notQuorateOpened, { present: quorum.present, needed: quorum.needed })}</p>
          </Callout>
        ) : null}
        {vote.secret ? <p className="text-meta text-muted-foreground">{intl.formatMessage(vm.secretNote)}</p> : null}
        {canRun
          ? runButtons(
              <>
                <Button
                  onClick={() => {
                    setDialog('close')
                  }}
                >
                  {intl.formatMessage(vm.closeVote)}
                </Button>
                {!vote.secret ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDialog('onBehalf')
                    }}
                  >
                    <UserPlus aria-hidden="true" />
                    {intl.formatMessage(vm.onBehalf)}
                  </Button>
                ) : null}
                {quietCancel}
              </>,
            )
          : null}
      </>
    )
  } else if (vote.state === 'AWAITING_CASTING_VOTE') {
    const tie = vote.tie
    body = (
      <>
        <Callout tone="warn" icon={Users}>
          <p className="font-semibold">
            {intl.formatMessage(vmv.tiedHead, {
              for: tie?.votesFor ?? 0,
              against: tie?.votesAgainst ?? 0,
              abstain: tie?.votesAbstain ?? 0,
            })}
          </p>
          <p className="text-meta text-text-2">
            {intl.formatMessage(vmv.tiedChair, {
              name: names(tie?.chairId) ?? 'none',
              role: tie?.chairRole ?? 'CHAIR',
            })}
          </p>
        </Callout>
        {canRun ? runButtons(quietCancel) : null}
      </>
    )
  } else if (vote.state === 'CLOSED') {
    const decidedNow = vote.result?.decisionId != null
    body = (
      <>
        <ResultBox vote={vote} names={names} />
        {decidedNow ? (
          <Callout icon={Gavel}>
            <p>{intl.formatMessage(vmv.decidedAs, { outcome: decisionLabel ?? '' })}</p>
          </Callout>
        ) : decided ? null : (
          <>
            <Callout tone="warn" icon={Info}>
              <p>{intl.formatMessage(vm.undecided)}</p>
            </Callout>
            {canRun
              ? runButtons(
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDialog('prepare')
                    }}
                  >
                    {intl.formatMessage(vm.prepareAnother)}
                  </Button>,
                )
              : null}
          </>
        )}
      </>
    )
  } else {
    const declared = vote.cancelled?.kind === 'VOTER_DECLARED'
    body = (
      <>
        <Callout tone={declared ? 'warn' : 'muted'} icon={declared ? TriangleAlert : Ban}>
          <p>{cancelledLine(intl, vote, names, m.timeZone)}</p>
          <p className="text-meta text-text-2">{intl.formatMessage(declared ? vm.cancelledAgain : vm.cancelledVoid)}</p>
        </Callout>
        {canRun && !decided
          ? runButtons(
              <Button
                onClick={() => {
                  setDialog('prepare')
                }}
              >
                {intl.formatMessage(vm.prepareAnother)}
              </Button>,
            )
          : null}
      </>
    )
  }

  const waitingNames = (vote?.progress?.voters ?? [])
    .filter((v) => !v.voted)
    .map((v) => personName(intl, names, v.userId, v.forUserId))
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={intl.formatMessage(vmv.panelTitleItem, { item: name })}
      className="flex flex-col gap-3 rounded-[10px] border bg-background px-4 py-3.5 focus:outline-none focus-visible:outline-2 focus-visible:outline-ring max-sm:p-3"
    >
      {header}
      {body}
      {refused ? (
        <Callout tone="danger" icon={TriangleAlert} role="alert">
          <p>{refused}</p>
        </Callout>
      ) : null}
      {dialog === 'prepare' || dialog === 'edit' ? (
        <MotionDialog
          meetingId={m.id}
          itemId={item.id}
          item={name}
          resolutionSought={item.resolutionSought}
          outcomes={outcomes}
          {...(dialog === 'edit' && vote && ACTIVE.includes(vote.state) ? { vote } : {})}
          quorum={quorum}
          onDone={close}
          onClose={close}
        />
      ) : null}
      {dialog === 'close' && vote ? (
        <CloseDialog
          vote={vote}
          item={name}
          waiting={waitingNames}
          quorum={quorum}
          quorumOverride={quorumOverride}
          onDone={done}
          onClose={close}
        />
      ) : null}
      {dialog === 'onBehalf' && vote ? (
        <OnBehalfDialog vote={vote} item={name} names={names} me={me} onDone={close} onClose={close} />
      ) : null}
      {dialog === 'cancel' && vote ? <CancelDialog vote={vote} item={name} onDone={done} onClose={close} /> : null}
    </section>
  )
}
