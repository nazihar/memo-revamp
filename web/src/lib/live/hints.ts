import type { Query, QueryClient } from '@tanstack/react-query'

/**
 * What each hint refetches (E07 design §1.2): the generated queries' operation ids (`queryKey[0]._id`). A hint carries
 * ids only; the screens read again through the endpoints they already use, so recusal and row-level security stay
 * where they are. Only queries a mounted screen uses are fetched again (`refetchType: 'active'`); the others are marked
 * stale and read when next shown.
 */
const USER: Readonly<Record<string, readonly string[]>> = {
  // The bell (its count and its panel's latest), the menu's Memos and Actions counts, and "votes waiting".
  'user.notifications': ['getMyUnreadCount', 'listMyNotifications', 'inboxSummary', 'getMyActions', 'getMyVotes'],
}

const ATTENDANCE = ['getMeetingAttendance', 'getMeetingQuorum', 'getMeetingQuorumChanges'] as const

/**
 * The meeting's hints, for queries of that meeting (`path.meetingId`); a query with no meeting in its path (a vote by its
 * id, "votes waiting") is read again whichever meeting it belongs to. `meeting.notes` (the officers' topic) reads the open
 * notes editor's item again: the editor takes the newer text when it has no unsaved change, and otherwise offers Show
 * theirs or Keep mine (E07 T6, `NotesBox`).
 */
const MEETING: Readonly<Record<string, readonly string[]>> = {
  'meeting.agenda': ['getMeetingAgenda', 'getMeeting'],
  'meeting.attendance': ATTENDANCE,
  // The item in progress is in the register; the quorum for it changes with it.
  'meeting.progress': ['getMeetingAttendance', 'getMeetingQuorum'],
  // A declaration changes who counts for an item, and the viewer's own recusal on the agenda.
  'meeting.declarations': [
    'getMeetingDeclarationRegister',
    'getMyDeclarations',
    'getMeetingQuorum',
    'getMeetingAgenda',
  ],
  'meeting.votes': ['getMeetingVotes', 'getVote', 'getMyVotes'],
  'meeting.decisions': ['getMeetingDecisions', 'getItemDecisionHistory', 'getMeetingVotes'],
  'meeting.notes': ['getItemNotes'],
}

/**
 * Every query a hint may refetch: what `resync` and a reconnect read again. A review room's summary (E09) is read again
 * with the meeting: its page follows an open, a close or a withdrawal from it, not from the meeting alone.
 */
const ALL_MEETING = [
  ...new Set([
    'getMeeting',
    'getReviewRoom',
    'getMeetingAgreed',
    'getMeetingRsvps',
    // Home's box, which goes when its meeting ends.
    'listMyMeetings',
    ...Object.values(MEETING).flat(),
  ]),
]
/** The operation ids of every query a hint or a resync may read again. */
export const LIVE_QUERY_IDS: ReadonlySet<string> = new Set([...Object.values(USER).flat(), ...ALL_MEETING])

/** `meeting.state` (started, ended, cancelled…) can change anything the meeting page shows. */
const ALL: Readonly<Record<string, readonly string[]>> = { ...MEETING, 'meeting.state': ALL_MEETING }

/** The hint kinds the client acts on. */
export function isHint(kind: string): boolean {
  return kind in USER || kind in ALL
}

interface Key {
  _id?: string
  path?: { meetingId?: string }
}

function keyOf(query: Query): Key {
  const first = query.queryKey[0]
  return typeof first === 'object' && first !== null ? first : {}
}

/** Whether a live hint or a resync may refetch [query]. */
export function isLiveQuery(query: Query): boolean {
  return LIVE_QUERY_IDS.has(keyOf(query)._id ?? '')
}

/** How long hints for one query wait, so a burst (a register of arrivals, a vote's casts) is one read. */
export const DEBOUNCE_MS = 250

/**
 * Turns hints into refetches: each query `_id` (per meeting) waits [DEBOUNCE_MS] after the first hint that names it, and
 * every hint for it meanwhile joins that one read.
 */
export class LiveHints {
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(private readonly queryClient: QueryClient) {}

  /** A hint of [kind]; [meetingId] for a meeting's. Unknown kinds are ignored. */
  hint(kind: string, meetingId?: string): void {
    const user = USER[kind]
    const ids = user ?? ALL[kind]
    if (!ids) return
    const meeting = user ? undefined : meetingId
    if (!user && !meeting) return
    for (const id of ids) {
      const pendingKey = `${id}|${meeting ?? ''}`
      if (this.pending.has(pendingKey)) continue
      this.pending.set(
        pendingKey,
        setTimeout(() => {
          this.pending.delete(pendingKey)
          void this.queryClient.invalidateQueries({
            predicate: (query) => {
              const key = keyOf(query)
              if (key._id !== id) return false
              const own = key.path?.meetingId
              return own === undefined || own === meeting
            },
          })
        }, DEBOUNCE_MS),
      )
    }
  }

  /**
   * Every live query is read again: after `resync` (a gap on the server), or, with [before], those whose answer is older
   * than that time (a reconnect: hints sent while the stream was down are lost).
   */
  resync(before?: number): void {
    void this.queryClient.invalidateQueries({
      predicate: (query) => isLiveQuery(query) && (before === undefined || query.state.dataUpdatedAt < before),
    })
  }

  /** Drops the waiting refetches (the client stopped). */
  clear(): void {
    this.pending.forEach((timer) => {
      clearTimeout(timer)
    })
    this.pending.clear()
  }
}
