import { defineMessages, type MessageTag } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Home's words (redesign E04 T10, design §3). They are in the `home` catalogue part, which loads with `/` only, so they
 * stay out of core (whose Arabic part is near its 15 KiB limit).
 */
export const hm = defineMessages({
  loading: { id: 'home.loading', defaultMessage: 'Loading…' },

  tasksTitle: { id: 'home.tasks.title', defaultMessage: 'Needs your decision' },
  openInbox: { id: 'home.tasks.openInbox', defaultMessage: 'Open Inbox' },
  tasksEmpty: { id: 'home.tasks.empty', defaultMessage: 'Nothing is waiting for your decision.' },
  tasksNoMore: { id: 'home.tasks.noMore', defaultMessage: 'Nothing else in your Inbox.' },
  tasksFailed: { id: 'home.tasks.failed', defaultMessage: 'Your tasks could not be loaded.' },
  actionOpinion: { id: 'home.tasks.action.opinion', defaultMessage: 'Give opinion' },
  actionAnswer: { id: 'home.tasks.action.answer', defaultMessage: 'Answer' },
  actionApprove: { id: 'home.tasks.action.approve', defaultMessage: 'Approve' },
  actionRecommend: { id: 'home.tasks.action.recommend', defaultMessage: 'Recommend' },
  claimedByYou: { id: 'home.tasks.claimedByYou', defaultMessage: 'Claimed by you' },
  shared: { id: 'home.tasks.shared', defaultMessage: 'Shared' },
  dueTomorrow: { id: 'home.due.tomorrow', defaultMessage: 'Due tomorrow' },

  glance: { id: 'home.glance', defaultMessage: 'At a glance' },
  glanceFailed: { id: 'home.glance.failed', defaultMessage: 'Your figures could not be loaded.' },
  tileWaiting: { id: 'home.glance.waiting', defaultMessage: 'Waiting for you' },
  tileOverdue: { id: 'home.glance.overdue', defaultMessage: 'Overdue' },
  tileInReview: { id: 'home.glance.inReview', defaultMessage: 'Your memos in review' },
  tileInReviewShort: { id: 'home.glance.inReview.short', defaultMessage: 'In review' },
  tileReturned: { id: 'home.glance.returned', defaultMessage: 'Returned to you' },

  mineTitle: { id: 'home.mine.title', defaultMessage: 'Your memos' },
  mineLink: { id: 'home.mine.link', defaultMessage: 'Sent and drafts' },
  mineEmpty: { id: 'home.mine.empty', defaultMessage: 'You have no memos in progress.' },
  mineFailed: { id: 'home.mine.failed', defaultMessage: 'Your memos could not be loaded.' },

  unitTitle: { id: 'home.unit.title', defaultMessage: 'Your unit' },
  openDashboard: { id: 'home.unit.openDashboard', defaultMessage: 'Open the dashboard' },
  dashboardShort: { id: 'home.unit.dashboard', defaultMessage: 'Dashboard' },
  waitingNow: { id: 'home.unit.waitingNow', defaultMessage: 'Waiting now' },
  waiting: { id: 'home.unit.waiting', defaultMessage: 'Waiting' },
  overdue: { id: 'home.unit.overdue', defaultMessage: 'Overdue' },
  overTen: { id: 'home.unit.overTen', defaultMessage: 'Over 10 days' },
  byAge: { id: 'home.unit.byAge', defaultMessage: 'Waiting by working days' },
  bucket0: { id: 'home.unit.bucket0', defaultMessage: '0–2 days' },
  bucket3: { id: 'home.unit.bucket3', defaultMessage: '3–5 days' },
  bucket6: { id: 'home.unit.bucket6', defaultMessage: '6–10 days' },
  bucket10: { id: 'home.unit.bucket10', defaultMessage: 'Over 10 days' },
  nobodyOverdue: { id: 'home.unit.nobodyOverdue', defaultMessage: 'Nobody is overdue.' },
  unitFailed: { id: 'home.unit.failed', defaultMessage: 'Your unit’s figures could not be loaded.' },

  notesTitle: { id: 'home.notes.title', defaultMessage: 'Notifications' },
  seeAll: { id: 'home.notes.seeAll', defaultMessage: 'See all' },
  notesEmpty: { id: 'home.notes.empty', defaultMessage: 'You have no notifications.' },
  notesFailed: { id: 'home.notes.failed', defaultMessage: 'Your notifications could not be loaded.' },

  savedTitle: { id: 'home.saved.title', defaultMessage: 'Saved searches' },
  savedAll: { id: 'home.saved.all', defaultMessage: 'All' },
  savedEmpty: { id: 'home.saved.empty', defaultMessage: 'No saved searches yet. Save one on the Search page.' },
  savedFailed: { id: 'home.saved.failed', defaultMessage: 'Your saved searches could not be loaded.' },

  meetingsFailed: { id: 'home.meetings.failed', defaultMessage: 'Your meetings could not be loaded.' },
})

export const hmv = defineMessages<{
  greeting: { part: string; name: string }
  actingFor: { name: string }
  claimedBy: { name: string }
  overdueDays: { days: number }
  overdueSince: { time: string }
  dueToday: { time: string }
  dueInDays: { days: number }
  dueOn: { date: string }
  dot: { first: string; second: string }
  committees: TermValues
  committeesFailed: TermValues
  unitPhoneTitle: { unit: string }
  unitLine: { waiting: number; overdue: number; old: number }
  mostOverdue: { person: string; overdue: number; pending: number }
  alsoSee: { units: MessageTag }
  tasksMore: { count: number }
  tasksMoreCalm: { count: number }
  tileName: { label: string; count: number; sub: string }
  oldest: { bucket: string }
  overdueSub: { count: number }
  inReviewSub: { count: number }
  returnedSub: { count: number }
  returnedLine: { reference: string; when: string; remark: string }
  returnedBare: { reference: string; when: string }
  waitingFor: { reference: string; holders: string }
  withForum: { reference: string; committee: string }
  draftLine: { when: string }
}>({
  greeting: {
    id: 'home.greeting',
    defaultMessage:
      '{part, select, morning {Good morning, {name}} afternoon {Good afternoon, {name}} other {Good evening, {name}}}',
  },
  actingFor: { id: 'home.tasks.actingFor', defaultMessage: 'Acting for {name}' },
  claimedBy: { id: 'home.tasks.claimedBy', defaultMessage: 'Claimed by {name}' },
  overdueDays: {
    id: 'home.due.overdueDays',
    defaultMessage: '{days, plural, one {Overdue # day} other {Overdue # days}}',
  },
  overdueSince: { id: 'home.due.overdueSince', defaultMessage: 'Overdue since {time}' },
  dueToday: { id: 'home.due.today', defaultMessage: 'Due today, {time}' },
  dueInDays: { id: 'home.due.inDays', defaultMessage: '{days, plural, one {Due in # day} other {Due in # days}}' },
  dueOn: { id: 'home.due.on', defaultMessage: 'Due {date}' },
  dot: { id: 'home.dot', defaultMessage: '{first} · {second}' },
  committees: { id: 'home.forums', defaultMessage: 'My {forums}' },
  committeesFailed: { id: 'home.committees.failed', defaultMessage: 'Your {forums} could not be loaded.' },
  unitPhoneTitle: { id: 'home.unit.phoneTitle', defaultMessage: 'Your unit · {unit}' },
  unitLine: {
    id: 'home.unit.line',
    defaultMessage: '{waiting} waiting · {overdue} overdue · {old} over 10 days',
  },
  mostOverdue: {
    id: 'home.unit.mostOverdue',
    defaultMessage: 'Most overdue: {person}, {overdue} overdue of {pending} waiting',
  },
  alsoSee: { id: 'home.unit.alsoSee', defaultMessage: 'You also see <units></units> in the dashboard.' },
  tasksMore: {
    id: 'home.tasks.moreCount',
    defaultMessage: '{count, plural, one {# more in your Inbox.} other {# more in your Inbox.}}',
  },
  tasksMoreCalm: {
    id: 'home.tasks.moreCalm',
    defaultMessage:
      '{count, plural, one {# more in your Inbox, none due this week.} other {# more in your Inbox, none due this week.}}',
  },
  tileName: { id: 'home.glance.name', defaultMessage: '{label}: {count, number}. {sub}' },
  oldest: {
    id: 'home.glance.oldest',
    defaultMessage:
      '{bucket, select, b0 {Oldest: 0–2 working days} b3 {Oldest: 3–5 working days} b6 {Oldest: 6–10 working days} other {Oldest: over 10 working days}}',
  },
  overdueSub: {
    id: 'home.glance.overdue.sub',
    defaultMessage: '{count, plural, =0 {Nothing overdue} one {Show it} other {Show them}}',
  },
  inReviewSub: { id: 'home.glance.inReview.sub', defaultMessage: '{count, plural, =0 {None} other {Sent}}' },
  returnedSub: {
    id: 'home.glance.returned.sub',
    defaultMessage: '{count, plural, =0 {Nothing to change} other {Change and resubmit}}',
  },
  returnedLine: {
    id: 'home.mine.returned',
    defaultMessage: '{reference} · back with you since {when}: “{remark}”',
  },
  returnedBare: { id: 'home.mine.returned.bare', defaultMessage: '{reference} · back with you since {when}' },
  waitingFor: { id: 'home.mine.waitingFor', defaultMessage: '{reference} · waiting for {holders}' },
  withForum: { id: 'home.mine.withForum', defaultMessage: '{reference} · with the {committee}' },
  draftLine: { id: 'home.mine.draft', defaultMessage: 'Not submitted · changed {when}' },
})
