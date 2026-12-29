import type { IntlShape } from 'react-intl'
import type {
  ActionSummary,
  BoxItem,
  InboxItem,
  MeetingSummaryResponse,
  MyActionsResponse,
  MyRoomResponse,
  MySignatureItem,
  WaitingCommitteeRequestResponse,
} from '@/api/generated/types.gen'
import type { Todo } from '@/components/page/TodoList'
import { asksReply } from '@/features/director/places/reads'
import { NEXT_TASKS_QUEUE } from '@/features/inbox/next-tasks'
import { queueState } from '@/features/inbox/queue'
import { memoTitles } from '@/features/memo/memo-messages'
import type { VoteRow } from '@/features/voting/votes-waiting'
import { dueTone } from '@/lib/due'
import { meetingIn } from './committee-work'
import { closesWords, dateDueWords, daysToDate, dayWords, dueWords } from './due'
import { hm, hmv } from './home-messages'
import { meetingName } from './meetings'

/** A line of "Waiting for you", with the time that places it: by when it must be done. */
export interface WaitingItem extends Todo {
  /** When it is due; left out for something with no date, which goes with what is due in a week. */
  by?: number
}

const DAY = 86_400_000

/** Most urgent first: by due time, what is overdue in front; undated lines as if due in a week. */
export function inOrder(items: WaitingItem[], now = Date.now()): WaitingItem[] {
  const at = (item: WaitingItem) => item.by ?? now + 7 * DAY
  return [...items].sort((a, b) => at(a) - at(b))
}

const plain = (tone: ReturnType<typeof dueTone>) => (tone === 'neutral' ? 'plain' : tone)

/** What the person does on a memo's task (the server's `action`). */
const MEMO_ACTION = {
  APPROVE: hm.approve,
  RECOMMEND: hm.recommend,
  GIVE_OPINION: hm.opinion,
  ANSWER: hm.answer,
} as const

/** A memo to decide: "Approve / Branch generator replacement / Overdue 2 days". A restricted memo has no name and no link. */
export function taskItem(intl: IntlShape, item: InboxItem, me?: string, soonBefore?: string | null): WaitingItem {
  const { memo } = item
  const sub = noteOf(intl, item, me)
  return {
    key: `t-${item.taskId}`,
    action: intl.formatMessage(MEMO_ACTION[item.action]),
    title: memo.restricted ? intl.formatMessage(memoTitles.restricted) : (memo.subject ?? ''),
    ...(sub ? { sub } : {}),
    ...(memo.restricted
      ? {}
      : { link: { to: '/memos/$memoId', params: { memoId: memo.id }, state: queueState(NEXT_TASKS_QUEUE) } }),
    ...(item.dueAt
      ? {
          when: { text: dueWords(intl, item.dueAt), tone: plain(dueTone(item.dueAt, soonBefore)) },
          by: Date.parse(item.dueAt),
        }
      : {}),
  }
}

function noteOf(intl: IntlShape, item: InboxItem, me: string | undefined): string | undefined {
  if (item.actingFor) return intl.formatMessage(hmv.actingFor, { name: item.actingFor.name })
  if (item.claimedBy) {
    return item.claimedBy.id === me
      ? intl.formatMessage(hm.claimedByYou)
      : intl.formatMessage(hmv.claimedBy, { name: item.claimedBy.name })
  }
  return item.shared ? intl.formatMessage(hm.shared) : undefined
}

/** A memo sent back: "Change and resubmit / Branch network risk review / Demo Director: “Add the figures.” / Sent back yesterday". */
export function returnedItem(intl: IntlShape, memo: BoxItem): WaitingItem {
  const remark = memo.returned?.remark?.trim()
  return {
    key: `b-${memo.id}`,
    action: intl.formatMessage(hm.resubmit),
    title: memo.subject,
    ...(memo.returned && remark ? { sub: intl.formatMessage(hmv.remark, { by: memo.returned.by.name, remark }) } : {}),
    when: {
      text: intl.formatMessage(hmv.sentBack, { when: dayWords(intl, memo.returned?.at ?? memo.updatedAt) }),
      tone: 'plain',
    },
    link: { to: '/memos/$memoId', params: { memoId: memo.id } },
  }
}

/** A vote: one open in a meeting now comes before everything else. */
export function voteItem(intl: IntlShape, row: VoteRow): WaitingItem {
  const base = {
    key: `v-${row.key}`,
    action: intl.formatMessage(hm.vote),
    title: row.title,
    link: { to: '/meetings/$meetingId', params: { meetingId: row.meetingId }, search: row.search },
  } satisfies WaitingItem
  if (row.urgent) return { ...base, when: { text: intl.formatMessage(hm.openNow), tone: 'warn' }, by: -Infinity }
  if (!row.deadline) return base
  return { ...base, ...closing(intl, row.deadline) }
}

/** By when something closes; past it, it is closing, never overdue. */
function closing(intl: IntlShape, at: string): Pick<WaitingItem, 'when' | 'by'> {
  return {
    when: { text: closesWords(intl, at), tone: dueTone(at) === 'neutral' ? 'plain' : 'warn' },
    by: Date.parse(at),
  }
}

/** A review room with papers to sign off. */
export function roomItem(intl: IntlShape, room: MyRoomResponse): WaitingItem {
  return {
    key: `r-${room.meetingId}`,
    action: intl.formatMessage(hm.review),
    title: room.title ?? room.label ?? room.committee,
    sub: room.committee,
    link: { to: '/meetings/$meetingId', params: { meetingId: room.meetingId } },
    ...closing(intl, room.closesAt),
  }
}

/** Minutes or an extract to sign. */
export function signatureItem(intl: IntlShape, item: MySignatureItem): WaitingItem {
  const minutes = item.subject.kind === 'MINUTES_RECORD'
  const params = { meetingId: item.meetingId }
  return {
    key: `s-${item.slotId}`,
    action: intl.formatMessage(minutes ? hm.signMinutes : hm.signExtract),
    title: item.subject.label,
    when: { text: intl.formatMessage(hmv.since, { date: dayWords(intl, item.openedAt) }), tone: 'plain' },
    link: minutes ? { to: '/meetings/$meetingId/minutes', params } : { to: '/meetings/$meetingId', params },
  }
}

const MINUTES_ACTION = {
  READ: hm.minutesRead,
  COMMENT: hm.minutesComment,
  REVIEW: hm.minutesReview,
  CONFIRM: hm.minutesApprove,
} as const

/** What a meeting asks of the reader: to say if they attend, and to read, review or approve its minutes. */
export function meetingItems(intl: IntlShape, m: MeetingSummaryResponse, now = Date.now()): WaitingItem[] {
  const items: WaitingItem[] = []
  const name = intl.formatMessage(hmv.meetingOn, {
    name: meetingName(m),
    date: intl.formatDate(m.startsAt, { day: 'numeric', month: 'short', timeZone: m.timeZone }),
  })
  if (m.status === 'SCHEDULED' && Date.parse(m.startsAt) > now && asksReply(m)) {
    items.push({
      key: `a-${m.id}`,
      action: intl.formatMessage(hm.reply),
      title: name,
      when: meetingIn(intl, m.startsAt),
      by: Date.parse(m.startsAt),
      link: { to: '/meetings/$meetingId', params: { meetingId: m.id } },
    })
  }
  const asked = m.minutes?.myAction
  if (asked && asked in MINUTES_ACTION && !(asked === 'READ' && m.minutes?.state === 'APPROVED')) {
    const action = asked as keyof typeof MINUTES_ACTION
    items.push({
      key: `m-${m.id}`,
      action: intl.formatMessage(MINUTES_ACTION[action]),
      title: name,
      link: { to: '/meetings/$meetingId/minutes', params: { meetingId: m.id } },
      // Draft minutes to read ask for nothing back: after everything that does.
      ...(action === 'READ' ? { by: Infinity } : {}),
    })
  }
  return items
}

/** The actions the person has to complete, and those marked done that they verify. */
export function actionItems(intl: IntlShape, page: MyActionsResponse): WaitingItem[] {
  return page.items.flatMap((a) => {
    const verify = page.parts[a.id] === 'TO_VERIFY'
    if (!verify && (a.status === 'DONE_PENDING' || a.status === 'DRAFT')) return []
    return [actionItem(intl, a, verify)]
  })
}

function actionItem(intl: IntlShape, a: ActionSummary, verify: boolean): WaitingItem {
  const base = {
    key: `c-${a.id}`,
    action: intl.formatMessage(verify ? hm.verify : hm.complete),
    title: a.title,
    link: { to: '/actions/$actionId', params: { actionId: a.id } },
  } satisfies WaitingItem
  // The owner's date is not the verifier's: what waits for them is the check.
  if (verify || !a.dueDate) return base
  const days = daysToDate(a.dueDate)
  const tone = days < 0 ? 'overdue' : days <= 1 ? 'warn' : 'plain'
  return { ...base, when: { text: dateDueWords(intl, a.dueDate), tone }, by: Date.parse(`${a.dueDate}T23:59:59`) }
}

/** A meeting the reader's committee is asked to hold (they are its secretary): answered on Meetings. */
export function requestItem(intl: IntlShape, r: WaitingCommitteeRequestResponse): WaitingItem {
  const asked = intl.formatMessage(hmv.requestOf, { from: r.from, committee: r.committee })
  return {
    key: `q-${r.id}`,
    action: intl.formatMessage(hm.holdMeeting),
    title: r.title ?? asked,
    ...(r.title ? { sub: asked } : {}),
    when: meetingIn(intl, r.startsAt),
    by: Date.parse(r.startsAt),
    link: { to: '/me/meetings' },
  }
}
