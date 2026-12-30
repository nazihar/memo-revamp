import { Link } from '@tanstack/react-router'
import {
  BellRing,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Minus,
  Send,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type {
  HistoryAction,
  HistoryReminder,
  MemoView,
  StampView,
  StepProgressView,
  SubmissionResponse,
} from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Initials } from '@/components/ui/initials'
import { isOpen } from '@/features/forums/papers'
import { pmv } from '@/features/forums/papers-messages'
import { cn } from '@/lib/utils'
import { cm, cmv } from '../aside/aside-messages'
import { askedWords, currentStep, dueWords, heldBy, stepDay, stepTime } from '../aside/steps'
import { isOverdue } from '../due'
import type { Problem } from '@/api/http'
import { edm, edmv } from '../ended/ended-messages'
import { actionLabels } from '../memo-messages'
import { prm, prmv } from './progress-messages'
import { ReminderPart } from './ReminderPart'
import type { EarlierRound, Timeline, TimelineStep } from './progress-model'
import { Badge } from '@/components/ui/badge'

/** The open paper a committee step is placed with, once it is on a meeting. */
function paperOf(step: StepProgressView, papers: SubmissionResponse[] | undefined): SubmissionResponse | undefined {
  const forum = step.forum
  if (!forum || !papers) return undefined
  return papers.find(
    (p) => (forum.id ? p.forumId === forum.id : p.forumName === forum.name) && isOpen(p) && p.meetingDate,
  )
}

/** "24 Nov": a meeting's day (a date without a time, so read as such). */
function meetingDay(intl: IntlShape, date: string): string {
  return intl.formatDate(`${date.slice(0, 10)}T00:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** Between a step's name and its mode, as the boards write it. */
const SEP = ' · '

type ChipTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral' | 'muted'

const KIND_TONE: Partial<Record<HistoryAction['kind'], ChipTone>> = {
  APPROVE: 'ok',
  RECOMMEND: 'ok',
  FORUM_DECIDED: 'ok',
  RETURN: 'warn',
  SEND_BACK: 'warn',
  REJECT: 'danger',
  FORUM_DECLINED: 'danger',
  SUBMIT: 'info',
  RESUBMIT: 'info',
}

/**
 * A decision as the kit's Badge (Recommended green, Returned amber, Rejected red, Submitted blue), with its icon; a
 * fact about it (signed with, acting for) as a grey label. Without `data-tone`: on the memo page that marks the one status badge in the header, which the journeys find.
 */
function DecisionChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <Badge tone={tone} unmarked>
      {children}
    </Badge>
  )
}

const OUTCOME_KIND: Record<NonNullable<StepProgressView['outcome']>, HistoryAction['kind']> = {
  APPROVED: 'APPROVE',
  RECOMMENDED: 'RECOMMEND',
  RETURNED: 'RETURN',
  REJECTED: 'REJECT',
}

/** The step's time words: "Has it since 16 Nov, 13:58 · Overdue 1 day", or "Waiting for you since …" for its holder. */
function holdLine(intl: IntlShape, step: StepProgressView, me: string | undefined): string | undefined {
  const mine = me !== undefined && step.who.some((w) => w.id === me)
  return (
    [
      step.since
        ? intl.formatMessage(mine ? prmv.waitingForYouSince : cmv.hasItSince, { time: stepTime(intl, step.since) })
        : undefined,
      step.dueAt ? dueWords(intl, step.dueAt) : undefined,
    ]
      .filter(Boolean)
      .join(' · ') || undefined
  )
}

/**
 * **Where it is now** (the `Sent` board): who has the memo, at which step, since when and when it is due; amber once
 * overdue. A committee step says its meeting. While nobody has acted in this round (RECALL allowed), Recall to change
 * it sits here too, and so does Send a reminder, once a day (REMIND, owner's update 25; [ReminderPart]).
 */
export function StatusLine({
  view,
  papers,
  onRecall,
  onReminded,
  onProblem,
}: {
  view: MemoView
  papers: SubmissionResponse[] | undefined
  onRecall: () => void
  onReminded: (next: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const step = currentStep(view, undefined)
  const overdue = isOverdue(step?.dueAt)
  const recall = view.allowedActions.includes('RECALL')
  const forum = step?.forum?.name ?? view.withForum ?? undefined
  const paper = step ? paperOf(step, papers) : undefined
  let title: string
  const asked = step?.askedBy
  if (forum) title = intl.formatMessage(asked ? prmv.waitingFor : pmv.withForum, { committee: forum })
  else if (step?.who.length === 1 && step.who[0])
    // A step the initiator named after the person ("Demo Auditor") says the name once.
    title =
      step.who[0].name === step.title
        ? intl.formatMessage(prmv.withPeople, { names: step.title })
        : intl.formatMessage(prmv.withPerson, { name: step.who[0].name, position: step.title })
  else if (step && step.who.length > 1)
    title = intl.formatMessage(prmv.withPeople, {
      names: intl.formatList(
        step.who.map((w) => w.name),
        { type: step.mode === 'ALL' ? 'conjunction' : 'disjunction' },
      ),
    })
  // No step on the view (an older memo, or one the route does not describe): the people who hold it now.
  else if (!step && view.holders.length > 0)
    title = intl.formatMessage(prmv.withPeople, {
      names: intl.formatList(
        view.holders.map((h) => h.name),
        { type: 'disjunction' },
      ),
    })
  else title = intl.formatMessage(prm.noHolder)
  // An approver asked the committee (ADR-0086): who, when, and whether it is on an agenda.
  const askedLine =
    step && asked
      ? [
          intl.formatMessage(prmv.askedForDecision, {
            name: asked.name,
            date: stepDay(intl, step.since ?? view.updatedAt),
          }),
          paper?.meetingDate
            ? intl.formatMessage(prmv.onAgendaOf, { date: meetingDay(intl, paper.meetingDate) })
            : intl.formatMessage(prm.notOnAgenda),
        ].join(' ')
      : undefined
  const line =
    askedLine ??
    (step
      ? [
          intl.formatMessage(prmv.stepOf, { n: step.ordinal, m: step.of }),
          forum
            ? paper?.meetingDate
              ? intl.formatMessage(cmv.meetingOf, { date: meetingDay(intl, paper.meetingDate) })
              : intl.formatMessage(prm.awaitingMeeting)
            : step.since
              ? intl.formatMessage(prmv.since, { time: stepTime(intl, step.since) })
              : undefined,
          step.dueAt && !forum ? dueWords(intl, step.dueAt) : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined)
  const Icon = forum ? CalendarDays : Clock3
  return (
    <section
      aria-label={intl.formatMessage(prm.whereItIs)}
      className={cn(
        'flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-lg border px-4 py-3.5',
        overdue ? 'border-status-warn-border bg-status-warn-bg' : 'border-info-border bg-info-bg',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-md bg-card',
          overdue ? 'text-status-warn-fg' : 'text-info-fg',
        )}
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
        <p className="text-base leading-[22px] font-semibold">{title}</p>
        {line ? <p className={cn('text-meta', overdue ? 'text-status-warn-fg' : 'text-text-2')}>{line}</p> : null}
      </div>
      {recall ? (
        <div className="flex shrink-0 flex-col items-end gap-1 max-sm:w-full max-sm:items-stretch">
          <Button variant="outline" className="bg-card" onClick={onRecall}>
            <Undo2 aria-hidden="true" />
            {intl.formatMessage(cm.recall)}
          </Button>
          <span className="text-xs text-muted-foreground max-sm:text-center">
            {intl.formatMessage(prm.nobodyActed)}
          </span>
        </div>
      ) : null}
      <ReminderPart view={view} onReminded={onReminded} onProblem={onProblem} />
    </section>
  )
}

/** The row that ended the memo after its steps: who withdrew, cancelled or closed it, when, and a note. */
export interface TimelineEnd {
  icon: LucideIcon
  title: string
  at?: string | undefined
  note?: string | undefined
}

/** The stamp of the decision on [step], by its decider in its round. */
function stampOf(step: StepProgressView, stamps: readonly StampView[] | undefined): StampView | undefined {
  const by = step.actedBy?.id
  if (!stamps || !by || !step.actedAt) return undefined
  return stamps.filter((s) => s.round === step.round && s.person.id === by).at(-1)
}

/** How the decider signed in, as the Approvals card wrote it. */
function factorsOf(stamp: StampView) {
  if (stamp.factors.includes('BIOMETRIC')) return cm.factorsBiometric
  return stamp.factors.includes('TOTP')
    ? cm.factorsTotp
    : stamp.factors.includes('RECOVERY_CODE')
      ? cm.factorsRecovery
      : cm.factorsPassword
}

/**
 * **Progress** (the `Sent` board): the round as one timeline. Its start (who submitted it, with their remark), then
 * each step of the route: done steps with who decided, their decision as a coloured chip and their remark; the current
 * step with since when and when due (amber once overdue), a committee step with its meeting; steps to come with who
 * will have them. Decisions since the reader's last visit are marked New. Earlier rounds fold away under it.
 *
 * The `Returned` board draws the returned round with it as **Approvers** ([heading]): a sub line ("Round 1, as it
 * went"), a Changed mark and Edit beside the heading, the returning step's remark replaced by [leadNote] (the remark
 * leads the page), and a [footer]. The ended boards add each decision's [stamps] (how they signed in, whom they acted
 * for) and the row that ended it ([end]: withdrawn, cancelled, closed).
 */
export function ProgressTimeline({
  view,
  me,
  timeline,
  papers,
  heading,
  leadNote,
  stamps,
  end,
  footer,
}: {
  view: MemoView
  me: string | undefined
  timeline: Timeline
  papers: SubmissionResponse[] | undefined
  heading?: { title: string; sub?: string; mark?: ReactNode; end?: ReactNode }
  /** In place of the remark of the step whose remark leads the page (the returning, rejecting or final step). */
  leadNote?: { ordinal: number; text: string } | undefined
  stamps?: readonly StampView[] | undefined
  end?: TimelineEnd | undefined
  footer?: ReactNode
}) {
  const intl = useIntl()
  const current = currentStep(view, undefined)
  const { start, steps, earlier, newCount } = timeline
  const sub =
    heading?.sub ??
    (current ? intl.formatMessage(prmv.roundStep, { round: view.round, n: current.ordinal, m: current.of }) : undefined)
  return (
    <section aria-labelledby="memo-progress" className="rounded-lg border bg-card text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 id="memo-progress" className="text-base font-semibold">
            {heading?.title ?? intl.formatMessage(prm.progress)}
          </h2>
          {sub ? <span className="text-meta text-muted-foreground">{sub}</span> : null}
          {heading?.mark}
        </div>
        {heading?.end}
        {newCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-info-fg">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-info-fg" />
            {intl.formatMessage(prmv.newSinceVisit, { count: newCount })}
          </span>
        ) : null}
      </div>
      <ol aria-label={intl.formatMessage(prm.stepsLabel)} className="px-4 pt-4 pb-1">
        {start ? (
          <Row
            marker={
              <span className="flex size-6 items-center justify-center rounded-full bg-approve text-on-fill">
                <Send className="size-3" strokeWidth={2.5} />
              </span>
            }
            line="bg-approve"
            last={steps.length === 0}
            title={
              start.actor.id === me
                ? intl.formatMessage(prmv.youSubmitted, { again: start.again ? 'yes' : 'no' })
                : intl.formatMessage(prmv.theySubmitted, { name: start.actor.name, again: start.again ? 'yes' : 'no' })
            }
            when={stepTime(intl, start.at)}
          >
            {start.remark ? <Quote>{start.remark}</Quote> : null}
          </Row>
        ) : null}
        {steps.map((s, i) => (
          <StepRow
            key={`${String(s.step.round)}-${String(s.step.ordinal)}-${s.step.title}`}
            item={s}
            last={i === steps.length - 1 && !end}
            me={me}
            paper={paperOf(s.step, papers)}
            held={heldBy(steps[i - 1]?.step, s.step)}
            leadNote={leadNote?.ordinal === s.step.ordinal ? leadNote.text : undefined}
            stamp={stampOf(s.step, stamps)}
          />
        ))}
        {end ? (
          <Row
            marker={
              <span className="flex size-6 items-center justify-center rounded-full border bg-muted text-text-2">
                <end.icon className="size-3" strokeWidth={2.5} />
              </span>
            }
            line="bg-border"
            last
            title={end.title}
            when={end.at ? stepTime(intl, end.at) : undefined}
          >
            {end.note ? <span className="text-meta text-muted-foreground">{end.note}</span> : null}
          </Row>
        ) : null}
      </ol>
      {earlier.map((round) => (
        <Earlier key={round.round} round={round} me={me} />
      ))}
      {footer}
    </section>
  )
}

/** One row of the timeline: its marker on the line, the title with its time at the end, then what it holds. */
function Row({
  marker,
  line,
  last,
  title,
  mode,
  when,
  current = false,
  children,
}: {
  marker: ReactNode
  line: string
  last: boolean
  title: string
  mode?: string | undefined
  when?: string | undefined
  current?: boolean
  children?: ReactNode
}) {
  const intl = useIntl()
  return (
    <li className="flex gap-3">
      <div aria-hidden="true" className="flex w-6 shrink-0 flex-col items-center">
        {marker}
        {last ? null : <span className={cn('my-1 min-h-3 w-0.5 flex-1 rounded-full', line)} />}
      </div>
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1 pt-0.5', last ? 'pb-4' : 'pb-5')}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span className="text-sm font-medium">
            {title}
            {mode ? (
              <span className="font-normal text-muted-foreground">
                {SEP}
                {mode}
              </span>
            ) : null}
            {current ? <span className="sr-only"> {intl.formatMessage(cm.currentStep)}</span> : null}
          </span>
          {when ? <span className="text-xs text-muted-foreground tabular-nums">{when}</span> : null}
        </div>
        {children}
      </div>
    </li>
  )
}

/** A remark under its step, in the writer's own direction. */
function Quote({ children }: { children: ReactNode }) {
  return (
    <p
      dir="auto"
      className="mt-0.5 rounded-md border border-hover bg-sidebar px-3 py-2 text-meta leading-5 whitespace-pre-line text-text-1"
    >
      {children}
    </p>
  )
}

function StepRow({
  item,
  last,
  me,
  paper,
  held,
  leadNote,
  stamp,
}: {
  item: TimelineStep
  last: boolean
  me: string | undefined
  paper: SubmissionResponse | undefined
  /** The step waits for the committee its own approver asked (ADR-0086). */
  held: boolean
  leadNote?: string | undefined
  stamp?: StampView | undefined
}) {
  const intl = useIntl()
  const { step, remark, reminders, isNew } = item
  const decided = step.state === 'DONE' || step.state === 'RETURNED' || step.state === 'REJECTED'
  const overdue = step.state === 'CURRENT' && isOverdue(step.dueAt)
  const names = step.who.map((w) => (w.id === me ? intl.formatMessage(prmv.you, { name: w.name }) : w.name))
  // A group's names stay; one person's name is said by the decision row once decided, and not again under a step
  // named after them.
  const namedAfter = step.who.length === 1 && step.who[0]?.name === step.title
  const who =
    step.forum || namedAfter
      ? undefined
      : names.length > 1 || (!decided && names.length === 1)
        ? names.join(', ')
        : !decided
          ? intl.formatMessage(cm.positionHolder)
          : undefined
  const mode =
    step.who.length > 1 && !step.forum
      ? intl.formatMessage(step.mode === 'ALL' ? prm.allOfThem : prm.anyOne)
      : undefined
  const decider = step.actedBy ?? (step.who.length === 1 ? step.who[0] : undefined)
  const kind = step.outcome ? OUTCOME_KIND[step.outcome] : undefined
  const actingFor = stamp?.actingFor ?? step.actingFor
  return (
    <Row
      marker={<Marker step={step} overdue={overdue} />}
      line={step.state === 'DONE' ? 'bg-approve' : 'bg-border'}
      last={last}
      title={step.title}
      mode={mode}
      when={decided && step.actedAt ? stepTime(intl, step.actedAt) : undefined}
      current={step.state === 'CURRENT'}
    >
      {who ? (
        <span className={cn('text-meta', step.state === 'UPCOMING' ? 'text-muted-foreground' : 'text-text-2')}>
          {who}
        </span>
      ) : null}
      {step.state === 'CURRENT' && !step.forum ? (
        <span className={cn('text-meta font-medium', overdue ? 'text-status-warn-fg' : 'text-info-fg')}>
          {holdLine(intl, step, me)}
        </span>
      ) : null}
      {step.askedBy ? <span className="text-meta text-text-2">{askedWords(intl, step, step.askedBy.name)}</span> : null}
      {held ? <span className="text-meta text-muted-foreground">{intl.formatMessage(cm.afterCommittee)}</span> : null}
      {decided && decider && kind ? (
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Initials name={decider.name} />
          <span className="text-meta font-medium">
            {decider.id === me ? intl.formatMessage(prmv.you, { name: decider.name }) : decider.name}
          </span>
          <DecisionChip tone={KIND_TONE[kind] ?? 'neutral'}>{intl.formatMessage(actionLabels[kind])}</DecisionChip>
          {stamp ? <DecisionChip tone="muted">{intl.formatMessage(factorsOf(stamp))}</DecisionChip> : null}
          {actingFor ? (
            <DecisionChip tone="muted">{intl.formatMessage(cmv.actingFor, { name: actingFor.name })}</DecisionChip>
          ) : null}
          {isNew ? (
            <Badge tone="info" icon={null} unmarked>
              {intl.formatMessage(prm.newMark)}
            </Badge>
          ) : null}
        </span>
      ) : null}
      {leadNote ? (
        <span className="text-meta text-muted-foreground">{leadNote}</span>
      ) : remark ? (
        <Quote>{remark}</Quote>
      ) : null}
      {reminders.map((r) => (
        <ReminderLine key={r.at} reminder={r} me={me} />
      ))}
      {step.state === 'STOPPED' ? (
        <span className="text-meta text-muted-foreground">
          {step.since
            ? intl.formatMessage(edmv.wasWaitingSince, { time: stepTime(intl, step.since) })
            : intl.formatMessage(edm.wasWaiting)}
        </span>
      ) : step.state === 'NOT_REACHED' || step.state === 'PLANNED' ? (
        <span className="text-meta text-muted-foreground">
          {intl.formatMessage(step.state === 'PLANNED' ? cm.planned : cm.notReached)}
        </span>
      ) : null}
      {step.forum && step.state === 'CURRENT' ? (
        paper?.meetingDate ? (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2.5 text-meta">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {intl.formatMessage(prmv.meetingOn, { time: meetingDay(intl, paper.meetingDate) })}
            </span>
            {paper.meetingId ? (
              <Link
                to="/meetings/$meetingId"
                params={{ meetingId: paper.meetingId }}
                className="ms-auto font-medium underline-offset-4 hover:underline"
              >
                {intl.formatMessage(prm.openAgenda)}
              </Link>
            ) : null}
          </span>
        ) : (
          <span className="text-meta font-medium text-info-fg">{intl.formatMessage(prm.awaitingMeeting)}</span>
        )
      ) : null}
    </Row>
  )
}

/** A reminder of the author's in the memo's history: who sent it, and when (owner's update 25). */
function ReminderLine({ reminder, me }: { reminder: HistoryReminder; me: string | undefined }) {
  const intl = useIntl()
  return (
    <span className="flex items-baseline gap-1.5 text-meta text-muted-foreground">
      <BellRing aria-hidden="true" className="size-3.5 shrink-0 self-center" />
      {intl.formatMessage(prmv.remindedBy, {
        name: reminder.by.id === me ? intl.formatMessage(prmv.you, { name: reminder.by.name }) : reminder.by.name,
        time: stepTime(intl, reminder.at),
      })}
    </span>
  )
}

/** The step's marker: green tick when done, a ring with a dot for the current step (amber once overdue), else empty. */
function Marker({ step, overdue }: { step: StepProgressView; overdue: boolean }) {
  const ring = 'flex size-6 items-center justify-center rounded-full'
  switch (step.state) {
    case 'DONE':
      return (
        <span className={cn(ring, 'bg-approve text-on-fill')}>
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      )
    case 'CURRENT':
      return (
        <span className={cn(ring, 'border-2 bg-background', overdue ? 'border-status-warn-fg' : 'border-info-fg')}>
          <span className={cn('size-2.5 rounded-full', overdue ? 'bg-status-warn-fg' : 'bg-info-fg')} />
        </span>
      )
    case 'RETURNED':
      return (
        <span className={cn(ring, 'border-[1.5px] border-status-warn-border bg-status-warn-bg text-status-warn-fg')}>
          <Undo2 className="size-3" strokeWidth={2.5} />
        </span>
      )
    case 'REJECTED':
      return (
        <span className={cn(ring, 'bg-destructive text-destructive-foreground')}>
          <X className="size-3" strokeWidth={3} />
        </span>
      )
    case 'STOPPED':
      return (
        <span className={cn(ring, 'border-[1.5px] border-text-3 text-text-3')}>
          <Minus className="size-2.5" strokeWidth={4} />
        </span>
      )
    case 'UPCOMING':
      return <span className={cn(ring, 'border-[1.5px] border-border-strong bg-background')} />
    case 'NOT_REACHED':
    case 'PLANNED':
      return <span className={cn(ring, 'border-[1.5px] border-dashed border-border-strong')} />
  }
}

/** An earlier round, folded: what ended it, and when unfolded each action with its remark. */
function Earlier({ round, me }: { round: EarlierRound; me: string | undefined }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const ended = round.endedBy
  const summary = ended
    ? ended.kind === 'RECALL'
      ? intl.formatMessage(prmv.recalledOn, { date: stepDay(intl, ended.occurredAt) })
      : intl.formatMessage(prmv.returnedBy, {
          name: ended.actor.id === me ? intl.formatMessage(prmv.you, { name: ended.actor.name }) : ended.actor.name,
          date: stepDay(intl, ended.occurredAt),
        })
    : undefined
  const id = `memo-round-${String(round.round)}`
  return (
    <div className="border-t">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open)
        }}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2.5 text-start text-meta hover:bg-hover"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform rtl:rotate-180',
            open && 'rotate-90 rtl:rotate-90',
          )}
        />
        <span className="font-medium">{intl.formatMessage(prmv.roundTitle, { round: round.round })}</span>
        {summary ? <span className="text-muted-foreground">{summary}</span> : null}
      </button>
      {open ? (
        <ol id={id} className="flex flex-col gap-2.5 ps-[2.375rem] pe-4 pb-3">
          {round.actions.map((a) => (
            <li key={a.seq} className="flex flex-col gap-0.5 text-meta">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">
                  {a.actor.id === me ? intl.formatMessage(prmv.you, { name: a.actor.name }) : a.actor.name}
                </span>
                <DecisionChip tone={KIND_TONE[a.kind] ?? 'neutral'}>
                  {intl.formatMessage(actionLabels[a.kind])}
                </DecisionChip>
                <span className="text-muted-foreground">{stepTime(intl, a.occurredAt)}</span>
              </span>
              {a.remark ? (
                <span dir="auto" className="whitespace-pre-line text-text-2">
                  {a.remark}
                </span>
              ) : null}
            </li>
          ))}
          {round.reminders.map((r) => (
            <li key={r.at}>
              <ReminderLine reminder={r} me={me} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
