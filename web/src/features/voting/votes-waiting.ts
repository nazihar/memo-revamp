import { useQueries, useQuery } from '@tanstack/react-query'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getMeetingAgendaOptions,
  getMeetingOptions,
  getMyVotesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { MemberItemResponse, MyVoteLine } from '@/api/generated/types.gen'
import { ofCommittee, type CommitteeMeeting } from '@/features/meetings/committee'
import { useLiveInterval } from '@/lib/live/live'
import { wm, wmv } from './votes-waiting-messages'

/** How often the card asks again when the live channel is down (a hint on `user.notifications` asks at once). */
const WAITING_POLL_MS = 60_000

interface Row {
  key: string
  meetingId: string
  kind: MyVoteLine['kind']
  form: MyVoteLine['form']
  /** The votes of a circulation (its motions); one for a vote in a meeting. */
  lines: MyVoteLine[]
}

/** One row per vote in a meeting, one per circulation (its motions together), in the server's order: most pressing first. */
function rowsOf(items: MyVoteLine[]): Row[] {
  const rows: Row[] = []
  for (const line of items) {
    if (line.kind === 'CIRCULATION') {
      const row = rows.find((r) => r.kind === 'CIRCULATION' && r.meetingId === line.meetingId)
      if (row) {
        row.lines.push(line)
        continue
      }
    }
    rows.push({ key: line.voteId, meetingId: line.meetingId, kind: line.kind, form: line.form, lines: [line] })
  }
  return rows
}

function findItem(items: MemberItemResponse[], id: string): MemberItemResponse | undefined {
  for (const item of items) {
    if (item.id === id) return item
    const inner = findItem(item.subItems, id)
    if (inner) return inner
  }
  return undefined
}

/** A row of "Votes waiting for you", as the card and director mode (E08) show it. */
export interface VoteRow {
  key: string
  meetingId: string
  kind: MyVoteLine['kind']
  form: MyVoteLine['form']
  /** The votes of a circulation (its motions); one for a vote in a meeting. */
  lines: MyVoteLine[]
  meeting: CommitteeMeeting | undefined
  /** "Item 4 — …" for a vote in a meeting, the circulation's title otherwise. */
  title: string
  /** When it closes: the circulation's deadline, or the meeting's end. */
  deadline: string | undefined
  /** A vote open in a meeting now. */
  urgent: boolean
  /** Where Vote goes: a vote in a meeting is cast on the agenda, which an officer's page does not open on while it is under way. */
  search: { tab?: 'agenda' }
}

/**
 * The votes waiting for the signed-in person (`GET /me/votes`), one row per vote in a meeting and one per circulation,
 * most pressing first, with their meetings and items; read again on a live hint, or polled while not live.
 */
export function useVotesWaiting() {
  const intl = useIntl()
  const interval = useLiveInterval(WAITING_POLL_MS)
  const mine = useQuery({ ...getMyVotesOptions(), refetchInterval: interval })
  const items = mine.data?.items ?? []
  const meetingIds = [...new Set(items.map((i) => i.meetingId))]
  const meetings = useQueries({
    queries: meetingIds.map((meetingId) => ({ ...getMeetingOptions({ path: { meetingId } }), retry: false })),
  })
  const inMeetings = [...new Set(items.filter((i) => i.kind === 'MEETING').map((i) => i.meetingId))]
  const agendas = useQueries({
    queries: inMeetings.map((meetingId) => ({ ...getMeetingAgendaOptions({ path: { meetingId } }), retry: false })),
  })
  const meetingOf = (id: string): CommitteeMeeting | undefined => ofCommittee(meetings[meetingIds.indexOf(id)]?.data)
  const itemOf = (meetingId: string, itemId: string) => {
    const agenda = agendas[inMeetings.indexOf(meetingId)]?.data
    return agenda
      ? findItem(
          agenda.sections.flatMap((s) => s.items),
          itemId,
        )
      : undefined
  }
  const rows: VoteRow[] = rowsOf(items).map((row) => {
    const meeting = meetingOf(row.meetingId)
    const first = row.lines[0]
    const item = row.kind === 'MEETING' && first ? itemOf(row.meetingId, first.itemId) : undefined
    const named =
      row.kind === 'MEETING'
        ? item?.title
          ? item.number
            ? intl.formatMessage(wmv.itemTitle, { number: item.number, title: item.title })
            : item.title
          : (meeting?.title ?? meeting?.label ?? '')
        : (meeting?.title ?? meeting?.label ?? '')
    const urgent = row.kind === 'MEETING'
    // While its meeting loads, or cannot be read, the vote goes by its kind: its link always has a name.
    const title = named || formWords(intl, { urgent, form: row.form })
    return {
      ...row,
      meeting,
      title,
      deadline: first?.deadlineAt ?? meeting?.endsAt,
      urgent,
      search: urgent ? { tab: 'agenda' as const } : {},
    }
  })
  return { query: mine, rows }
}

/** What kind of vote [row] is: "Vote in the meeting", "Circular resolution", "Approval" or "Written consent". */
export function formWords(intl: IntlShape, row: Pick<VoteRow, 'urgent' | 'form'>): string {
  return intl.formatMessage(
    row.urgent ? wm.inMeeting : wm[`form${row.form === 'MOTION' ? 'CIRCULAR_RESOLUTION' : row.form}`],
  )
}

/**
 * "in 2 days", "in 5 hours": how long until [at]; "closing now" once it has passed (the sweep closes the vote within a
 * minute), never "in 1 hour" for a deadline gone.
 */
export function untilWords(intl: IntlShape, at: string): string {
  const hours = (Date.parse(at) - Date.now()) / 3_600_000
  if (hours <= 0) return intl.formatMessage(wm.closingNow)
  return hours < 24
    ? intl.formatRelativeTime(Math.max(1, Math.round(hours)), 'hour', { numeric: 'always' })
    : intl.formatRelativeTime(Math.round(hours / 24), 'day', { numeric: 'always' })
}

/** "Closes in 2 days" for a chip, or "Closing" once the time has come. */
export function closesInWords(intl: IntlShape, at: string): string {
  return Date.parse(at) <= Date.now()
    ? intl.formatMessage(wm.closing)
    : intl.formatMessage(wmv.closesIn, { relative: untilWords(intl, at) })
}
