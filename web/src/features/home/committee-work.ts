import type { LinkProps } from '@tanstack/react-router'
import type { IntlShape } from 'react-intl'
import type { CommitteeWorkCounts, CommitteeWorkItem, CommitteeWorkMeeting } from '@/api/generated/types.gen'
import { daysBetween } from '@/lib/due'
import { hm, hmv } from './home-messages'
import type { WaitingItem } from './waiting-items'

type Count = Exclude<keyof CommitteeWorkCounts, 'actionsToVerify'>

/** Where a line's work is done: a tab of the committee's page, or the next meeting's agenda or replies. */
type Place = 'submissions' | 'meetings' | 'actions' | 'agenda' | 'replies'

/** The lines, in order. The actions to verify are not here: each of them is a line of its own ("Verify"). */
const LINES: { count: Count; place: Place; action: keyof typeof hm; title: keyof typeof hmv }[] = [
  { count: 'triage', place: 'submissions', action: 'triage', title: 'papersOf' },
  { count: 'unpublishedAgenda', place: 'agenda', action: 'publishAgenda', title: 'agendasOf' },
  { count: 'lateAwaitingChair', place: 'agenda', action: 'latePapers', title: 'lateOf' },
  { count: 'invitationsUndelivered', place: 'replies', action: 'checkInvitations', title: 'invitationsOf' },
  { count: 'suggestionsToAnswer', place: 'meetings', action: 'answerSuggestions', title: 'suggestionsOf' },
  { count: 'draftActions', place: 'actions', action: 'sendActions', title: 'draftActionsOf' },
  { count: 'minutesToCirculate', place: 'meetings', action: 'circulateMinutes', title: 'minutesOf' },
]

function linkTo(place: Place, forumId: string, meeting: CommitteeWorkMeeting | undefined): LinkProps {
  if (place === 'agenda' && meeting) return { to: '/meetings/$meetingId/agenda', params: { meetingId: meeting.id } }
  if (place === 'replies' && meeting) {
    return { to: '/meetings/$meetingId', params: { meetingId: meeting.id }, search: { tab: 'replies' } }
  }
  const tab = place === 'agenda' || place === 'replies' ? 'meetings' : place
  return { to: '/committees/$forumId', params: { forumId }, search: { tab } }
}

/** "Meeting in 2 days", amber from two days before. */
export function meetingIn(intl: IntlShape, startsAt: string, now = new Date()) {
  const days = Math.max(0, daysBetween(now, new Date(startsAt)))
  return { text: intl.formatMessage(hmv.meetingIn, { days }), tone: days <= 2 ? ('warn' as const) : ('plain' as const) }
}

/**
 * A committee's work for its secretary (`GET /me/committee-work`), a line for each kind that waits: "Publish the agenda /
 * Board Risk Committee, 12 Nov / Meeting in 2 days".
 */
export function committeeItems(intl: IntlShape, { forum, counts, nextMeeting }: CommitteeWorkItem): WaitingItem[] {
  const meeting = nextMeeting ?? undefined
  return LINES.filter((line) => counts[line.count] > 0).map((line) => {
    const ofMeeting = meeting && (line.place === 'agenda' || line.place === 'replies')
    const count = counts[line.count]
    const title =
      line.count === 'unpublishedAgenda' && meeting && count === 1
        ? intl.formatMessage(hmv.meetingOn, {
            name: forum.name,
            date: intl.formatDate(meeting.startsAt, { day: 'numeric', month: 'short', timeZone: meeting.timeZone }),
          })
        : intl.formatMessage(hmv[line.title] as typeof hmv.papersOf, { committee: forum.name, count })
    return {
      key: `w-${forum.id}-${line.count}`,
      action: intl.formatMessage(hm[line.action]),
      title,
      link: linkTo(line.place, forum.id, meeting),
      ...(ofMeeting ? { when: meetingIn(intl, meeting.startsAt), by: Date.parse(meeting.startsAt) } : {}),
    }
  })
}
