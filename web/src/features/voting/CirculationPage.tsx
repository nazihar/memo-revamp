import { useQueries, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bell, Check, CircleCheck, ListOrdered, Send, Users, Vote, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getAgendaDraftOptions, getVoteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { AgendaItemResponse, VoteResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { BackLink } from '@/components/page/BackLink'
import { PageTitle } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { mmv } from '@/features/meetings/messages'
import { useLiveInterval } from '@/lib/live/live'
import { cn } from '@/lib/utils'
import { CirculateDialog, RemindDialog, WithdrawDialog } from './CirculationDialogs'
import { circulationName } from './circulation-words'
import { cm, cmv } from './circulation-messages'
import { useDecisionPolicy } from '@/features/decisions/shared'
import { ROOM_HEADING } from '@/features/meetings/page/room'
import { ACTIVE, itemVote, namesFrom, useCommitteeMembers, useMeetingVotes, CIRCULATION_POLL_MS } from './data'
import { CirculationItemOfficer } from './item-votes'
import { um, umv } from './member-messages'
import { ruleSentence } from './rule-words'
import { Callout } from './VotePanel'
import { itemWords, personName } from './words'

type Stage = 'draft' | 'out' | 'ended' | 'withdrawn'

function stageOf(m: CommitteeMeeting): Stage {
  if (m.status === 'DRAFT') return 'draft'
  if (m.status === 'CANCELLED') return 'withdrawn'
  if (m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS') return 'out'
  return 'ended'
}

const STAGE_TONE = { draft: 'neutral', out: 'warn', ended: 'ok', withdrawn: 'danger' } as const
const STAGE_WORDS = { draft: cm.stateDraft, out: cm.stateOut, ended: cm.stateEnded, withdrawn: cm.stateWithdrawn }

/** The circulation's votes in full (each read once here; the items share the reads). */
function useCirculationVotes(m: CommitteeMeeting): VoteResponse[] {
  const readable = m.status !== 'CANCELLED' && (m.status !== 'DRAFT' || m.canManage)
  const lines = useMeetingVotes(m.id, readable, m.status === 'SCHEDULED', CIRCULATION_POLL_MS)
  const interval = useLiveInterval(CIRCULATION_POLL_MS, m.id)
  const ids = (lines.data?.votes ?? []).filter((l) => l.state !== 'CANCELLED').map((l) => l.id)
  const votes = useQueries({
    queries: ids.map((id) => ({
      ...getVoteOptions({ path: { voteId: id } }),
      retry: false,
      refetchInterval: m.status === 'SCHEDULED' ? interval : (false as const),
    })),
  })
  return votes.flatMap((q) => (q.data ? [q.data] : []))
}

/**
 * The top of a circulation's page (Phase 5 E05 T8, board B5), in place of a meeting's header and banners: "Back to
 * {committee}", its title with where it stands (Draft, Out for votes, Ended, Withdrawn), its number, form, committee and
 * deadline; the secretaries' actions (a draft: Circulate, Agenda builder and ⋯ Discard the draft; out: Remind now and
 * ⋯ Withdraw); the rule its votes are counted by; why it was withdrawn or that it ended; and for the secretaries "Before
 * it goes out" on a draft and "Reminders" once it is out. Its items and their motions are the agenda below.
 */
export function CirculationTop({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const stage = stageOf(m)
  const votes = useCirculationVotes(m)
  const members = useCommitteeMembers(m.forumId, m.canManage && stage === 'out')
  const names = namesFrom(undefined, members.data)
  const [dialog, setDialog] = useState<'circulate' | 'remind' | 'withdraw'>()
  const [reminded, setReminded] = useState<{ count: number; at: string }>()
  const close = () => {
    setDialog(undefined)
  }
  const name = circulationName(m)
  const when = (at: string) =>
    intl.formatDate(at, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: m.timeZone,
    })
  const deadline =
    stage === 'draft'
      ? intl.formatMessage(cmv.closesDraft, { when: when(m.endsAt) })
      : stage === 'out'
        ? intl.formatMessage(cmv.closes, { when: when(m.endsAt) })
        : intl.formatMessage(cmv.closed, { when: when(m.endsAt) })
  const meta = [
    m.label ?? undefined,
    m.form ? intl.formatMessage(cm[`form${m.form}`]) : undefined,
    m.forumName,
    stage === 'withdrawn' ? undefined : deadline,
  ].filter((p): p is string => Boolean(p))
  // Who has not voted on every open vote, for "Remind now".
  const waiting = [
    ...new Set(
      votes
        .filter((v) => v.state === 'OPEN')
        .flatMap((v) =>
          (v.progress?.voters ?? []).filter((p) => !p.voted).map((p) => personName(intl, names, p.userId)),
        ),
    ),
  ]
  const rule = votes.find((v) => v.rule)?.rule
  const ended =
    votes
      .flatMap((v) => (v.result ? [v.result.closedAt] : []))
      .sort()
      .at(-1) ?? m.endsAt

  const actions = m.canManage ? (
    stage === 'draft' ? (
      <>
        <Button
          onClick={() => {
            setDialog('circulate')
          }}
        >
          <Send aria-hidden="true" />
          {intl.formatMessage(cm.circulate)}
        </Button>
        <Button variant="outline" render={<Link to="/meetings/$meetingId/agenda" params={{ meetingId: m.id }} />}>
          <ListOrdered aria-hidden="true" />
          {intl.formatMessage(cm.agendaBuilder)}
        </Button>
        <ResponsiveMenu label={intl.formatMessage(cmv.actionsFor, { name })} size="icon" outline>
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setDialog('withdraw')
            }}
          >
            {intl.formatMessage(cm.discard)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      </>
    ) : stage === 'out' ? (
      <>
        <Button
          variant="outline"
          onClick={() => {
            setDialog('remind')
          }}
        >
          <Bell aria-hidden="true" />
          {intl.formatMessage(cm.remindNow)}
        </Button>
        <ResponsiveMenu label={intl.formatMessage(cmv.actionsFor, { name })} size="icon" outline>
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setDialog('withdraw')
            }}
          >
            {intl.formatMessage(cm.withdraw)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      </>
    ) : null
  ) : null

  return (
    <>
      <div className="flex flex-col gap-2">
        <BackLink to={`/committees/${m.forumId}`} search={{ tab: 'meetings' }} className="w-fit print:hidden">
          {intl.formatMessage(mmv.backTo, { name: m.forumName })}
        </BackLink>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <PageTitle id="meeting-title" dir="auto">
                {m.title ?? name}
              </PageTitle>
              <Badge tone={STAGE_TONE[stage]}>{intl.formatMessage(STAGE_WORDS[stage])}</Badge>
            </div>
            <p className="flex flex-wrap gap-x-2.5 gap-y-1 text-base text-text-2 max-sm:text-sm">
              {meta.map((part, i) => (
                <span key={i} className={cn('flex gap-2.5', i === 0 && m.label && 'font-mono')}>
                  {i > 0 ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                  {part}
                </span>
              ))}
            </p>
          </div>
          {actions ? (
            <div
              role="toolbar"
              aria-label={intl.formatMessage(cmv.actionsFor, { name })}
              className="flex flex-wrap items-center gap-2 print:hidden"
            >
              {actions}
            </div>
          ) : null}
        </div>
      </div>
      {rule && stage !== 'draft' ? (
        <p className="text-meta text-muted-foreground">
          {intl.formatMessage(cmv.ruleLine, { rule: ruleSentence(intl, rule) })}
        </p>
      ) : null}
      {!m.canManage && stage === 'out' ? <LeftToVote meeting={m} votes={votes} /> : null}
      {stage === 'withdrawn' ? (
        <Callout tone="danger" icon={X}>
          <p className="font-semibold">
            {m.statusReason
              ? intl.formatMessage(cmv.withdrawnBecause, { reason: m.statusReason })
              : intl.formatMessage(cm.withdrawnPlain)}
          </p>
          <p className="text-meta text-text-2">{intl.formatMessage(cm.withdrawnLine)}</p>
        </Callout>
      ) : null}
      {stage === 'ended' ? (
        <Callout tone="ok" icon={Check}>
          <p className="font-semibold">{intl.formatMessage(cmv.endedOn, { when: when(ended) })}</p>
          <p className="text-meta text-text-2">{intl.formatMessage(cm.endedLine)}</p>
        </Callout>
      ) : null}
      {m.canManage && stage === 'draft' ? <DraftItems meeting={m} votes={votes} /> : null}
      {m.canManage && stage === 'out' ? (
        <section
          aria-labelledby="circulation-reminders"
          className="flex flex-col gap-2 rounded-[10px] border bg-background px-4 py-3.5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="circulation-reminders" className="text-sm font-semibold">
              {intl.formatMessage(cm.reminders)}
            </h3>
            <p className="text-meta text-muted-foreground">{intl.formatMessage(cm.remindersAuto)}</p>
          </div>
          {reminded ? (
            <p className="flex items-center gap-2 text-sm">
              <CircleCheck aria-hidden="true" className="size-4 text-status-ok-fg" />
              {intl.formatMessage(cmv.reminded, {
                count: reminded.count,
                time: intl.formatTime(reminded.at, { timeStyle: 'short', timeZone: m.timeZone }),
              })}
            </p>
          ) : (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(cm.notReminded)}</p>
          )}
        </section>
      ) : null}
      {dialog === 'circulate' ? <CirculateDialog meeting={m} onClose={close} /> : null}
      {dialog === 'remind' ? (
        <RemindDialog
          meeting={m}
          waiting={waiting}
          onDone={(r) => {
            setReminded(r)
            close()
          }}
          onClose={close}
        />
      ) : null}
      {dialog === 'withdraw' ? <WithdrawDialog meeting={m} onClose={close} /> : null}
    </>
  )
}

/**
 * For a member while it is out (board B4): "You have 2 items to vote on, by Thu 26 Nov, 17:00." (or that they have voted
 * on every item they may), and that a vote is final once given.
 */
function LeftToVote({ meeting: m, votes }: { meeting: CommitteeMeeting; votes: VoteResponse[] }) {
  const intl = useIntl()
  const left = votes.filter((v) => v.state === 'OPEN' && v.me.eligible && !v.me.ballot && !v.me.seatVoted).length
  const when = intl.formatDate(m.endsAt, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: m.timeZone,
  })
  return (
    <Callout tone="info" icon={Vote} role="status">
      <p className="font-semibold">
        {left ? intl.formatMessage(umv.toVote, { count: left, when }) : intl.formatMessage(um.allVoted)}
      </p>
      <p className="text-meta text-text-2">{intl.formatMessage(cm.finalOnce)}</p>
    </Callout>
  )
}

/** The items on [items] for decision, sub-items included (not standing items or breaks). */
function decisionItems(items: AgendaItemResponse[]): AgendaItemResponse[] {
  return items.flatMap((i) => [
    ...(i.kind !== 'STANDING' && i.kind !== 'BREAK' && (i.purpose == null || i.purpose === 'DECISION') ? [i] : []),
    ...decisionItems(i.subItems),
  ])
}

/**
 * A draft's items for its secretaries (board B5), from the agenda builder's draft: "Before it goes out" (how many items,
 * whether the chair agreed them, whether each item for decision has a motion; whether those who may vote would form a
 * quorum is checked when it is circulated), then each item with its motion, or "No motion yet" and "Prepare the motion".
 */
function DraftItems({ meeting: m, votes }: { meeting: CommitteeMeeting; votes: VoteResponse[] }) {
  const intl = useIntl()
  const draft = useQuery({ ...getAgendaDraftOptions({ path: { meetingId: m.id } }), retry: false })
  const lines = useMeetingVotes(m.id, true, false)
  const policy = useDecisionPolicy(m)
  const names = namesFrom(undefined, undefined)
  if (!draft.data) return null
  const sections = draft.data.sections.filter((s) => s.items.length)
  const items = sections.flatMap((s) => s.items)
  const all = items.flatMap((i) => [i, ...i.subItems]).filter((i) => i.kind !== 'BREAK')
  const forDecision = decisionItems(items)
  const motions = new Set(votes.filter((v) => ACTIVE.includes(v.state)).map((v) => v.itemId))
  const missing = forDecision.filter((i) => !motions.has(i.id))
  const agreement = draft.data.chairAgreement
  const line = (ok: boolean, words: ReactNode) => (
    <li className="flex items-start gap-2 text-sm">
      {ok ? (
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
      ) : (
        <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-danger-fg" />
      )}
      <span>{words}</span>
    </li>
  )
  return (
    <>
      <section
        aria-labelledby="circulation-before"
        className="flex flex-col gap-2 rounded-[10px] border bg-background px-4 py-3.5"
      >
        <h3 id="circulation-before" className="text-sm font-semibold">
          {intl.formatMessage(cm.beforeTitle)}
        </h3>
        <ul className="flex flex-col gap-1.5">
          {all.length
            ? line(true, intl.formatMessage(cmv.itemsLine, { count: all.length }))
            : line(false, intl.formatMessage(cm.noItems))}
          {draft.data.chairAgreementRequired
            ? agreement
              ? line(
                  true,
                  intl.formatMessage(cmv.chairAgreed, {
                    name: agreement.by?.name ?? '',
                    date: intl.formatDate(agreement.at, { dateStyle: 'medium', timeZone: m.timeZone }),
                  }),
                )
              : line(false, intl.formatMessage(cm.refusedChair))
            : null}
          {forDecision.length
            ? missing.length
              ? line(
                  false,
                  intl.formatMessage(cmv.motionMissing, {
                    count: missing.length,
                    items: intl.formatList(missing.map((i) => i.number ?? i.title)),
                  }),
                )
              : line(true, intl.formatMessage(cm.motionsOk))
            : null}
          <li className="flex items-start gap-2 text-sm">
            <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info-fg" />
            <span className="text-muted-foreground">{intl.formatMessage(cm.quorumChecked)}</span>
          </li>
        </ul>
      </section>
      {sections.map((section) => (
        <section
          key={section.id}
          aria-labelledby={`circ-${section.id}`}
          className="flex flex-col rounded-[10px] border bg-card text-card-foreground"
        >
          <h2 id={`circ-${section.id}`} className={cn(ROOM_HEADING, 'border-b px-4 py-3')}>
            {section.title}
          </h2>
          <ol className="flex flex-col">
            {section.items
              .flatMap((i) => [i, ...i.subItems])
              .filter((i) => i.kind !== 'BREAK')
              .map((i) => {
                const decides = forDecision.some((d) => d.id === i.id)
                return (
                  <li key={i.id} className="flex flex-col gap-2.5 border-t border-hover px-4 py-3.5 first:border-t-0">
                    <h4 className="text-base leading-[22px] font-semibold">
                      {i.number ? (
                        <span className="inline-block min-w-6 font-medium text-muted-foreground tabular-nums">
                          {i.number}
                        </span>
                      ) : null}
                      {i.title}
                    </h4>
                    {decides ? (
                      <CirculationItemOfficer
                        meeting={m}
                        names={names}
                        outcomes={policy.outcomes}
                        item={i}
                        name={itemWords(intl, i)}
                        voteId={itemVote(lines.data?.votes, i.id)?.id}
                      />
                    ) : null}
                  </li>
                )
              })}
          </ol>
        </section>
      ))}
    </>
  )
}
