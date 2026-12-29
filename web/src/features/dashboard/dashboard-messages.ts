import { defineMessages, type MessageTag } from 'react-intl'

/**
 * The scopes' names (`useScopeOptions`): apart from `dm` and `dmv` because the home page's "Your unit" card names its
 * scopes too, and the build gives a page only the groups of texts it uses (NFR P5).
 */
export const scopeNames = defineMessages({
  scopeMe: { id: 'dashboard.scope.me', defaultMessage: 'Me' },
})

/** The scopes' names with values. */
export const scopeNamesv = defineMessages<{ unit: { number: number } }>({
  unit: { id: 'dashboard.scope.unit', defaultMessage: 'Unit {number}' },
})

/** Memo reports (flow K); it loads with `/dashboards` (the `dashboard` catalogue part). */
export const dm = defineMessages({
  title: { id: 'dashboard.title', defaultMessage: 'Memo reports' },
  lead: { id: 'dashboard.lead', defaultMessage: 'Are approvals moving, and where are they stuck?' },
  scope: { id: 'dashboard.scope', defaultMessage: 'Showing' },
  noScope: { id: 'dashboard.scope.none', defaultMessage: 'No units found.' },
  period: { id: 'dashboard.period', defaultMessage: 'Period' },
  forbidden: {
    id: 'dashboard.forbidden',
    defaultMessage: 'You may not see the figures of this unit. Choose Me or a unit you oversee.',
  },
  showMine: { id: 'dashboard.showMine', defaultMessage: 'Show my figures' },
  showTables: { id: 'dashboard.showTables', defaultMessage: 'Show as tables' },
  showCharts: { id: 'dashboard.showCharts', defaultMessage: 'Show as charts' },
  seeOverdue: { id: 'dashboard.overdue.see', defaultMessage: 'See the overdue memos' },
  basis: {
    id: 'dashboard.basis',
    defaultMessage:
      'A memo waiting for two people is counted for each of them. Decisions count only the memos you can see.',
  },

  personTitle: { id: 'dashboard.person.title', defaultMessage: 'Who has memos waiting?' },
  personNone: { id: 'dashboard.person.none', defaultMessage: 'Nobody has a memo waiting.' },
  colPerson: { id: 'dashboard.person.colPerson', defaultMessage: 'Person' },
  colPending: { id: 'dashboard.person.colPending', defaultMessage: 'Waiting' },
  colOverdue: { id: 'dashboard.person.colOverdue', defaultMessage: 'Overdue' },

  ageTitle: { id: 'dashboard.age.title', defaultMessage: 'How long have they been waiting?' },
  ageNone: { id: 'dashboard.age.none', defaultMessage: 'No memo is waiting.' },
  colAge: { id: 'dashboard.age.colAge', defaultMessage: 'Working days' },
  colMemos: { id: 'dashboard.age.colMemos', defaultMessage: 'Memos' },
  bucket0: { id: 'dashboard.age.bucket0', defaultMessage: '0–2 days' },
  bucket3: { id: 'dashboard.age.bucket3', defaultMessage: '3–5 days' },
  bucket6: { id: 'dashboard.age.bucket6', defaultMessage: '6–10 days' },
  bucket10: { id: 'dashboard.age.bucket10', defaultMessage: 'Over 10 days' },

  cycleTitle: { id: 'dashboard.cycle.title', defaultMessage: 'How long do decisions take?' },
  cycleNone: { id: 'dashboard.cycle.none', defaultMessage: 'No memo was decided in this period.' },
  colType: { id: 'dashboard.cycle.colType', defaultMessage: 'Memo type' },
  colDecided: { id: 'dashboard.cycle.colDecided', defaultMessage: 'Decided' },
  colUsually: { id: 'dashboard.cycle.colUsually', defaultMessage: 'Usually' },
  colMost: { id: 'dashboard.cycle.colMost', defaultMessage: 'Most within (9 in 10)' },

  flowTitle: { id: 'dashboard.flow.title', defaultMessage: 'Are we keeping up?' },
  cameIn: { id: 'dashboard.flow.cameIn', defaultMessage: 'Came in' },
  decided: { id: 'dashboard.flow.decided', defaultMessage: 'Decided' },
  seeWeeks: { id: 'dashboard.flow.seeWeeks', defaultMessage: 'See it week by week' },
  hideWeeks: { id: 'dashboard.flow.hideWeeks', defaultMessage: 'Hide the weeks' },
  colWeek: { id: 'dashboard.flow.colWeek', defaultMessage: 'Week of' },
})

/** Messages with values. */
export const dmv = defineMessages<{
  weeks: { count: number }
  showing: { scope: string; from: string; to: string }
  overdueLine: { count: number }
  overdueTop: { person: string; count: number }
  overdueAll: { person: string; count: number }
  longLine: { count: number; b: MessageTag }
  bucket: { bucket: string }
  ageAllRecent: { total: number }
  ageMostRecent: { older: number }
  ageMostOlder: { older: number; total: number }
  personSummary: { people: number; total: number; top: string }
  personAlone: { total: number; top: string }
  personWords: { pending: number; overdue: number }
  cycleSummary: { type: string; time: string }
  cycleOne: { type: string; time: string }
  cycleWords: { time: string; most: number }
  dayCount: { days: number }
  flowYes: { created: number; completed: number; weeks: number }
  flowNearly: { created: number; completed: number; weeks: number }
  flowNo: { created: number; completed: number; weeks: number }
  flowNone: { weeks: number }
  weekOf: { week: string }
  seriesValue: { series: string; value: string }
}>({
  weeks: { id: 'dashboard.period.weeks', defaultMessage: '{count, plural, one {Last week} other {Last # weeks}}' },
  showing: { id: 'dashboard.showing', defaultMessage: 'Showing: {scope}, {from} – {to}' },
  overdueLine: {
    id: 'dashboard.overdue.line',
    defaultMessage: '{count, plural, one {# memo is overdue.} other {# memos are overdue.}}',
  },
  overdueTop: { id: 'dashboard.overdue.top', defaultMessage: '{person} has {count, number} of them.' },
  overdueAll: {
    id: 'dashboard.overdue.all',
    defaultMessage: '{count, plural, one {{person} has it.} other {{person} has all of them.}}',
  },
  longLine: {
    id: 'dashboard.long.line',
    defaultMessage:
      '{count, plural, one {<b># memo</b> has waited more than 10 working days.} other {<b># memos</b> have waited more than 10 working days.}}',
  },
  bucket: { id: 'dashboard.age.bucket', defaultMessage: '{bucket} days' },
  ageAllRecent: {
    id: 'dashboard.age.allRecent',
    defaultMessage: '{total, plural, one {For 5 working days or less.} other {All for 5 working days or less.}}',
  },
  ageMostRecent: {
    id: 'dashboard.age.mostRecent',
    defaultMessage: 'Most for 5 working days or less. {older, number} for longer.',
  },
  ageMostOlder: {
    id: 'dashboard.age.mostOlder',
    defaultMessage: '{older, number} of {total, number} for more than 5 working days.',
  },
  personSummary: {
    id: 'dashboard.person.summary',
    defaultMessage: '{people, number} people have {total, number} between them. {top} has the most.',
  },
  personAlone: {
    id: 'dashboard.person.alone',
    defaultMessage: '{total, plural, one {{top} has # memo waiting.} other {{top} has # memos waiting.}}',
  },
  personWords: {
    id: 'dashboard.person.words',
    defaultMessage: '{overdue, plural, =0 {{pending, number}} other {{pending, number}, # overdue}}',
  },
  cycleSummary: { id: 'dashboard.cycle.summary', defaultMessage: '{type} takes the longest, usually {time}.' },
  cycleOne: { id: 'dashboard.cycle.one', defaultMessage: '{type} usually takes {time}.' },
  cycleWords: { id: 'dashboard.cycle.words', defaultMessage: '{time}, most within {most, number}' },
  dayCount: {
    id: 'dashboard.cycle.dayCount',
    defaultMessage: '{days, plural, =0 {less than a day} one {# day} other {# days}}',
  },
  flowYes: {
    id: 'dashboard.flow.yes',
    defaultMessage:
      'Yes. {created, plural, one {# memo came in} other {# memos came in}} and {completed, plural, one {# was decided} other {# were decided}} in {weeks, number} weeks.',
  },
  flowNearly: {
    id: 'dashboard.flow.nearly',
    defaultMessage:
      'Nearly. {created, plural, one {# memo came in} other {# memos came in}} and {completed, plural, one {# was decided} other {# were decided}} in {weeks, number} weeks.',
  },
  flowNo: {
    id: 'dashboard.flow.no',
    defaultMessage:
      'Not yet. {created, plural, one {# memo came in} other {# memos came in}} and {completed, plural, one {# was decided} other {# were decided}} in {weeks, number} weeks.',
  },
  flowNone: { id: 'dashboard.flow.none', defaultMessage: 'No memo came in or was decided in {weeks, number} weeks.' },
  weekOf: { id: 'dashboard.flow.weekOf', defaultMessage: 'Week of {week}' },
  seriesValue: { id: 'dashboard.flow.value', defaultMessage: '{series} {value}' },
})
