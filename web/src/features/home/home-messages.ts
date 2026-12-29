import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Home's words (feature updates, item 37). They are in the `home` catalogue part, which loads with `/` only, so they
 * stay out of core (whose Arabic part is near its 15 KiB limit). Home takes no words from the `meetings` part: it would
 * bring the whole of it to the first page.
 */
export const hm = defineMessages({
  loading: { id: 'home.loading', defaultMessage: 'Loading…' },
  figures: { id: 'home.figures', defaultMessage: 'Your figures' },
  none: { id: 'home.figure.none', defaultMessage: '–' },
  notLoaded: { id: 'home.figure.notLoaded', defaultMessage: 'Could not be loaded' },

  waiting: { id: 'home.waiting', defaultMessage: 'Waiting for you' },
  nothingWaiting: { id: 'home.waiting.empty', defaultMessage: 'Nothing is waiting for you.' },
  waitingFailed: { id: 'home.waiting.failed', defaultMessage: 'Some of what waits for you could not be loaded.' },
  showFewer: { id: 'home.waiting.fewer', defaultMessage: 'Show fewer' },

  progress: { id: 'home.progress', defaultMessage: 'Your memos in progress' },
  progressNone: { id: 'home.progress.none', defaultMessage: 'Nothing in review' },
  progressFailed: { id: 'home.progress.failed', defaultMessage: 'Your memos could not be loaded.' },
  seeInMemos: { id: 'home.progress.one', defaultMessage: 'See it in Memos' },
  inReview: { id: 'home.progress.inReview', defaultMessage: 'In review' },

  meetingsWeek: { id: 'home.meetingsWeek', defaultMessage: 'Meetings this week' },
  nonePlanned: { id: 'home.meetingsWeek.none', defaultMessage: 'None planned' },
  comingUp: { id: 'home.comingUp', defaultMessage: 'Coming up' },
  allMeetings: { id: 'home.comingUp.all', defaultMessage: 'All meetings' },
  meetingsFailed: { id: 'home.meetings.failed', defaultMessage: 'Your meetings could not be loaded.' },
  online: { id: 'home.meeting.online', defaultMessage: 'Online' },

  teamOverdue: { id: 'home.team.overdue', defaultMessage: 'Overdue in your team' },
  decisionsTake: { id: 'home.decisions', defaultMessage: 'Decisions usually take' },
  decisionsPeriod: { id: 'home.decisions.period', defaultMessage: 'Memos you’re part of, last 12 weeks' },
  decisionsNone: { id: 'home.decisions.none', defaultMessage: 'No decisions in the last 12 weeks' },

  goTo: { id: 'home.goTo', defaultMessage: 'Go to' },
  saved: { id: 'home.goTo.saved', defaultMessage: 'Saved searches' },

  claimedByYou: { id: 'home.tasks.claimedByYou', defaultMessage: 'Claimed by you' },
  shared: { id: 'home.tasks.shared', defaultMessage: 'Shared' },

  opinion: { id: 'home.do.opinion', defaultMessage: 'Give opinion' },
  answer: { id: 'home.do.answer', defaultMessage: 'Answer' },
  approve: { id: 'home.do.approve', defaultMessage: 'Approve' },
  recommend: { id: 'home.do.recommend', defaultMessage: 'Recommend' },
  resubmit: { id: 'home.do.resubmit', defaultMessage: 'Change and resubmit' },
  vote: { id: 'home.do.vote', defaultMessage: 'Vote' },
  review: { id: 'home.do.review', defaultMessage: 'Review' },
  reply: { id: 'home.do.reply', defaultMessage: 'Will you attend?' },
  minutesRead: { id: 'home.do.minutes.read', defaultMessage: 'Read the minutes' },
  minutesComment: { id: 'home.do.minutes.comment', defaultMessage: 'Comment on minutes' },
  minutesReview: { id: 'home.do.minutes.review', defaultMessage: 'Review the minutes' },
  minutesApprove: { id: 'home.do.minutes.approve', defaultMessage: 'Approve the minutes' },
  signMinutes: { id: 'home.do.sign.minutes', defaultMessage: 'Sign the minutes' },
  signExtract: { id: 'home.do.sign.extract', defaultMessage: 'Sign the extract' },
  complete: { id: 'home.do.complete', defaultMessage: 'Complete' },
  verify: { id: 'home.do.verify', defaultMessage: 'Verify' },
  triage: { id: 'home.do.triage', defaultMessage: 'Sort papers' },
  publishAgenda: { id: 'home.do.publishAgenda', defaultMessage: 'Publish the agenda' },
  answerSuggestions: { id: 'home.do.suggestions', defaultMessage: 'Answer suggestions' },
  checkInvitations: { id: 'home.do.invitations', defaultMessage: 'Check invitations' },
  latePapers: { id: 'home.do.late', defaultMessage: 'Late papers' },
  sendActions: { id: 'home.do.sendActions', defaultMessage: 'Send actions' },
  circulateMinutes: { id: 'home.do.circulate', defaultMessage: 'Circulate minutes' },
  holdMeeting: { id: 'home.do.request', defaultMessage: 'Answer a request' },

  dueTomorrow: { id: 'home.due.tomorrow', defaultMessage: 'Due tomorrow' },
  dueTodayPlain: { id: 'home.due.todayPlain', defaultMessage: 'Due today' },
  openNow: { id: 'home.vote.openNow', defaultMessage: 'Open now' },
  closing: { id: 'home.vote.closing', defaultMessage: 'Closing now' },
  closesTomorrow: { id: 'home.vote.tomorrow', defaultMessage: 'Closes tomorrow' },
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
  closesToday: { time: string }
  closesInDays: { days: number }
  closesOn: { date: string }
  meetingIn: { days: number }
  sentBack: { when: string }
  since: { date: string }
  dot: { first: string; second: string }
  remark: { by: string; remark: string }
  overdueCount: { count: number }
  showAll: { count: number }
  moreInMemos: { count: number }
  longestWait: { days: number }
  withFor: { who: string; days: number }
  committee: { name: string }
  all: { count: number }
  next: { when: string }
  dayTime: { day: string; time: string }
  cityTime: { time: string; city: string }
  placeOrOnline: { place: string }
  days: { days: number }
  drafts: { count: number }
  committees: TermValues
  meetingOn: { name: string; date: string }
  papersOf: { committee: string; count: number }
  agendasOf: { committee: string; count: number }
  suggestionsOf: { committee: string; count: number }
  invitationsOf: { committee: string; count: number }
  lateOf: { committee: string; count: number }
  draftActionsOf: { committee: string; count: number }
  minutesOf: { committee: string; count: number }
  requestOf: { committee: string; from: string }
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
  closesToday: { id: 'home.vote.today', defaultMessage: 'Closes today, {time}' },
  closesInDays: {
    id: 'home.vote.inDays',
    defaultMessage: '{days, plural, one {Closes in # day} other {Closes in # days}}',
  },
  closesOn: { id: 'home.vote.on', defaultMessage: 'Closes {date}' },
  meetingIn: {
    id: 'home.meeting.in',
    defaultMessage:
      '{days, plural, =0 {Meeting today} =1 {Meeting tomorrow} one {Meeting in # day} other {Meeting in # days}}',
  },
  sentBack: { id: 'home.sentBack', defaultMessage: 'Sent back {when}' },
  since: { id: 'home.since', defaultMessage: 'Since {date}' },
  dot: { id: 'home.dot', defaultMessage: '{first} · {second}' },
  remark: { id: 'home.remark', defaultMessage: '{by}: “{remark}”' },
  overdueCount: {
    id: 'home.waiting.overdue',
    defaultMessage: '{count, plural, =0 {Nothing overdue} one {# overdue} other {# overdue}}',
  },
  showAll: { id: 'home.waiting.all', defaultMessage: 'Show all {count, number}' },
  moreInMemos: {
    id: 'home.waiting.more',
    defaultMessage: '{count, plural, one {# more in Memos} other {# more in Memos}}',
  },
  longestWait: {
    id: 'home.progress.longest',
    defaultMessage:
      '{days, plural, =0 {Longest wait: since today} one {Longest wait: # day} other {Longest wait: # days}}',
  },
  withFor: {
    id: 'home.progress.with',
    defaultMessage:
      '{days, plural, =0 {With {who} since today} one {With {who} for # day} other {With {who} for # days}}',
  },
  committee: { id: 'home.progress.committee', defaultMessage: 'the {name}' },
  all: { id: 'home.progress.all', defaultMessage: 'All {count, number}' },
  next: { id: 'home.meetingsWeek.next', defaultMessage: 'Next: {when}' },
  dayTime: { id: 'home.meeting.dayTime', defaultMessage: '{day}, {time}' },
  cityTime: { id: 'home.meeting.cityTime', defaultMessage: '{time} {city} time' },
  placeOrOnline: { id: 'home.meeting.hybrid', defaultMessage: '{place}, or online' },
  days: { id: 'home.decisions.days', defaultMessage: '{days, plural, =0 {Under a day} one {# day} other {# days}}' },
  drafts: { id: 'home.goTo.drafts', defaultMessage: '{count, plural, =0 {Your drafts} other {Your drafts (#)}}' },
  committees: { id: 'home.forums', defaultMessage: 'Your {forums}' },
  meetingOn: { id: 'home.work.meetingOn', defaultMessage: '{name}, {date}' },
  papersOf: {
    id: 'home.work.papers',
    defaultMessage: '{committee}: {count, plural, one {# new paper} other {# new papers}}',
  },
  agendasOf: {
    id: 'home.work.agendas',
    defaultMessage: '{committee}: {count, plural, one {# agenda} other {# agendas}}',
  },
  suggestionsOf: {
    id: 'home.work.suggestions',
    defaultMessage:
      '{committee}: {count, plural, one {# suggestion on the minutes} other {# suggestions on the minutes}}',
  },
  invitationsOf: {
    id: 'home.work.invitations',
    defaultMessage: '{committee}: {count, plural, one {# not delivered} other {# not delivered}}',
  },
  lateOf: {
    id: 'home.work.late',
    defaultMessage: '{committee}: {count, plural, one {# waits for the chair} other {# wait for the chair}}',
  },
  draftActionsOf: {
    id: 'home.work.drafts',
    defaultMessage: '{committee}: {count, plural, one {# draft} other {# drafts}}',
  },
  minutesOf: {
    id: 'home.work.minutes',
    defaultMessage: '{committee}: {count, plural, one {# meeting} other {# meetings}}',
  },
  requestOf: { id: 'home.work.request', defaultMessage: '{from} asks {committee} to hold a meeting' },
})
