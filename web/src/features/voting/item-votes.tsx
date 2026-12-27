import { CircleAlert, Lock, Vote } from 'lucide-react'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { MeetingVoteLine, MemberItemResponse, VoteResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDecisionPolicy, type OutcomeChoice } from '@/features/decisions/shared'
import { cm, cmv } from './circulation-messages'
import {
  itemVote,
  namesFrom,
  pollMsFor,
  votesOnAgenda,
  useCommitteeMembers,
  useMeetingVotes,
  useVote,
  type Names,
} from './data'
import { vm, vmv } from './messages'
import { um } from './member-messages'
import { MemberVote } from './VoteCard'
import { MotionDialog } from './VoteDialogs'
import { Callout, MotionBlock, People, ResultBox } from './VotePanel'
import { itemWords, personName, reasonWords } from './words'

/** What the agenda's items need to show their votes. */
interface Known {
  meeting: CommitteeMeeting
  lines: MeetingVoteLine[] | undefined
  names: Names
  outcomes: OutcomeChoice[]
}

const VotesContext = createContext<Known | null>(null)

/**
 * The meeting's votes for its agenda's items (Phase 5 E05 T8 and T9): the member's vote card while a meeting is in
 * progress (board B3), a circulation's items for its members (B4) and its motions and tracking for the secretaries (B5).
 * Read again every 5 s while one is under way, or at once on a live hint.
 */
export function VotesProvider({
  meeting,
  current = true,
  children,
}: {
  meeting: CommitteeMeeting
  /** The agenda shown is the one the meeting runs on (not an older revision, nor a meeting's preview): votes show on it only. */
  current?: boolean
  children: ReactNode
}) {
  const enabled = current && votesOnAgenda(meeting)
  const circulation = meeting.kind === 'CIRCULATION'
  const votes = useMeetingVotes(
    meeting.id,
    enabled,
    circulation ? meeting.status === 'SCHEDULED' : true,
    pollMsFor(meeting),
  )
  const members = useCommitteeMembers(meeting.forumId, enabled)
  const policy = useDecisionPolicy(meeting)
  const value = useMemo<Known | null>(
    () =>
      enabled
        ? {
            meeting,
            lines: votes.data?.votes,
            names: namesFrom(undefined, members.data),
            outcomes: policy.outcomes,
          }
        : null,
    [enabled, meeting, votes.data, members.data, policy.outcomes],
  )
  return <VotesContext.Provider value={value}>{children}</VotesContext.Provider>
}

/**
 * An item's vote under it on the agenda: nothing outside a provider, for an item that is not for decision, or for a
 * member recused from it (the item says why). A prepared vote in a meeting is "A vote will be taken on this item".
 */
export function ItemVote({ item }: { item: MemberItemResponse }) {
  const intl = useIntl()
  const known = useContext(VotesContext)
  if (!known || item.access !== 'FULL') return null
  const decision = item.purpose == null || item.purpose === 'DECISION'
  const line = itemVote(known.lines, item.id)
  if (!decision && !line) return null
  const { meeting } = known
  if (meeting.kind === 'CIRCULATION' && meeting.canManage) {
    return (
      <CirculationItemOfficer
        meeting={meeting}
        names={known.names}
        outcomes={known.outcomes}
        item={item}
        name={itemWords(intl, item)}
        voteId={line?.id}
      />
    )
  }
  if (!line || item.recused) return null
  if (line.state === 'PREPARED') {
    return meeting.kind === 'CIRCULATION' ? null : (
      <p className="text-sm text-muted-foreground">{intl.formatMessage(um.willBeTaken)}</p>
    )
  }
  return <MemberItemVote known={known} item={item} voteId={line.id} />
}

/** The member's card (or a circulation's lines) for one vote, read on its own while it is under way. */
function MemberItemVote({ known, item, voteId }: { known: Known; item: MemberItemResponse; voteId: string }) {
  const intl = useIntl()
  const vote = useVote(voteId, known.meeting.id, pollMsFor(known.meeting)).data
  if (!vote) return null
  return (
    <MemberVote
      meeting={known.meeting}
      vote={vote}
      item={itemWords(intl, item)}
      number={item.number}
      title={item.title ?? ''}
      names={known.names}
      outcomes={known.outcomes}
    />
  )
}

/**
 * A circulation's item for the secretaries (board B5): while a draft, its motion with "Edit the motion" (or "No motion
 * yet" and "Prepare the motion"); once out, who has voted and who has not; once ended, the result.
 */
export function CirculationItemOfficer({
  meeting: m,
  names,
  outcomes,
  item,
  name,
  voteId,
}: {
  meeting: CommitteeMeeting
  names: Names
  outcomes: OutcomeChoice[]
  item: Pick<MemberItemResponse, 'id' | 'resolutionSought'>
  name: string
  voteId: string | undefined
}) {
  const intl = useIntl()
  const query = useVote(voteId, m.id, pollMsFor(m))
  const vote = voteId ? query.data : undefined
  const [editing, setEditing] = useState(false)
  if (voteId && !vote) return null
  const draft = m.status === 'DRAFT'
  const usable = vote && vote.state !== 'CANCELLED' ? vote : undefined
  let body: ReactNode
  if (draft) {
    body = usable ? (
      <>
        <MotionBlock vote={usable} outcomes={outcomes} circulation />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setEditing(true)
            }}
          >
            {intl.formatMessage(cm.editMotion)}
          </Button>
          {usable.progress ? (
            <span className="text-meta text-text-2">
              {intl.formatMessage(cmv.mayVote, { count: usable.progress.of })}
            </span>
          ) : null}
        </div>
      </>
    ) : (
      <>
        <Callout tone="warn" icon={CircleAlert}>
          <p className="font-semibold">{intl.formatMessage(cm.noMotion)}</p>
          <p className="text-meta text-text-2">{intl.formatMessage(cm.noMotionLine)}</p>
        </Callout>
        <div>
          <Button
            onClick={() => {
              setEditing(true)
            }}
          >
            <Vote aria-hidden="true" />
            {intl.formatMessage(cm.prepareMotion)}
          </Button>
        </div>
      </>
    )
  } else if (vote) {
    body = (
      <>
        <MotionBlock vote={vote} outcomes={outcomes} circulation />
        {vote.state === 'CLOSED' && vote.result ? (
          <ResultBox vote={vote} names={names} />
        ) : vote.state === 'OPEN' ? (
          <Tracking vote={vote} names={names} timeZone={m.timeZone} />
        ) : null}
      </>
    )
  }
  return (
    <div className="flex flex-col gap-2.5">
      {body}
      {editing ? (
        <MotionDialog
          meetingId={m.id}
          itemId={item.id}
          item={name}
          resolutionSought={item.resolutionSought ?? null}
          outcomes={outcomes}
          {...(usable ? { vote: usable } : {})}
          circulation
          onDone={() => {
            setEditing(false)
          }}
          onClose={() => {
            setEditing(false)
          }}
        />
      ) : null}
    </div>
  )
}

/** An open circulation vote for the secretaries: "3 of 5 have voted", the bar, who has and who has not, who may not. */
export function Tracking({ vote, names, timeZone }: { vote: VoteResponse; names: Names; timeZone: string }) {
  const intl = useIntl()
  const progress = vote.progress
  const of = progress?.of ?? 0
  const count = progress?.voted ?? 0
  const voters = progress?.voters ?? []
  const voted = voters.filter((v) => v.voted)
  const waiting = voters.filter((v) => !v.voted)
  const out = (progress?.excluded ?? []).map((x) =>
    intl.formatMessage(vmv.notVotingPerson, { name: names(x.userId) ?? '—', why: reasonWords(intl, x.reason) }),
  )
  const when = (at: string | null | undefined) =>
    at
      ? intl.formatDate(at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone })
      : undefined
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm font-semibold">{intl.formatMessage(vmv.votedOf, { voted: count, of })}</strong>
          {vote.secret ? (
            <Badge tone="muted" icon={Lock}>
              {intl.formatMessage(vm.secretBallot)}
            </Badge>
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
            at: when(v.castAt),
          }))}
          empty={intl.formatMessage(vm.noneYet)}
        />
        <People
          title={intl.formatMessage(vmv.waitingList, { count: waiting.length })}
          rows={waiting.map((v) => ({ key: v.userId, name: personName(intl, names, v.userId, v.forUserId) }))}
        />
      </div>
      {out.length ? (
        <p className="text-meta text-text-2">{intl.formatMessage(vmv.notVoting, { names: intl.formatList(out) })}</p>
      ) : null}
    </div>
  )
}
