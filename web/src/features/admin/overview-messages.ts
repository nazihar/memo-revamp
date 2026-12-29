import { defineMessages, type MessageDescriptor, type NoMessageValues } from 'react-intl'

/**
 * The administration overview (feature updates, item 38). The entries' sentences keep the ids the old cards had
 * (`admin.card.*`); the `admin` catalogue part holds them.
 */
export const om = defineMessages<{
  title: NoMessageValues
  lead: NoMessageValues
  loading: NoMessageValues
  waitingTitle: NoMessageValues
  nothingWaiting: NoMessageValues
  waitingFailed: NoMessageValues
  settingsTitle: NoMessageValues
  tapGroup: NoMessageValues
  figures: NoMessageValues
  people: NoMessageValues
  invited: NoMessageValues
  overdue: NoMessageValues
  overdueSub: NoMessageValues
  letBackIn: NoMessageValues
  giveToSomeoneElse: NoMessageValues
  check: NoMessageValues
  review: NoMessageValues
  stuckWhy: NoMessageValues
  lastSevenDays: NoMessageValues
}>({
  title: { id: 'admin.home.title', defaultMessage: 'Overview' },
  lead: { id: 'admin.home.lead', defaultMessage: 'What needs an administrator, and every setting.' },
  loading: { id: 'admin.overview.loading', defaultMessage: 'Loading…' },
  waitingTitle: { id: 'admin.overview.waiting', defaultMessage: 'Waiting for you' },
  nothingWaiting: { id: 'admin.overview.nothingWaiting', defaultMessage: 'Nothing is waiting for you.' },
  waitingFailed: {
    id: 'admin.overview.waitingFailed',
    defaultMessage: 'Some of what may be waiting for you could not be loaded.',
  },
  settingsTitle: { id: 'admin.overview.settings', defaultMessage: 'All settings' },
  tapGroup: { id: 'admin.overview.tapGroup', defaultMessage: 'Tap a group to see its pages.' },
  figures: { id: 'admin.overview.figures', defaultMessage: 'Your organisation in figures' },
  people: { id: 'admin.overview.people', defaultMessage: 'People using memo' },
  invited: { id: 'admin.overview.invited', defaultMessage: 'Invited, not joined yet' },
  overdue: { id: 'admin.overview.overdue', defaultMessage: 'Overdue tasks' },
  overdueSub: { id: 'admin.overview.overdue.sub', defaultMessage: 'In the whole organisation' },
  letBackIn: { id: 'admin.overview.do.letBackIn', defaultMessage: 'Let back in' },
  giveToSomeoneElse: { id: 'admin.overview.do.giveToSomeoneElse', defaultMessage: 'Give to someone else' },
  check: { id: 'admin.overview.do.check', defaultMessage: 'Check' },
  review: { id: 'admin.overview.do.review', defaultMessage: 'Review' },
  stuckWhy: { id: 'admin.overview.stuck.why', defaultMessage: 'Their approver has left or can’t act' },
  lastSevenDays: { id: 'admin.overview.lastSevenDays', defaultMessage: 'Last 7 days' },
})

/** What a version in review is a version of; `doa` says it in its title already. */
export type ReviewKind = 'memoType' | 'workflow' | 'forumType' | 'doa'

export const omv = defineMessages<{
  lockedOut: { count: number }
  lockedOutMore: { names: string; more: number }
  lockedSince: { days: number }
  stuck: { count: number }
  oldest: { age: string }
  failedEmails: { count: number }
  version: { name: string; number: number }
  sentBy: { kind: string; name: string } & Record<string, string>
  sent: { days: number }
  canSignIn: { except: number }
  longest: { count: number; age: string }
  importing: { count: number }
  days: { count: number }
  weeks: { count: number }
  months: { count: number }
}>({
  lockedOut: {
    id: 'admin.overview.lockedOut',
    defaultMessage: '{count, plural, one {# person is locked out} other {# people are locked out}}',
  },
  lockedOutMore: { id: 'admin.overview.lockedOut.more', defaultMessage: '{names} and {more, number} more' },
  lockedSince: {
    id: 'admin.overview.lockedOut.since',
    defaultMessage: '{days, plural, =0 {Since today} =1 {Since yesterday} other {For # days}}',
  },
  stuck: {
    id: 'admin.overview.stuck',
    defaultMessage: '{count, plural, one {# task is stuck} other {# tasks are stuck}}',
  },
  oldest: { id: 'admin.overview.oldest', defaultMessage: 'Oldest: {age}' },
  failedEmails: {
    id: 'admin.overview.failedEmails',
    defaultMessage: '{count, plural, one {# email could not be delivered} other {# emails could not be delivered}}',
  },
  version: { id: 'admin.overview.version', defaultMessage: '{name}, version {number}' },
  sentBy: {
    id: 'admin.overview.sentBy',
    defaultMessage:
      '{kind, select, memoType {Memo type, sent by {name}} workflow {Workflow, sent by {name}} forumType {{Forum} type, sent by {name}} other {Sent by {name}}}',
  },
  sent: {
    id: 'admin.overview.sent',
    defaultMessage: '{days, plural, =0 {Today} =1 {Yesterday} other {# days ago}}',
  },
  canSignIn: {
    id: 'admin.overview.people.canSignIn',
    defaultMessage: '{except, plural, =0 {All can sign in} other {All can sign in, except #}}',
  },
  longest: {
    id: 'admin.overview.invited.longest',
    defaultMessage: '{count, plural, =0 {Everyone has joined} other {Longest: {age}}}',
  },
  importing: { id: 'admin.overview.importing', defaultMessage: '{count, number} in progress' },
  days: {
    id: 'admin.overview.age.days',
    defaultMessage: '{count, plural, =0 {today} one {# day} other {# days}}',
  },
  weeks: { id: 'admin.overview.age.weeks', defaultMessage: '{count, plural, one {# week} other {# weeks}}' },
  months: { id: 'admin.overview.age.months', defaultMessage: '{count, plural, one {# month} other {# months}}' },
})

/** One line per administration page, by its entry id in `app/navigation.ts` (all 19, Audit included). */
export const entrySentences: Record<string, MessageDescriptor> = defineMessages({
  users: { id: 'admin.card.users', defaultMessage: 'Invite people, reset sign-in' },
  roles: { id: 'admin.card.roles', defaultMessage: 'Who may do what' },
  classifications: { id: 'admin.card.classifications', defaultMessage: 'Classification levels' },
  memoTypes: { id: 'admin.card.memoTypes', defaultMessage: 'Forms, numbering and approval' },
  memoNumbering: { id: 'admin.card.memoNumbering', defaultMessage: 'Every number given' },
  distributionLists: { id: 'admin.card.distributionLists', defaultMessage: 'Groups to copy memos to' },
  forumTypes: { id: 'admin.card.forumTypes', defaultMessage: 'Quorum, meetings and terms' },
  workflows: { id: 'admin.card.workflows', defaultMessage: 'How memos move from step to step' },
  doa: { id: 'admin.card.doa', defaultMessage: 'Who must approve which memos' },
  queues: { id: 'admin.card.queues', defaultMessage: 'Steps that go to a team' },
  substitutions: { id: 'admin.card.substitutions', defaultMessage: 'Who acts for people who are away' },
  calendar: { id: 'admin.card.calendar', defaultMessage: 'Working hours and holidays' },
  workflowTasks: { id: 'admin.card.workflowTasks', defaultMessage: 'Give a task to someone else' },
  security: { id: 'admin.card.security', defaultMessage: 'Sign-in, passwords and lockout' },
  email: { id: 'admin.card.email', defaultMessage: 'Your mail server and delivery' },
  branding: { id: 'admin.card.branding', defaultMessage: 'Logo and colours' },
  language: { id: 'admin.card.language', defaultMessage: 'Language, time zone, your words' },
  audit: { id: 'admin.card.audit', defaultMessage: 'Who changed what' },
  imports: { id: 'admin.card.imports', defaultMessage: 'Bring memos from an earlier system' },
})
