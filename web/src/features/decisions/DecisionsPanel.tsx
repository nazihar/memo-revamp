import { useQuery } from '@tanstack/react-query'
import { Check, Circle } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import {
  getDecisionsToBeRatifiedOptions,
  getMeetingAgendaOptions,
  getMeetingAttendanceOptions,
  getMeetingDecisionsOptions,
  getMeetingQuorumOptions,
  getMinutesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { DecisionResponse, LiveQuorumResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ItemActions, MakeActionButton } from '@/features/actions/officer/MeetingActions'
import { RAISING } from '@/features/actions/officer/shared'
import { LIVE_REFRESH_MS } from '@/features/meetings/attendance/words'
import { ROOM_CARD, ROOM_HEADING } from '@/features/meetings/page/room'
import { useLiveInterval } from '@/lib/live/live'
import { cn } from '@/lib/utils'
import { ACTIVE, itemVote, namesFrom, useFreshStatus, useMeetingVotes } from '@/features/voting/data'
import { vm, vmv } from '@/features/voting/messages'
import { VotePanel } from '@/features/voting/VotePanel'
import type { MeetingVoteLine } from '@/api/generated/types.gen'
import { ConsentDialog } from './ConsentDialog'
import { DecisionForm } from './DecisionForm'
import { DecisionText } from './DecisionText'
import { HistoryDialog } from './History'
import { dm, dmv } from './messages'
import { NotesBox } from './NotesBox'
import {
  itemName,
  itemShort,
  panelItems,
  purposeWords,
  RECORDING,
  stateLine,
  useDecisionPolicy,
  voters,
  type PanelItem,
} from './shared'

const IN_REVIEW = ['CHAIR_REVIEW', 'CIRCULATED', 'AWAITING_CHAIR']

/**
 * The officers' Decisions tab on the meeting page (flow AA, design §1.1): the agenda with each item's decision in words
 * ("Approved with conditions — numbered when the meeting ends", "Not decided yet"), and beside it (below on a phone) the
 * chosen item's panel: the quorum for it, the decision form or the decision with Correct and History, and the notes for
 * the minutes. The item in progress ("Now: item n", E05) is chosen first. Consent sections are decided in one action.
 * From the start of the meeting until its minutes are approved decisions are recorded and corrected; after that the tab
 * only reads. On the meeting page's room column (redesign E09 §4.4, T5's `room.ts`): the items as 44 px cards, the chosen item's
 * panel a card; Correct opens a side sheet with every field, History a 560 px dialog (decision 5).
 */
export function DecisionsPanel({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const path = { path: { meetingId: m.id } }
  const live = m.status === 'IN_PROGRESS'
  const recording = RECORDING.includes(m.status)
  const agenda = useQuery(getMeetingAgendaOptions(path))
  const decisions = useQuery(getMeetingDecisionsOptions(path))
  const liveInterval = useLiveInterval(LIVE_REFRESH_MS, m.id)
  const register = useQuery({ ...getMeetingAttendanceOptions(path), refetchInterval: live ? liveInterval : false })
  useFreshStatus(m, register.data?.status)
  const minutes = useQuery({ ...getMinutesOptions(path), enabled: m.status !== 'IN_PROGRESS', retry: false })
  const ratifiable = useQuery({
    ...getDecisionsToBeRatifiedOptions({ path: { forumId: m.forumId } }),
    enabled: recording,
    retry: false,
  })
  const policy = useDecisionPolicy(m)
  // The items' votes (Phase 5 E05 T8, board B2): read again while the meeting runs.
  const votes = useMeetingVotes(m.id, recording, live)
  const items = panelItems(agenda.data)
  const byItem = new Map((decisions.data?.decisions ?? []).map((d) => [d.itemId, d]))
  const progress = register.data?.itemInProgress
  const [chosen, setChosen] = useState<string>()
  const [consent, setConsent] = useState<string>()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusPanel = useRef(false)
  const current =
    items.find((i) => i.id === chosen) ??
    items.find((i) => i.id === progress?.itemId) ??
    items.find((i) => !byItem.has(i.id)) ??
    items[0]

  useEffect(() => {
    if (focusPanel.current) {
      focusPanel.current = false
      headingRef.current?.focus()
    }
  }, [current?.id])

  if (agenda.isPending || decisions.isPending) return <LoadingState rows={4} />
  if (agenda.isError || decisions.isError) {
    return (
      <ErrorState
        error={agenda.error ?? decisions.error}
        onRetry={() => void Promise.all([agenda.refetch(), decisions.refetch()])}
      />
    )
  }
  if (!items.length) return <p className="text-base">{intl.formatMessage(dm.noItems)}</p>

  const minutesInReview = IN_REVIEW.includes(minutes.data?.state ?? '')
  const notesEditable = recording && (minutes.data == null || minutes.data.state === 'DRAFT')
  const nowItem = live && progress ? items.find((i) => i.id === progress.itemId) : undefined
  const sections = [...new Set(items.filter((i) => i.consent).map((i) => i.sectionId))]
  const choose = (id: string) => {
    focusPanel.current = true
    setChosen(id)
  }

  return (
    <section aria-labelledby="decisions-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="decisions-title" className={ROOM_HEADING}>
          {intl.formatMessage(dm.heading)}
        </h2>
        {nowItem ? (
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage(dmv.now, { item: itemName(intl, nowItem) })}
          </p>
        ) : null}
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <nav aria-label={intl.formatMessage(dm.agenda)} className="flex flex-col gap-2">
          <ItemList
            items={items.filter((i) => !i.consent)}
            current={current?.id}
            decisions={byItem}
            votes={votes.data?.votes}
            meeting={m}
            onChoose={choose}
          />
          {sections.map((sid) => (
            <div key={sid} className="flex flex-col gap-2 pt-1">
              <h3 className="text-sm font-semibold text-muted-foreground">{intl.formatMessage(dm.consentItems)}</h3>
              <ItemList
                items={items.filter((i) => i.sectionId === sid)}
                current={current?.id}
                decisions={byItem}
                meeting={m}
                onChoose={choose}
              />
              {recording && items.some((i) => i.sectionId === sid && !i.lifted && !byItem.has(i.id)) ? (
                <Button
                  variant="outline"
                  className="h-auto whitespace-normal"
                  onClick={() => {
                    setConsent(sid)
                  }}
                >
                  {intl.formatMessage(dm.decideConsent)}
                </Button>
              ) : null}
            </div>
          ))}
        </nav>
        {current ? (
          <ItemPanel
            key={current.id}
            meeting={m}
            item={current}
            decision={byItem.get(current.id)}
            voteLine={itemVote(votes.data?.votes, current.id)}
            headingRef={headingRef}
            policy={policy}
            toBeRatified={ratifiable.data ?? []}
            startedAt={progress?.itemId === current.id ? progress.startedAt : undefined}
            minutesInReview={minutesInReview}
            notesEditable={notesEditable}
            onRecorded={() => {
              headingRef.current?.focus()
            }}
          />
        ) : null}
      </div>
      {consent ? (
        <ConsentDialog
          meeting={m}
          sectionId={consent}
          items={items}
          decisions={byItem}
          outcomes={policy.outcomes}
          minutesInReview={minutesInReview}
          onClose={() => {
            setConsent(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** The items of one part of the agenda, each a 44 px button with its decision in words. */
function ItemList({
  items,
  current,
  decisions,
  votes,
  meeting,
  onChoose,
}: {
  items: PanelItem[]
  current: string | undefined
  decisions: Map<string, DecisionResponse>
  votes?: MeetingVoteLine[] | undefined
  meeting: CommitteeMeeting
  onChoose: (id: string) => void
}) {
  const intl = useIntl()
  if (!items.length) return null
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((i) => {
        const d = decisions.get(i.id)
        const v = d ? undefined : itemVote(votes, i.id)
        return (
          <li key={i.id}>
            <button
              type="button"
              aria-current={i.id === current ? 'true' : undefined}
              className={cn(
                'flex min-h-9 w-full items-start gap-2 rounded-lg border bg-background px-3 py-2 text-start text-sm touch:min-h-11',
                i.id === current ? 'border-primary' : 'hover:bg-accent',
              )}
              onClick={() => {
                onChoose(i.id)
              }}
            >
              {d ? (
                <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-status-ok-fg" />
              ) : (
                <Circle aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
              )}
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {itemName(intl, i)}
                  {i.lifted ? <span className="ms-1 font-normal">{intl.formatMessage(dm.lifted)}</span> : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  {v && v.state !== 'CLOSED'
                    ? intl.formatMessage(vmv.navLine, { state: v.state, voted: v.voted ?? 0 })
                    : stateLine(intl, d, meeting)}
                </span>
                {d?.toBeRatified ? <span className="text-sm">{intl.formatMessage(dm.toBeRatified)}</span> : null}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** One item's side: the quorum for it, the decision (form or words, Correct, History) and the notes. */
function ItemPanel({
  meeting: m,
  item,
  decision,
  voteLine,
  headingRef,
  policy,
  toBeRatified,
  startedAt,
  minutesInReview,
  notesEditable,
  onRecorded,
}: {
  meeting: CommitteeMeeting
  item: PanelItem
  decision: DecisionResponse | undefined
  voteLine: MeetingVoteLine | undefined
  headingRef: RefObject<HTMLHeadingElement | null>
  policy: ReturnType<typeof useDecisionPolicy>
  toBeRatified: ComponentProps<typeof DecisionForm>['toBeRatified']
  startedAt: string | undefined
  minutesInReview: boolean
  notesEditable: boolean
  onRecorded: () => void
}) {
  const intl = useIntl()
  const titleId = useId()
  const [correcting, setCorrecting] = useState(false)
  const [history, setHistory] = useState(false)
  const name = itemShort(intl, item)
  // A condition's "Make this an action" opens the action form (E07 T10, flow AJ1); the secretaries, not recused.
  const [raiseCondition, setRaiseCondition] = useState<number>()
  const raising = m.canManage && RAISING.includes(m.status) && !item.recused
  const live = m.status === 'IN_PROGRESS'
  const liveInterval = useLiveInterval(LIVE_REFRESH_MS, m.id)
  const recording = RECORDING.includes(m.status)
  // The quorum for the item: now while the meeting runs; once held, at the time it was taken when known.
  const at = live ? undefined : (decision?.decidedAt ?? startedAt)
  const quorum = useQuery({
    ...getMeetingQuorumOptions({ path: { meetingId: m.id }, query: { itemId: item.id, ...(at ? { at } : {}) } }),
    enabled: recording && !item.recused && (live || at != null),
    refetchInterval: live ? liveInterval : false,
  })
  const frozen = decision?.state === 'FINAL'
  const purpose = purposeWords(intl, item.purpose)
  // A first record is in the panel; a correction is a side sheet over it (E09 decision 5). While a vote is under way the
  // decision is the vote's (the server refuses one by hand, VOTE_OPEN); while the meeting runs, recording one without a
  // vote is a disclosure under the vote panel (board B2).
  const voteActive = voteLine != null && ACTIVE.includes(voteLine.state)
  const editing = recording && !item.recused && !frozen && !decision && !voteActive
  // A vote is for an item for decision (purpose DECISION or none, as the server counts motions); others are recorded as
  // before, straight in the form.
  const forDecision = item.purpose == null || item.purpose === 'DECISION'
  const byHand = editing && live && m.canManage && forDecision
  const showVote =
    voteLine != null
      ? voteActive || !decision || (voteLine.state === 'CLOSED' && decision.vote?.voteId === voteLine.id)
      : byHand
  const names = namesFrom(quorum.data, undefined)
  const decisionLabel = decision ? policy.outcomes.find((o) => o.kind === decision.outcome)?.label : undefined
  const canCorrect = recording && !item.recused && !frozen && decision != null
  const clearRaise = useCallback(() => {
    setRaiseCondition(undefined)
  }, [])

  return (
    <section aria-labelledby={titleId} className={cn(ROOM_CARD, 'min-w-0 gap-4')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={titleId} ref={headingRef} tabIndex={-1} className={cn(ROOM_HEADING, 'outline-none')}>
          {itemName(intl, item)}
        </h3>
        {purpose ? <span className="text-sm text-muted-foreground">{purpose}</span> : null}
      </div>
      {item.resolutionSought ? (
        <p>{intl.formatMessage(dmv.resolutionSought, { text: item.resolutionSought })}</p>
      ) : null}
      {item.recused ? <p className="rounded-md bg-muted/50 p-3">{intl.formatMessage(dm.recusedOfficer)}</p> : null}
      {editing || voteActive ? <QuorumLine item={item} quorum={quorum.data} pendingTime={!live && at == null} /> : null}
      {decision?.drifted ? <p>{intl.formatMessage(dm.drifted)}</p> : null}
      {showVote ? (
        <VotePanel
          meeting={m}
          item={item}
          voteId={voteLine?.id}
          quorum={quorum.data}
          outcomes={policy.outcomes}
          quorumOverride={policy.quorumOverride}
          names={names}
          decided={decision != null}
          decisionLabel={decisionLabel}
        />
      ) : null}

      {byHand ? (
        <details className="group/byhand border-t border-hover pt-2.5">
          <summary className="cursor-pointer text-sm font-medium">{intl.formatMessage(vm.byHand)}</summary>
          <div className="mt-3">
            <DecisionForm
              meeting={m}
              item={item}
              decision={decision}
              outcomes={policy.outcomes}
              quorum={quorum.data}
              quorumOverride={policy.quorumOverride}
              toBeRatified={toBeRatified}
              {...(startedAt ? { startedAt } : {})}
              minutesInReview={minutesInReview}
              onDone={onRecorded}
            />
          </div>
        </details>
      ) : editing ? (
        <DecisionForm
          meeting={m}
          item={item}
          decision={decision}
          outcomes={policy.outcomes}
          quorum={quorum.data}
          quorumOverride={policy.quorumOverride}
          toBeRatified={toBeRatified}
          {...(startedAt ? { startedAt } : {})}
          minutesInReview={minutesInReview}
          onDone={onRecorded}
        />
      ) : decision ? (
        <div className="flex flex-col gap-3">
          <DecisionText
            decision={decision}
            timeZone={m.timeZone}
            circulation={m.kind === 'CIRCULATION' ? (m.label ?? undefined) : undefined}
            {...(raising && decision.conditions.length
              ? {
                  conditionAction: (index: number) => (
                    <MakeActionButton
                      index={index}
                      onPress={() => {
                        setRaiseCondition(index)
                      }}
                    />
                  ),
                }
              : {})}
          />
          {decision.toBeRatified ? (
            <div>
              <Badge tone="warn">{intl.formatMessage(dm.toBeRatified)}</Badge>
            </div>
          ) : null}
          {frozen ? <p className="text-muted-foreground">{intl.formatMessage(dm.frozenLine)}</p> : null}
          {!item.recused ? (
            <div className="flex flex-wrap gap-2">
              {canCorrect ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setCorrecting(true)
                  }}
                >
                  {intl.formatMessage(dm.correct)}
                </Button>
              ) : null}
              <Button
                variant="outline"
                onClick={() => {
                  setHistory(true)
                }}
              >
                {intl.formatMessage(dm.history)}
              </Button>
            </div>
          ) : null}
        </div>
      ) : voteActive ? null : (
        <p className="text-muted-foreground">{intl.formatMessage(dm.notYet)}</p>
      )}
      {correcting && decision && canCorrect ? (
        <DecisionForm
          sheet
          meeting={m}
          item={item}
          decision={decision}
          outcomes={policy.outcomes}
          quorum={quorum.data}
          quorumOverride={policy.quorumOverride}
          toBeRatified={toBeRatified}
          {...(startedAt ? { startedAt } : {})}
          minutesInReview={minutesInReview}
          lead={
            <>
              <QuorumLine item={item} quorum={quorum.data} pendingTime={!live && at == null} />
              {decision.drifted ? <p>{intl.formatMessage(dm.drifted)}</p> : null}
            </>
          }
          onDone={() => {
            setCorrecting(false)
            onRecorded()
          }}
          onCancel={() => {
            setCorrecting(false)
          }}
        />
      ) : null}
      {history && decision ? (
        <HistoryDialog
          meetingId={m.id}
          itemId={item.id}
          item={name}
          timeZone={m.timeZone}
          onClose={() => {
            setHistory(false)
          }}
        />
      ) : null}

      {!item.recused ? (
        <ItemActions
          meeting={m}
          itemId={item.id}
          item={itemShort(intl, item)}
          decision={decision}
          raise={raiseCondition}
          onRaised={clearRaise}
        />
      ) : null}

      {recording && !item.recused ? (
        <NotesBox meetingId={m.id} itemId={item.id} timeZone={m.timeZone} editable={notesEditable} />
      ) : null}
    </section>
  )
}

/**
 * "Quorate for item 5: 5 of 7 voting members present, 4 needed (Demo Director declared an interest)", with an icon and
 * in words; not quorate, the form says it and what can be done. Once held, before the time is known, a sentence says
 * the quorum is checked at that time.
 */
function QuorumLine({
  item,
  quorum,
  pendingTime,
}: {
  item: PanelItem
  quorum: LiveQuorumResponse | undefined
  pendingTime: boolean
}) {
  const intl = useIntl()
  const name = itemShort(intl, item)
  if (pendingTime) return <p>{intl.formatMessage(dmv.quorumAtTime, { item: name })}</p>
  if (!quorum?.quorate) return null
  const declared = voters(quorum).recused.map((p) => p.name)
  const numbers = { item: name, present: quorum.present, needed: quorum.needed, basis: quorum.basis }
  return (
    <p role="status" className="flex items-start gap-2 font-medium">
      <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-status-ok-fg" />
      <span>
        {declared.length
          ? intl.formatMessage(dmv.quorateDeclared, { ...numbers, names: intl.formatList(declared) })
          : intl.formatMessage(dmv.quorate, numbers)}
      </span>
    </p>
  )
}
