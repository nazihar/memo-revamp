import { defineMessages, type MessageDescriptor } from 'react-intl'

/**
 * The administration overview (redesign E07 T3, design §4.1, the AdminOverview boards). The entries' sentences keep
 * the ids the old cards had (`admin.card.*`), so their translations stay; the `admin` catalogue part holds them.
 */
export const om = defineMessages({
  title: { id: 'admin.home.title', defaultMessage: 'Administration' },
  lead: {
    id: 'admin.home.lead',
    defaultMessage: 'Settings for your whole organisation. You see the parts you may change.',
  },
  footer: { id: 'admin.overview.footer', defaultMessage: 'You see only the parts your roles let you change.' },
  waitingTitle: { id: 'admin.overview.waiting', defaultMessage: 'Waiting for you' },
  nothingWaiting: { id: 'admin.overview.nothingWaiting', defaultMessage: 'Nothing is waiting for you.' },
})

export const omv = defineMessages<{
  blocked: { count: number }
  review: { name: string; number: number }
  failedEmails: { count: number }
  locked: { count: number }
  imports: { count: number }
  badgeLocked: { count: number }
  badgeReview: { count: number }
  badgeWaiting: { count: number }
  badgeFailed: { count: number }
  badgeImports: { count: number }
}>({
  blocked: {
    id: 'admin.overview.waiting.blocked',
    defaultMessage:
      '{count, plural, one {# task is waiting for reassignment.} other {# tasks are waiting for reassignment.}}',
  },
  review: {
    id: 'admin.overview.waiting.review',
    defaultMessage: '{name} version {number} is waiting for your review.',
  },
  failedEmails: {
    id: 'admin.overview.waiting.failedEmails',
    defaultMessage: '{count, plural, one {# email could not be delivered.} other {# emails could not be delivered.}}',
  },
  locked: {
    id: 'admin.overview.waiting.locked',
    defaultMessage: '{count, plural, one {# person is locked out.} other {# people are locked out.}}',
  },
  imports: {
    id: 'admin.overview.waiting.imports',
    defaultMessage: '{count, plural, one {# import is in progress.} other {# imports are in progress.}}',
  },
  badgeLocked: { id: 'admin.overview.badge.locked', defaultMessage: '{count, number} locked' },
  badgeReview: { id: 'admin.overview.badge.review', defaultMessage: '{count, number} to review' },
  badgeWaiting: { id: 'admin.overview.badge.waiting', defaultMessage: '{count, number} waiting' },
  badgeFailed: { id: 'admin.overview.badge.failed', defaultMessage: '{count, number} failed' },
  badgeImports: { id: 'admin.overview.badge.imports', defaultMessage: '{count, number} in progress' },
})

/** One sentence per administration page, by its entry id in `app/navigation.ts` (D1: all 19, Audit included). */
export const entrySentences: Record<string, MessageDescriptor> = defineMessages({
  users: { id: 'admin.card.users', defaultMessage: 'Invite people, reset sign-in, end sessions.' },
  roles: { id: 'admin.card.roles', defaultMessage: 'Who may do what, for the whole organisation or one part.' },
  classifications: { id: 'admin.card.classifications', defaultMessage: 'Classification levels and clearances.' },
  memoTypes: { id: 'admin.card.memoTypes', defaultMessage: 'Forms, numbering and approval of each kind of memo.' },
  memoNumbering: { id: 'admin.card.memoNumbering', defaultMessage: 'Every number given, by series and period.' },
  distributionLists: { id: 'admin.card.distributionLists', defaultMessage: 'Groups to copy memos to.' },
  forumTypes: {
    id: 'admin.card.forumTypes',
    defaultMessage: 'Policy for each kind of {forum}: quorum, meetings, outcomes and terms of office.',
  },
  workflows: { id: 'admin.card.workflows', defaultMessage: 'How memos move from step to step.' },
  doa: { id: 'admin.card.doa', defaultMessage: 'Who must approve which memos.' },
  queues: { id: 'admin.card.queues', defaultMessage: 'Steps that go to a team; one member claims.' },
  substitutions: { id: 'admin.card.substitutions', defaultMessage: 'Who acts for people who are away.' },
  calendar: { id: 'admin.card.calendar', defaultMessage: 'Working hours and holidays for deadlines.' },
  workflowTasks: {
    id: 'admin.card.workflowTasks',
    defaultMessage: 'Give a task to someone else when its approver cannot act.',
  },
  security: { id: 'admin.card.security', defaultMessage: 'Two-step sign-in, session length, passwords and lockout.' },
  email: { id: 'admin.card.email', defaultMessage: 'Your mail server and the delivery log.' },
  branding: { id: 'admin.card.branding', defaultMessage: 'Logo and colours.' },
  language: { id: 'admin.card.language', defaultMessage: 'Default language, time zone and your own words.' },
  audit: { id: 'admin.card.audit', defaultMessage: 'Who changed what, and a verifiable export.' },
  imports: { id: 'admin.card.imports', defaultMessage: 'Bring memos from an earlier system.' },
})
