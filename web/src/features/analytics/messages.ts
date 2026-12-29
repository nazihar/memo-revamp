import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Committee analytics (Phase 4 E08 T7, flows AU–AW). These load with `/analytics` (the `analytics` catalogue part), never
 * with the core part. `{Forum}` and its kin are the organisation's terms (ADR-0032).
 */
export const am = defineMessages({
  detailLead: {
    id: 'analytics.detail.lead',
    defaultMessage: 'These figures count only the meetings, decisions and actions you can see.',
  },

  period: { id: 'analytics.period', defaultMessage: 'Period' },
  period12m: { id: 'analytics.period.12m', defaultMessage: 'Last 12 months' },
  period2y: { id: 'analytics.period.2y', defaultMessage: 'Last 2 years' },
  period5y: { id: 'analytics.period.5y', defaultMessage: 'Last 5 years' },
  periodThisYear: { id: 'analytics.period.thisYear', defaultMessage: 'This year so far' },
  periodLastYear: { id: 'analytics.period.lastYear', defaultMessage: 'Last calendar year' },
  periodCustom: { id: 'analytics.period.custom', defaultMessage: 'Choose dates' },
  dates: { id: 'analytics.period.custom.dates', defaultMessage: 'Dates' },
  apply: { id: 'analytics.period.apply', defaultMessage: 'Show' },
  periodPrefix: { id: 'analytics.period.prefix', defaultMessage: 'Period:' },
  // A period with one end open (only To given): the server's own start.
  periodOpen: { id: 'analytics.period.open', defaultMessage: '…' },
  periodTooLong: {
    id: 'analytics.period.tooLong',
    defaultMessage: 'A period can be at most 10 years. Choose a shorter one.',
  },
  periodBackwards: {
    id: 'analytics.period.backwards',
    defaultMessage: 'The period must end on or after the day it starts.',
  },

  measureAttendance: { id: 'analytics.measure.attendance', defaultMessage: 'Attendance' },
  measureTiming: { id: 'analytics.measure.timing', defaultMessage: 'Decisions usually take' },
  measurePapers: { id: 'analytics.measure.papers', defaultMessage: 'Papers on time' },
  noMeetings: { id: 'analytics.noMeetings', defaultMessage: 'No meeting was held in this period.' },
  tooFew: { id: 'analytics.tooFew', defaultMessage: 'Too few decisions to show a typical time' },
  noDeadline: { id: 'analytics.noDeadline', defaultMessage: 'No meeting had a papers deadline.' },
  none: { id: 'analytics.none', defaultMessage: 'None' },
  // The overview's table and a committee's tabs (the CommitteeAnalytics boards, 2026-12-17)
  colOverdueActions: { id: 'analytics.col.overdueActions', defaultMessage: 'Overdue actions' },
  marked: { id: 'analytics.marked', defaultMessage: 'needs attention' },
  seeActions: { id: 'analytics.attention.seeActions', defaultMessage: 'See actions' },
  seeMeetings: { id: 'analytics.attention.seeMeetings', defaultMessage: 'See meetings' },
  seeAttendance: { id: 'analytics.attention.seeAttendance', defaultMessage: 'See attendance' },
  // The organisation's limits (feature updates round 2, item 36)
  limitsChange: { id: 'analytics.limits.change', defaultMessage: 'Change the limits' },
  limitsTitle: { id: 'analytics.limits.title', defaultMessage: 'When a figure needs attention' },
  limitsLead: {
    id: 'analytics.limits.lead',
    defaultMessage: 'A figure past its limit is marked and listed at the top of the page, for everyone.',
  },
  limitAttendance: { id: 'analytics.limits.attendance', defaultMessage: 'Attendance below (%)' },
  limitPapers: { id: 'analytics.limits.papers', defaultMessage: 'Papers on time below (%)' },
  limitOverdue: { id: 'analytics.limits.overdue', defaultMessage: 'Actions overdue for more than (days)' },
  limitsSave: { id: 'analytics.limits.save', defaultMessage: 'Save the limits' },
  limitsSaved: { id: 'analytics.limits.saved', defaultMessage: 'Saved.' },
  limitsStale: {
    id: 'analytics.limits.stale',
    defaultMessage: 'Someone else changed the limits meanwhile. Close this and open it again to see them.',
  },
  wholeNumber: { id: 'analytics.limits.wholeNumber', defaultMessage: 'A whole number.' },
  tooFewShort: { id: 'analytics.tooFewShort', defaultMessage: 'Too few to show' },
  noMeetingsHeld: { id: 'analytics.noMeetingsHeld', defaultMessage: 'No meeting held' },
  tabAttendance: { id: 'analytics.tab.attendance', defaultMessage: 'Attendance' },
  tabActions: { id: 'analytics.tab.actions', defaultMessage: 'Actions' },
  tabDecisions: { id: 'analytics.tab.decisions', defaultMessage: 'Decisions' },
  tabMeetings: { id: 'analytics.tab.meetings', defaultMessage: 'Meetings' },
  orderNameLine: { id: 'analytics.attendance.orderNameLine', defaultMessage: 'by name' },
  orderRateLine: { id: 'analytics.attendance.orderRateLine', defaultMessage: 'by rate, highest first' },
  seatShortIN_PERSON: { id: 'analytics.seat.short.inPerson', defaultMessage: 'In person' },
  seatShortREMOTE: { id: 'analytics.seat.short.remote', defaultMessage: 'Remotely' },
  seatShortAPOLOGIES: { id: 'analytics.seat.short.apologies', defaultMessage: 'Apologies' },
  seatShortABSENT: { id: 'analytics.seat.short.absent', defaultMessage: 'Absent' },

  // Into the decision register (E08 T6, design §2.6)
  linkDecisions: { id: 'analytics.link.decisions', defaultMessage: 'Open these decisions' },
  linkDeferred: { id: 'analytics.link.deferred', defaultMessage: 'Open deferred items' },
  linkBackToAttendance: { id: 'analytics.link.backToAttendance', defaultMessage: 'Back to attendance' },

  // AW, a committee's detail
  timingTitle: { id: 'analytics.timing.title', defaultMessage: 'How long decisions take' },
  timingNone: { id: 'analytics.timing.none', defaultMessage: 'No decision on a submission you can see in full.' },
  timingTooFew: {
    id: 'analytics.timing.tooFew',
    defaultMessage: 'Too few decisions to show a typical time.',
  },
  colQuarter: { id: 'analytics.col.quarter', defaultMessage: 'Quarter' },
  colDecisions: { id: 'analytics.col.decisions', defaultMessage: 'Decisions' },
  colMedian: { id: 'analytics.col.median', defaultMessage: 'Usually' },
  colP90: { id: 'analytics.col.p90', defaultMessage: 'Most within (9 in 10)' },
  workingDays: { id: 'analytics.workingDays', defaultMessage: 'Count working days' },
  workingDaysHint: {
    id: 'analytics.workingDays.hint',
    defaultMessage: 'Calendar days by default; working days follow the business calendar.',
  },
  noMemoType: { id: 'analytics.noMemoType', defaultMessage: 'No memo type' },
  deferralsTitle: { id: 'analytics.deferrals.title', defaultMessage: 'Items deferred' },
  colDeferred: { id: 'analytics.col.deferred', defaultMessage: 'Deferred' },
  colShare: { id: 'analytics.col.share', defaultMessage: 'Share' },
  actionsTitle: { id: 'analytics.actions.title', defaultMessage: 'Actions overdue by owner' },
  actionsNone: { id: 'analytics.actions.none', defaultMessage: 'No action you can see is overdue.' },
  colOwner: { id: 'analytics.col.owner', defaultMessage: 'Owner' },
  colOverdue: { id: 'analytics.col.overdue', defaultMessage: 'Overdue' },
  col1To30: { id: 'analytics.col.1to30', defaultMessage: '1–30 days' },
  col31To90: { id: 'analytics.col.31to90', defaultMessage: '31–90 days' },
  colOver90: { id: 'analytics.col.over90', defaultMessage: 'Over 90 days' },
  colRevised: { id: 'analytics.col.revised', defaultMessage: 'Date changed' },
  unknownOwner: { id: 'analytics.unknownOwner', defaultMessage: 'Owner not known' },
  papersTitle: { id: 'analytics.papers.title', defaultMessage: 'Papers on time' },
  colMeeting: { id: 'analytics.col.meeting', defaultMessage: 'Meeting' },
  colDate: { id: 'analytics.col.date', defaultMessage: 'Date' },
  colPapers: { id: 'analytics.col.papers', defaultMessage: 'Agenda and papers' },
  colLateItems: { id: 'analytics.col.lateItems', defaultMessage: 'Late items' },
  colLatePapers: { id: 'analytics.col.latePapers', defaultMessage: 'Late papers' },
  colAttendedOf: { id: 'analytics.col.attendedOf', defaultMessage: 'Attendance' },
  onTime: { id: 'analytics.papers.onTime', defaultMessage: 'On time' },
  late: { id: 'analytics.papers.late', defaultMessage: 'Late' },
  noDeadlineWord: { id: 'analytics.papers.noDeadline', defaultMessage: 'No deadline' },
  papersNone: { id: 'analytics.papers.none', defaultMessage: 'No meeting was held in this period.' },

  // AV, attendance per member
  export: { id: 'analytics.attendance.export', defaultMessage: 'Export for the annual report' },
  exported: { id: 'analytics.attendance.exported', defaultMessage: 'The attendance workbook has been downloaded.' },
  exportFailed: { id: 'analytics.attendance.exportFailed', defaultMessage: 'The export could not be made. Try again.' },
  exportTooMany: {
    id: 'analytics.attendance.exportTooMany',
    defaultMessage: 'You have exported 5 times in the last hour. Please try again later.',
  },
  colMember: { id: 'analytics.col.member', defaultMessage: 'Member' },
  colRole: { id: 'analytics.col.role', defaultMessage: 'Role' },
  colExpected: { id: 'analytics.col.expected', defaultMessage: 'Expected' },
  colAttended: { id: 'analytics.col.attended', defaultMessage: 'Attended' },
  colRemote: { id: 'analytics.col.remote', defaultMessage: 'Of which remote' },
  colApologies: { id: 'analytics.col.apologies', defaultMessage: 'Apologies' },
  colAbsent: { id: 'analytics.col.absent', defaultMessage: 'Absent' },
  colRate: { id: 'analytics.col.rate', defaultMessage: 'Rate' },
  order: { id: 'analytics.attendance.order', defaultMessage: 'Order' },
  orderName: { id: 'analytics.attendance.orderName', defaultMessage: 'By name' },
  orderRate: { id: 'analytics.attendance.orderRate', defaultMessage: 'By rate, highest first' },
  altNote: {
    id: 'analytics.attendance.altNote',
    defaultMessage:
      '“By alternate”: an alternate attended in the member’s place; this is not counted as the member’s attendance.',
  },
  membersOmitted: {
    id: 'analytics.attendance.membersOmitted',
    defaultMessage:
      'Attendance per member covers at most 5 years. Choose a shorter period to see each member and to export.',
  },
  noRows: { id: 'analytics.attendance.noRows', defaultMessage: 'Nobody held a seat at a meeting in this period.' },
  noOwnRow: { id: 'analytics.attendance.noOwnRow', defaultMessage: 'You held no seat at a meeting in this period.' },
  memberTitle: { id: 'analytics.member.title', defaultMessage: 'Meetings and attendance' },
  memberNone: { id: 'analytics.member.none', defaultMessage: 'This person held no seat at a meeting in this period.' },
  colAttendance: { id: 'analytics.col.attendance', defaultMessage: 'Attendance' },
  unnamed: { id: 'analytics.unnamed', defaultMessage: 'Name not available' },

  roleCHAIR: { id: 'analytics.role.chair', defaultMessage: 'Chair' },
  roleVICE_CHAIR: { id: 'analytics.role.viceChair', defaultMessage: 'Vice-chair' },
  roleSECRETARY: { id: 'analytics.role.secretary', defaultMessage: 'Secretary' },
  roleMEMBER: { id: 'analytics.role.member', defaultMessage: 'Member' },
  roleSTANDING_INVITEE: { id: 'analytics.role.standingInvitee', defaultMessage: 'Standing invitee' },
  roleOBSERVER: { id: 'analytics.role.observer', defaultMessage: 'Observer' },
  byAlternateWord: { id: 'analytics.seat.byAlternate', defaultMessage: 'represented by their alternate' },
  joinedLateWord: { id: 'analytics.seat.joinedLate', defaultMessage: 'joined late' },
  leftEarlyWord: { id: 'analytics.seat.leftEarly', defaultMessage: 'left early' },
})

/** Messages with values. */
export const amv = defineMessages<{
  basis: { count: number }
  ofTotal: { part: number; total: number }
  byMemoType: { list: string }
  lateCounts: { items: number; papers: number }
  days: { days: number }
  quarter: { quarter: number; year: string }
  memoTypeTiming: { type: string; days: number; decisions: number }
  memoTypeFew: { type: string; decisions: number }
  timingSummary: { median: number; p90: number }
  deferralsSummary: { deferred: number; decisions: number; percent: string; twice: number }
  actionsSummary: { count: number; over90: number }
  closedSummary: { closed: number; original: number; agreed: number }
  papersSummary: { onTime: number; meetings: number }
  papersLate: { papers: number; items: number }
  meetingOf: { date: string }
  ownerHolder: { owner: string; holder: string }
  attendanceHeading: { committee: string }
  ownRow: { forum: string; attended: number; expected: number; rate: string; overall: string }
  expectedFrom: { expected: number; from: string }
  expectedTo: { expected: number; to: string }
  expectedFromTo: { expected: number; from: string; to: string }
  apologiesAlt: { apologies: number; alternate: number }
  memberHeading: { name: string }
  memberLead: { attended: number; expected: number; rate: string }
  attendedOf: { attended: number; expected: number }
  periodDates: { from: string; to: string }
  periodNamed: { period: string }
  dot: { first: string; second: string }
  showCommittees: { count: number; forum: string; forums: string }
  overviewLine: { count: number; forum: string; forums: string; from: string; to: string }
  meetingsHeld: { count: number }
  aside: { text: string }
  lead: { name: string }
  overdueLong: { count: number; over: number; days: number }
  overdueEvery: { count: number; days: number }
  overdueShort: { count: number; over: number; days: number }
  attentionActions: { count: number; days: number }
  attentionAttendance: { rate: string }
  attentionPapers: { late: number; total: number }
  attentionBoth: { rate: string; late: number; total: number }
  limitsNote: { attendance: string; papers: string; days: number }
  cardOverdue: { count: number }
  heldAndRate: { meetings: number; rate: string }
  ownersLine: { count: number }
  cardAges: { a: number; b: number; c: number }
  cardRevised: { count: number }
  cardDecisions: { count: number }
  cardMedian: { median: number; p90: number }
  cardDeferredShare: { count: number; share: string }
  meetingsLine: { count: number }
  cardAttendedOf: { attended: string }
  membersLine: { count: number; order: string }
  cardAttended: { attended: number; expected: string }
  cardRemote: { count: number }
  cardApologies: { apologies: string }
  cardAbsent: { count: number }
  backTo: { name: string }
  memberLine: { count: number; from: string; to: string }
}>({
  basis: {
    id: 'analytics.basis',
    defaultMessage:
      '{count, plural, =0 {No decision you can see in full in this period.} one {Based on # decision you can see in full.} other {Based on # decisions you can see in full.}}',
  },
  ofTotal: { id: 'analytics.ofTotal', defaultMessage: '{part} of {total}' },
  byMemoType: { id: 'analytics.byMemoType', defaultMessage: 'By memo type: {list}' },
  lateCounts: {
    id: 'analytics.papers.lateCounts',
    defaultMessage:
      '{items, plural, one {# late item} other {# late items}}, {papers, plural, one {# late paper} other {# late papers}}',
  },
  days: { id: 'analytics.days', defaultMessage: '{days, plural, =0 {less than a day} one {# day} other {# days}}' },
  quarter: { id: 'analytics.quarter', defaultMessage: 'Q{quarter} {year}' },
  memoTypeTiming: {
    id: 'analytics.memoType.timing',
    defaultMessage: '{type}: {days, plural, one {# day} other {# days}} ({decisions})',
  },
  memoTypeFew: {
    id: 'analytics.memoType.few',
    defaultMessage: '{type}: too few to show ({decisions})',
  },
  timingSummary: {
    id: 'analytics.timing.summary',
    defaultMessage:
      'Decisions usually take {median, plural, =0 {less than a day} one {# day} other {# days}}. Most (9 in 10) take {p90, plural, =0 {less than a day} one {# day or less} other {# days or less}}.',
  },
  deferralsSummary: {
    id: 'analytics.deferrals.summary',
    defaultMessage:
      'Items deferred: {deferred} of {decisions} ({percent}); {twice, plural, =0 {no item deferred twice} one {# item deferred twice} other {# items deferred twice}}.',
  },
  actionsSummary: {
    id: 'analytics.actions.summary',
    defaultMessage:
      '{count, plural, one {# action is overdue} other {# actions are overdue}}; {over90, plural, =0 {none for over 90 days} other {# for over 90 days}}.',
  },
  closedSummary: {
    id: 'analytics.closed.summary',
    defaultMessage:
      '{closed, plural, =0 {No action was closed in the period.} one {# closed in the period: {original} by the original date, {agreed} by the agreed date.} other {# closed in the period: {original} by the original date, {agreed} by the agreed date.}}',
  },
  papersSummary: {
    id: 'analytics.papers.summary',
    defaultMessage:
      'Papers on time: {onTime} of {meetings, plural, one {# meeting} other {# meetings}} with a deadline.',
  },
  papersLate: {
    id: 'analytics.papers.lateSummary',
    defaultMessage:
      '{papers, plural, one {# late paper} other {# late papers}} and {items, plural, one {# late item} other {# late items}} in the period.',
  },
  meetingOf: { id: 'analytics.meetingOf', defaultMessage: 'Meeting of {date}' },
  ownerHolder: { id: 'analytics.ownerHolder', defaultMessage: '{owner} ({holder})' },
  attendanceHeading: { id: 'analytics.attendance.heading', defaultMessage: '{committee} — attendance' },
  ownRow: {
    id: 'analytics.attendance.ownRow',
    defaultMessage:
      'Your attendance: {attended} of {expected, plural, one {# meeting} other {# meetings}} ({rate}). The {forum}’s overall attendance: {overall}.',
  },
  expectedFrom: { id: 'analytics.attendance.expectedFrom', defaultMessage: '{expected} (from {from})' },
  expectedTo: { id: 'analytics.attendance.expectedTo', defaultMessage: '{expected} (to {to})' },
  expectedFromTo: { id: 'analytics.attendance.expectedFromTo', defaultMessage: '{expected} (from {from} to {to})' },
  apologiesAlt: { id: 'analytics.attendance.apologiesAlt', defaultMessage: '{apologies} ({alternate} by alternate)' },
  memberHeading: { id: 'analytics.member.heading', defaultMessage: '{name}' },
  memberLead: {
    id: 'analytics.member.lead',
    defaultMessage: 'Attended {attended} of {expected, plural, one {# meeting} other {# meetings}} ({rate}).',
  },
  attendedOf: { id: 'analytics.attendedOf', defaultMessage: '{attended} of {expected}' },
  periodDates: { id: 'analytics.period.dates', defaultMessage: '{from} – {to}' },
  periodNamed: { id: 'analytics.period.named', defaultMessage: 'Period: {period}' },
  dot: { id: 'analytics.dot', defaultMessage: '{first} · {second}' },
  showCommittees: {
    id: 'analytics.showCommittees',
    defaultMessage: '{count, plural, =0 {Show no {forums}} one {Show # {forum}} other {Show # {forums}}}',
  },
  overviewLine: {
    id: 'analytics.overview.line',
    defaultMessage: '{count, plural, =0 {No {forums}} one {# {forum}} other {# {forums}}} · {from} – {to}',
  },
  meetingsHeld: {
    id: 'analytics.meetingsHeld',
    defaultMessage: '{count, plural, =0 {No meeting held} one {# meeting held} other {# meetings held}}',
  },
  aside: { id: 'analytics.aside', defaultMessage: '({text})' },
  lead: { id: 'analytics.attention.lead', defaultMessage: '{name}:' },
  overdueLong: {
    id: 'analytics.overdue.long',
    defaultMessage: '{count, number}, of which {over, number} for over {days, plural, one {# day} other {# days}}',
  },
  overdueEvery: {
    id: 'analytics.overdue.every',
    defaultMessage:
      '{count, plural, one {#, for over} other {#, all for over}} {days, plural, one {# day} other {# days}}',
  },
  overdueShort: {
    id: 'analytics.overdue.short',
    defaultMessage: '{count, number} · {over, number} over {days, plural, one {# day} other {# days}}',
  },
  attentionActions: {
    id: 'analytics.attention.actions',
    defaultMessage:
      '{count, plural, one {# action is} other {# actions are}} overdue for more than {days, plural, one {# day} other {# days}}.',
  },
  attentionAttendance: { id: 'analytics.attention.attendance', defaultMessage: 'attendance is {rate}.' },
  attentionPapers: {
    id: 'analytics.attention.papers',
    defaultMessage: 'papers were late for {late, number} of {total, plural, one {# meeting} other {# meetings}}.',
  },
  attentionBoth: {
    id: 'analytics.attention.both',
    defaultMessage:
      'attendance is {rate}, and papers were late for {late, number} of {total, plural, one {# meeting} other {# meetings}}.',
  },
  limitsNote: {
    id: 'analytics.limits.note',
    defaultMessage:
      'Marked when attendance is below {attendance}, papers on time are below {papers}, or an action is overdue for more than {days, plural, one {# day} other {# days}}.',
  },
  cardOverdue: { id: 'analytics.card.overdue', defaultMessage: '{count, number} overdue' },
  heldAndRate: {
    id: 'analytics.heldAndRate',
    defaultMessage: '{meetings, plural, one {# meeting held} other {# meetings held}} · attendance {rate}',
  },
  ownersLine: {
    id: 'analytics.actions.ownersLine',
    defaultMessage: '{count, plural, one {# owner with overdue actions} other {# owners with overdue actions}}',
  },
  cardAges: { id: 'analytics.card.ages', defaultMessage: '{a} for 1–30 days · {b} for 31–90 days · {c} over 90 days' },
  cardRevised: {
    id: 'analytics.card.revised',
    defaultMessage:
      '{count, plural, =0 {no date changed} one {# with its date changed} other {# with their date changed}}',
  },
  cardDecisions: {
    id: 'analytics.card.decisions',
    defaultMessage: '{count, plural, one {# decision} other {# decisions}}',
  },
  cardMedian: {
    id: 'analytics.card.median',
    defaultMessage:
      'usually {median, plural, =0 {less than a day} one {# day} other {# days}} · most (9 in 10) within {p90, plural, =0 {a day} one {# day} other {# days}}',
  },
  cardDeferredShare: { id: 'analytics.card.deferredShare', defaultMessage: '{count, number} deferred · {share}' },
  meetingsLine: {
    id: 'analytics.papers.line',
    defaultMessage: '{count, plural, one {# meeting} other {# meetings}} · latest first',
  },
  cardAttendedOf: { id: 'analytics.card.attendedOf', defaultMessage: 'attendance {attended}' },
  membersLine: {
    id: 'analytics.attendance.line',
    defaultMessage: '{count, plural, one {# member} other {# members}} · {order}',
  },
  cardAttended: { id: 'analytics.card.attended', defaultMessage: 'attended {attended} of {expected}' },
  cardRemote: { id: 'analytics.card.remote', defaultMessage: '{count, number} remote' },
  cardApologies: { id: 'analytics.card.apologies', defaultMessage: 'apologies {apologies}' },
  cardAbsent: { id: 'analytics.card.absent', defaultMessage: '{count, number} absent' },
  backTo: { id: 'analytics.backTo', defaultMessage: 'Back to {name}' },
  memberLine: {
    id: 'analytics.member.line',
    defaultMessage: '{count, plural, one {# meeting} other {# meetings}} · {from} – {to} · latest first',
  },
})

type TermMessage =
  | 'overviewTitle'
  | 'overviewLead'
  | 'overviewNote'
  | 'noScope'
  | 'notFound'
  | 'toOverview'
  | 'committee'
  | 'linkDetail'
  | 'linkMeetings'
  | 'exportHint'
  | 'overviewFilters'
  | 'backToOverview'
  | 'linkActions'

/** Texts that name the committee: they take the organisation's terms (ADR-0032). */
export const amt = defineMessages<Record<TermMessage, TermValues>>({
  overviewTitle: { id: 'analytics.overview.title', defaultMessage: '{Forum} reports' },
  overviewLead: {
    id: 'analytics.overview.lead',
    defaultMessage: 'How your {forums} are doing: attendance, papers, decisions and actions.',
  },
  overviewNote: {
    id: 'analytics.overview.note',
    defaultMessage:
      'Counts only the meetings, decisions and actions you can see. Deferred items and actions closed on time are on each {forum}’s own page.',
  },
  noScope: {
    id: 'analytics.noScope',
    defaultMessage: '{Forum} reports are for {forum} members, officers and oversight.',
  },
  notFound: {
    id: 'analytics.notFound',
    defaultMessage:
      '{forumGender, select, other {This {forum} is not in your analytics. Choose one from the overview.}}',
  },
  toOverview: { id: 'analytics.toOverview', defaultMessage: 'All {forum} reports' },
  committee: { id: 'analytics.committee', defaultMessage: '{Forum}' },
  linkDetail: { id: 'analytics.link.detail', defaultMessage: '{Forum} detail' },
  linkMeetings: { id: 'analytics.link.meetings', defaultMessage: 'Meetings of this {forum}' },
  overviewFilters: { id: 'analytics.overview.filters', defaultMessage: 'The period and the {forum}' },
  backToOverview: { id: 'analytics.backToOverview', defaultMessage: 'Back to {Forum} reports' },
  linkActions: { id: 'analytics.link.actions', defaultMessage: 'The {forum}’s actions' },
  exportHint: {
    id: 'analytics.attendance.exportHint',
    defaultMessage:
      'A spreadsheet of this table with the {forum}, the period and who produced it. Each export is recorded.',
  },
})
