import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen, CalendarDays, ClipboardCheck, FileText, ListTodo, PenLine, Vote } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type {
  InboxItem,
  InboxPage,
  MeetingSummaryResponse,
  MyRoomResponse,
  MySignatureItem,
} from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { dueWords } from '@/features/home/due'
import { hmv } from '@/features/home/home-messages'
import { NEXT_TASKS_QUEUE, nextTasksQuery } from '@/features/inbox/next-tasks'
import { queueState } from '@/features/inbox/queue'
import { CardReply } from '@/features/meetings/replies/CardReply'
import { upcoming } from '@/features/meetings/mine'
import { fullName } from '@/features/meetings/shared'
import { viewerZone } from '@/features/meetings/time'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles } from '@/features/memo/memo-messages'
import { useRoomsToReview } from '@/features/rooms/to-review'
import { roomCloses } from '@/features/rooms/closes'
import { useVotesWaiting, type VoteRow } from '@/features/voting/votes-waiting'
import { dm, dmv } from './messages'
import { actionsDue, asksReply, useMyOpenActions, useWaitingSignatures } from './reads'
import { PlaceRow, PlaceSection } from './Section'

/** "Thu 24 Dec, 17:00": a deadline in the reader's own zone. */
function deadlineWords(intl: IntlShape, at: string): string {
  return intl.formatDate(at, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: intl.timeZone ?? viewerZone(),
  })
}

const MINUTES_WORDS = {
  READ: dmv.minutesRead,
  COMMENT: dmv.minutesComment,
  REVIEW: dmv.minutesReview,
  CONFIRM: dmv.minutesConfirm,
} as const

type MinutesAction = keyof typeof MINUTES_WORDS

function minutesAction(m: MeetingSummaryResponse): MinutesAction | undefined {
  const action = m.minutes?.myAction
  return action && action in MINUTES_WORDS ? (action as MinutesAction) : undefined
}

/** What the memo asks of the reader, by the server's `action`. */
const MEMO_WORDS = {
  APPROVE: dmv.memoApprove,
  RECOMMEND: dmv.memoRecommend,
  GIVE_OPINION: dmv.memoOpinion,
  ANSWER: dmv.memoAnswer,
} as const

/**
 * A memo's row: "Approve the memo: Term loan for Karnaphuli Shipping" with its reference and when it is due, and Open,
 * to the memo page (Full view's, with the band). A memo the reader may no longer see has no name and no button.
 */
function MemoRow({ item }: { item: InboxItem }) {
  const intl = useIntl()
  const { memo } = item
  const subject = memo.subject ?? ''
  const sub = [
    memo.restricted ? undefined : referenceOf(intl, memo.reference),
    item.dueAt ? dueWords(intl, item.dueAt) : undefined,
    item.actingFor ? intl.formatMessage(hmv.actingFor, { name: item.actingFor.name }) : undefined,
  ].filter((part): part is string => Boolean(part))
  return (
    <PlaceRow
      kind={
        <>
          <FileText aria-hidden="true" />
          {intl.formatMessage(dm.kindMemo)}
        </>
      }
      text={
        memo.restricted
          ? intl.formatMessage(memoTitles.restricted)
          : intl.formatMessage(MEMO_WORDS[item.action], { subject })
      }
      sub={sub.length ? sub.reduce((first, second) => intl.formatMessage(hmv.dot, { first, second })) : undefined}
      action={
        memo.restricted ? undefined : (
          <Button
            aria-label={intl.formatMessage(dmv.memoAria, { subject })}
            render={<Link to="/memos/$memoId" params={{ memoId: memo.id }} state={queueState(NEXT_TASKS_QUEUE)} />}
          >
            {intl.formatMessage(dm.open)}
          </Button>
        )
      }
    />
  )
}

/** Under the first five memos: "3 more memos are waiting for you" with All memos, to the full list. */
function MoreMemosRow({ count }: { count: number }) {
  const intl = useIntl()
  return (
    <PlaceRow
      kind={
        <>
          <FileText aria-hidden="true" />
          {intl.formatMessage(dm.kindMemo)}
        </>
      }
      text={intl.formatMessage(dmv.moreMemos, { count })}
      action={
        <Button variant="outline" render={<Link to="/inbox" />}>
          {intl.formatMessage(dm.allMemos)}
        </Button>
      }
    />
  )
}

/** The memos' rows, due first; how many more there are after the ones shown. */
function memoRows(page: InboxPage | undefined): ReactNode[] {
  const items = page?.items ?? []
  const more = (page?.total ?? items.length) - items.length
  return [
    ...items.map((item) => <MemoRow key={`t${item.taskId}`} item={item} />),
    ...(more > 0 ? [<MoreMemosRow key="more" count={more} />] : []),
  ]
}

/** A review room's row: "Review by Thu 26 Nov, 17:00: MCC R2/2026 of Management Credit Committee" with Review. */
export function ReviewRow({ room }: { room: MyRoomResponse }) {
  const intl = useIntl()
  const label = room.label ?? room.title ?? ''
  return (
    <PlaceRow
      kind={
        <>
          <ClipboardCheck aria-hidden="true" />
          {intl.formatMessage(dm.kindReview)}
        </>
      }
      text={intl.formatMessage(dmv.reviewBy, {
        label,
        committee: room.committee,
        // On the room's clock with its city, as on its page and Home (review S14).
        when: roomCloses(intl, room),
      })}
      sub={room.title && room.label ? room.title : undefined}
      action={
        <Button
          aria-label={intl.formatMessage(dmv.reviewAria, { name: label })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: room.meetingId }} />}
        >
          {intl.formatMessage(dm.review)}
        </Button>
      }
    />
  )
}

/** A vote's row: "Vote on the circular resolution C3/2026 of MCC by Thu 24 Dec, 17:00" with Vote. */
export function VoteWaitingRow({ row }: { row: VoteRow }) {
  const intl = useIntl()
  const m = row.meeting
  const text = row.urgent
    ? intl.formatMessage(dmv.voteMeeting, { title: row.title, meeting: m ? fullName(intl, m) : '' })
    : intl.formatMessage(dmv.voteCirculation, {
        form: row.form,
        label: m?.label ?? m?.title ?? '',
        committee: m?.forumName ?? '',
        when: row.deadline ? deadlineWords(intl, row.deadline) : '',
      })
  return (
    <PlaceRow
      kind={
        <>
          <Vote aria-hidden="true" />
          {intl.formatMessage(dm.kindVote)}
        </>
      }
      text={text}
      sub={row.urgent ? undefined : row.title}
      action={
        <Button
          variant={row.urgent ? 'default' : 'outline'}
          aria-label={intl.formatMessage(dmv.voteAria, { title: row.title })}
          render={<Link to="/meetings/$meetingId" params={{ meetingId: row.meetingId }} search={row.search} />}
        >
          {intl.formatMessage(dm.vote)}
        </Button>
      }
    />
  )
}

/**
 * A signature's row: "Sign the minutes: MCC 10/2026" with Sign, to the minutes page, where E06's Signatures card and
 * sign dialog do the rest. A resolution extract's Sign opens its meeting (the signature's read has no resolution id).
 */
export function SignatureRow({ item }: { item: MySignatureItem }) {
  const intl = useIntl()
  const label = item.subject.label
  const minutes = item.subject.kind === 'MINUTES_RECORD'
  return (
    <PlaceRow
      kind={
        <>
          <PenLine aria-hidden="true" />
          {intl.formatMessage(dm.kindSign)}
        </>
      }
      text={intl.formatMessage(minutes ? dmv.signMinutes : dmv.signExtract, { label })}
      sub={intl.formatMessage(dmv.signSub, { date: intl.formatDate(item.openedAt, { dateStyle: 'medium' }) })}
      action={
        <Button
          aria-label={intl.formatMessage(dmv.signAria, { label })}
          render={
            minutes ? (
              <Link to="/meetings/$meetingId/minutes" params={{ meetingId: item.meetingId }} />
            ) : (
              <Link to="/meetings/$meetingId" params={{ meetingId: item.meetingId }} />
            )
          }
        >
          {intl.formatMessage(dm.sign)}
        </Button>
      }
    />
  )
}

/** "Will you attend MCC 12/2026?" with the reply's own answers (E04's `CardReply`). */
function ReplyRow({ meeting }: { meeting: MeetingSummaryResponse }) {
  const intl = useIntl()
  const titleId = useId()
  return (
    <PlaceRow
      kind={
        <>
          <CalendarDays aria-hidden="true" />
          {intl.formatMessage(dm.kindReply)}
        </>
      }
      text={<span id={titleId}>{intl.formatMessage(dmv.replyAsk, { name: fullName(intl, meeting) })}</span>}
    >
      <CardReply meeting={meeting} titleId={titleId} />
    </PlaceRow>
  )
}

/** The minutes asked of the reader: read, comment, review or approve, with Read the minutes or Open. */
function MinutesRow({ meeting, action }: { meeting: MeetingSummaryResponse; action: MinutesAction }) {
  const intl = useIntl()
  const name = fullName(intl, meeting)
  const reading = action === 'READ' || action === 'COMMENT'
  return (
    <PlaceRow
      kind={
        <>
          <BookOpen aria-hidden="true" />
          {intl.formatMessage(dm.kindMinutes)}
        </>
      }
      text={intl.formatMessage(MINUTES_WORDS[action], { name })}
      action={
        <Button
          variant={reading ? 'outline' : 'default'}
          aria-label={intl.formatMessage(dmv.minutesAria, { name })}
          render={<Link to="/meetings/$meetingId/minutes" params={{ meetingId: meeting.id }} />}
        >
          {intl.formatMessage(reading ? dm.readMinutes : dm.open)}
        </Button>
      }
    />
  )
}

function ActionsRow({ overdue, soon }: { overdue: number; soon: number }) {
  const intl = useIntl()
  const text =
    overdue && soon
      ? intl.formatMessage(dmv.actionsBoth, { overdue, due: soon })
      : overdue
        ? intl.formatMessage(dmv.actionsOverdue, { count: overdue })
        : intl.formatMessage(dmv.actionsDue, { count: soon })
  return (
    <PlaceRow
      kind={
        <>
          <ListTodo aria-hidden="true" />
          {intl.formatMessage(dm.kindActions)}
        </>
      }
      text={text}
      action={
        <Button variant="outline" render={<Link to="/director/actions" />}>
          {intl.formatMessage(dm.myActions)}
        </Button>
      }
    />
  )
}

/**
 * "Waiting for you" on director Home (board D2), most pressing first, one sentence and one button per row: votes (a
 * vote open in a meeting, then circulations by deadline), memos to decide (due first, item 34), review rooms by closing
 * time (E09), signatures, replies, minutes, then the actions due. From existing reads only (design §3), each on its own; a read that fails shows the section's error with Try again,
 * and what the other reads gave still shows under it.
 */
export function WaitingForYou({
  meetings,
}: {
  meetings: { data?: MeetingSummaryResponse[]; error: unknown; isError: boolean; refetch: () => Promise<unknown> }
}) {
  const intl = useIntl()
  const votes = useVotesWaiting()
  const memos = useQuery(nextTasksQuery)
  const signatures = useWaitingSignatures()
  const actions = useMyOpenActions()
  const rooms = useRoomsToReview()
  const failed = [votes.query, memos, rooms, signatures, actions, meetings].filter((q) => q.isError)
  const error = failed[0]?.error
  const loading =
    votes.query.isPending ||
    memos.isPending ||
    rooms.isPending ||
    signatures.isPending ||
    actions.isPending ||
    !meetings.data
  const all = meetings.data ?? []
  const replies = upcoming(all).filter(asksReply)
  const minutes = all.flatMap((m) => {
    const action = minutesAction(m)
    return action ? [{ meeting: m, action }] : []
  })
  const due = actionsDue(actions.data?.items ?? [])
  const rows: ReactNode[] = [
    ...votes.rows.map((row) => <VoteWaitingRow key={`v${row.key}`} row={row} />),
    ...memoRows(memos.data),
    ...(rooms.data?.rooms ?? []).map((room) => <ReviewRow key={`rv${room.meetingId}`} room={room} />),
    ...(signatures.data?.items ?? []).map((item) => <SignatureRow key={`s${item.slotId}`} item={item} />),
    ...replies.map((m) => <ReplyRow key={`r${m.id}`} meeting={m} />),
    ...minutes.map(({ meeting, action }) => <MinutesRow key={`m${meeting.id}`} meeting={meeting} action={action} />),
    ...(due.overdue || due.soon ? [<ActionsRow key="a" overdue={due.overdue} soon={due.soon} />] : []),
  ]
  const retry = () => {
    for (const q of failed) void q.refetch()
  }
  return (
    <PlaceSection
      id="director-waiting"
      title={intl.formatMessage(dm.waitingTitle)}
      loading={loading && !error && !rows.length}
      error={error}
      errorTitle={intl.formatMessage(dm.waitingError)}
      onRetry={retry}
      partial={rows.length > 0}
      empty={!loading && !error && !rows.length ? intl.formatMessage(dm.nothingWaiting) : undefined}
    >
      <ul aria-label={intl.formatMessage(dm.waitingTitle)} className="flex flex-col gap-2.5">
        {rows}
      </ul>
    </PlaceSection>
  )
}
