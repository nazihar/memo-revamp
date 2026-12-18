import { defineMessages, type NoMessageValues } from 'react-intl'

/** A message's values: the organisation's terms (`{forum}` and its kin), numbers and words. */
type Args = Record<string, string | number>

type WithValues =
  | 'chip'
  | 'moreFiltersCount'
  | 'summary'
  | 'summaryCapped'
  | 'shownOf'
  | 'shownOfCapped'
  | 'lead'
  | 'noScope'
  | 'noScopeHint'
  | 'committee'
  | 'allCommittees'
  | 'searchCommittees'
  | 'noCommittees'
  | 'searchTypes'
  | 'noTypes'
  | 'dissolved'
  | 'emptyAll'
  | 'meetingItem'
  | 'meetingOnly'
  | 'untitled'
  | 'conditions'
  | 'validUntil'
  | 'validityPassed'
  | 'minutesApprovedOn'
  | 'outOfScope'
  | 'sortNeedsOne'
  | 'checkComplete'
  | 'checkMissing'
  | 'checkDuplicates'
  | 'checkOutOfRange'
  | 'checkNone'
  | 'checkMore'
  | 'checkForbidden'
  | 'exportCount'
  | 'exportCountCapped'
  | 'exportAllCommittees'
  | 'exportSomeCommittees'
  | 'exportDates'
  | 'exportFromOnly'
  | 'exportToOnly'
  | 'exportWords'
  | 'exportAbout'
  | 'exportTooManyPdf'
  | 'exportTooManyXlsx'
  | 'exportTooManyMore'
  | 'exportRateLimitedAt'
  | 'exportForbidden'
  | 'exportOutOfScope'
  | 'committeeEmpty'
  | 'committeeShow'

type Plain =
  | 'toBeforeFrom'
  | 'toolbar'
  | 'placeholder'
  | 'dates'
  | 'colDecision'
  | 'colResolution'
  | 'colMeeting'
  | 'outcomeHidden'
  | 'orderNewest'
  | 'orderOldest'
  | 'orderRelevance'
  | 'orderNumber'
  | 'title'
  | 'committeeSearch'
  | 'committeeWords'
  | 'committeeYear'
  | 'committeeNoYears'
  | 'committeeLead'
  | 'queryLabel'
  | 'committeeType'
  | 'any'
  | 'from'
  | 'to'
  | 'outcome'
  | 'resolutionsOnly'
  | 'moreFilters'
  | 'exceptions'
  | 'memoType'
  | 'state'
  | 'searchMemoTypes'
  | 'noMemoTypes'
  | 'searching'
  | 'sortNewest'
  | 'sortOldest'
  | 'sortRelevance'
  | 'sortNumber'
  | 'restrictedNote'
  | 'facetHint'
  | 'results'
  | 'empty'
  | 'emptyHint'
  | 'noNumber'
  | 'untitledNoItem'
  | 'restricted'
  | 'reasonRecused'
  | 'reasonRestricted'
  | 'withDissent'
  | 'toBeRatified'
  | 'ratified'
  | 'corrected'
  | 'memoLinkNoNumber'
  | 'stateRECORDED'
  | 'stateNUMBERED'
  | 'stateRELEASED'
  | 'stateFINAL'
  | 'stateVOID'
  | 'inForce'
  | 'outcomeAPPROVED'
  | 'outcomeAPPROVED_WITH_CONDITIONS'
  | 'outcomeREJECTED'
  | 'outcomeDEFERRED'
  | 'outcomeREFERRED'
  | 'outcomeRETURNED'
  | 'outcomeWITHDRAWN'
  | 'outcomeNOTED'
  | 'flagWITH_CONDITIONS'
  | 'flagWITH_DISSENT'
  | 'flagTO_BE_RATIFIED'
  | 'flagCORRECTED'
  | 'flagVALIDITY_PASSED'
  | 'textTooLong'
  | 'tooManyTerms'
  | 'range'
  | 'tooManyValues'
  | 'cursorInvalid'
  | 'invalid'
  | 'rateLimited'
  | 'timeout'
  | 'searchAgain'
  | 'checkNumbers'
  | 'checking'
  | 'checkFailed'
  | 'export'
  | 'exportTitle'
  | 'exportAllDates'
  | 'format'
  | 'formatXlsx'
  | 'formatXlsxHint'
  | 'formatPdf'
  | 'formatPdfHint'
  | 'exportRestricted'
  | 'exportRateLimited'
  | 'exportFailed'
  | 'cancel'
  | 'download'
  | 'preparing'
  | 'downloaded'

type Values = Record<WithValues, Args> & Record<Plain, NoMessageValues>

/**
 * The decision register (Phase 4 E08 T6, flows AS and AT). These load with `/decisions` (the `decisionRegister`
 * catalogue part), never with the core part. Texts that name the committee take the organisation's terms (ADR-0032):
 * `{forum}`, `{Forum}`, `{forums}`, `{forumGender}`.
 */
export const drm = defineMessages<Values>({
  title: { id: 'decisionRegister.title', defaultMessage: 'Decisions' },

  // The list (2026-12-17: the Inbox’s toolbar and a table)
  toolbar: { id: 'decisionRegister.toolbar', defaultMessage: 'Search and filter decisions' },
  placeholder: { id: 'decisionRegister.placeholder', defaultMessage: 'Words, a resolution or memo number' },
  dates: { id: 'decisionRegister.dates', defaultMessage: 'Date' },
  toBeforeFrom: {
    id: 'decisionRegister.toBeforeFrom',
    defaultMessage: 'The end date must be on or after the start date.',
  },
  colDecision: { id: 'decisionRegister.col.decision', defaultMessage: 'Decision' },
  colResolution: { id: 'decisionRegister.col.resolution', defaultMessage: 'Resolution' },
  colMeeting: { id: 'decisionRegister.col.meeting', defaultMessage: 'Meeting' },
  outcomeHidden: { id: 'decisionRegister.outcomeHidden', defaultMessage: 'Not shown' },
  orderNewest: { id: 'decisionRegister.order.newest', defaultMessage: 'newest first' },
  orderOldest: { id: 'decisionRegister.order.oldest', defaultMessage: 'oldest first' },
  orderRelevance: { id: 'decisionRegister.order.relevance', defaultMessage: 'best match first' },
  orderNumber: { id: 'decisionRegister.order.number', defaultMessage: 'in number order' },
  summary: {
    id: 'decisionRegister.summary',
    defaultMessage: '{count, plural, =0 {No decisions} one {# decision} other {# decisions}} · {order}',
  },
  summaryCapped: { id: 'decisionRegister.summaryCapped', defaultMessage: 'More than {count} decisions · {order}' },
  shownOf: { id: 'decisionRegister.shownOf', defaultMessage: '{shown, number} of {total, number} shown' },
  shownOfCapped: {
    id: 'decisionRegister.shownOfCapped',
    defaultMessage: '{shown, number} of more than {total, number} shown',
  },
  lead: {
    id: 'decisionRegister.lead',
    defaultMessage: 'Search decisions and resolutions of the {forums} you can see.',
  },
  noScope: {
    id: 'decisionRegister.noScope',
    defaultMessage: '{forumGender, select, other {You are not a member or officer of any {forum}.}}',
  },
  noScopeHint: {
    id: 'decisionRegister.noScopeHint',
    defaultMessage: 'The register is for {forum} members, officers and oversight.',
  },

  // The search form
  queryLabel: { id: 'decisionRegister.query', defaultMessage: 'Words, a resolution number or a memo number' },
  committee: { id: 'decisionRegister.committee', defaultMessage: '{Forum}' },
  allCommittees: { id: 'decisionRegister.allCommittees', defaultMessage: 'All my {forums}' },
  dissolved: { id: 'decisionRegister.dissolved', defaultMessage: '{name} (dissolved)' },
  committeeType: { id: 'decisionRegister.committeeType', defaultMessage: 'Type' },
  any: { id: 'decisionRegister.any', defaultMessage: 'Any' },
  from: { id: 'decisionRegister.from', defaultMessage: 'From' },
  to: { id: 'decisionRegister.to', defaultMessage: 'To' },
  outcome: { id: 'decisionRegister.outcome', defaultMessage: 'Outcome' },
  resolutionsOnly: { id: 'decisionRegister.resolutionsOnly', defaultMessage: 'Resolutions only' },
  moreFilters: { id: 'decisionRegister.moreFilters', defaultMessage: 'More filters' },
  chip: { id: 'decisionRegister.chip', defaultMessage: '{name}: {value}' },
  moreFiltersCount: { id: 'decisionRegister.moreFiltersCount', defaultMessage: 'More filters ({count, number})' },
  exceptions: { id: 'decisionRegister.exceptions', defaultMessage: 'Only those' },
  memoType: { id: 'decisionRegister.memoType', defaultMessage: 'Memo type' },
  state: { id: 'decisionRegister.state', defaultMessage: 'State' },
  searchCommittees: { id: 'decisionRegister.searchCommittees', defaultMessage: 'Search {forums}' },
  noCommittees: { id: 'decisionRegister.noCommittees', defaultMessage: 'No {forums} found.' },
  searchTypes: { id: 'decisionRegister.searchTypes', defaultMessage: 'Search {forum} types' },
  noTypes: { id: 'decisionRegister.noTypes', defaultMessage: 'No {forum} types found.' },
  searchMemoTypes: { id: 'decisionRegister.searchMemoTypes', defaultMessage: 'Search memo types' },
  noMemoTypes: { id: 'decisionRegister.noMemoTypes', defaultMessage: 'No memo types found.' },

  // Chips, count and order
  searching: { id: 'decisionRegister.searching', defaultMessage: 'Searching…' },
  sortNewest: { id: 'decisionRegister.sort.newest', defaultMessage: 'Newest first' },
  sortOldest: { id: 'decisionRegister.sort.oldest', defaultMessage: 'Oldest first' },
  sortRelevance: { id: 'decisionRegister.sort.relevance', defaultMessage: 'Best match' },
  sortNumber: { id: 'decisionRegister.sort.number', defaultMessage: 'Number order' },
  restrictedNote: {
    id: 'decisionRegister.restrictedNote',
    defaultMessage:
      'Restricted items are not matched by words, an outcome, a memo type or an exception. A resolution number still finds them.',
  },

  // Facets
  facetHint: {
    id: 'decisionRegister.facetHint',
    defaultMessage: 'Counts include only decisions you can see in full.',
  },

  // Results
  results: { id: 'decisionRegister.results', defaultMessage: 'Decisions' },
  empty: { id: 'decisionRegister.empty', defaultMessage: 'No decisions match.' },
  emptyHint: { id: 'decisionRegister.emptyHint', defaultMessage: 'Try a wider date range or fewer filters.' },
  emptyAll: { id: 'decisionRegister.emptyAll', defaultMessage: 'No decision has been recorded in your {forums} yet.' },
  meetingItem: { id: 'decisionRegister.meetingItem', defaultMessage: '{meeting}, item {item}' },
  meetingOnly: { id: 'decisionRegister.meetingOnly', defaultMessage: 'Meeting of {date}' },
  noNumber: { id: 'decisionRegister.noNumber', defaultMessage: 'No number' },
  untitled: { id: 'decisionRegister.untitled', defaultMessage: 'Item {item}' },
  untitledNoItem: { id: 'decisionRegister.untitledNoItem', defaultMessage: 'Decision without a title' },
  restricted: { id: 'decisionRegister.restricted', defaultMessage: 'Restricted item' },
  reasonRecused: { id: 'decisionRegister.reason.recused', defaultMessage: 'You declared an interest' },
  reasonRestricted: {
    id: 'decisionRegister.reason.restricted',
    defaultMessage: 'Restricted to named members',
  },
  conditions: {
    id: 'decisionRegister.conditions',
    defaultMessage: '{count, plural, one {# condition} other {# conditions}}',
  },
  withDissent: { id: 'decisionRegister.withDissent', defaultMessage: 'with dissent' },
  toBeRatified: { id: 'decisionRegister.toBeRatified', defaultMessage: 'to be ratified' },
  ratified: { id: 'decisionRegister.ratified', defaultMessage: 'ratified' },
  corrected: { id: 'decisionRegister.corrected', defaultMessage: 'corrected' },
  validUntil: { id: 'decisionRegister.validUntil', defaultMessage: 'valid until {date}' },
  validityPassed: { id: 'decisionRegister.validityPassed', defaultMessage: 'validity passed on {date}' },
  minutesApprovedOn: { id: 'decisionRegister.minutesApprovedOn', defaultMessage: 'Minutes approved {date}' },
  memoLinkNoNumber: { id: 'decisionRegister.memoLinkNoNumber', defaultMessage: 'The memo' },

  // States in words (flow AS)
  stateRECORDED: { id: 'decisionRegister.state.recorded', defaultMessage: 'Recorded at the meeting' },
  stateNUMBERED: { id: 'decisionRegister.state.numbered', defaultMessage: 'Numbered' },
  stateRELEASED: { id: 'decisionRegister.state.released', defaultMessage: 'Sent to the memo' },
  stateFINAL: { id: 'decisionRegister.state.final', defaultMessage: 'Minutes approved' },
  stateVOID: { id: 'decisionRegister.state.void', defaultMessage: 'Void' },
  inForce: { id: 'decisionRegister.inForce', defaultMessage: 'In force' },

  // Outcomes (the meanings; a committee's own label is shown on its rows)
  outcomeAPPROVED: { id: 'decisionRegister.outcome.approved', defaultMessage: 'Approved' },
  outcomeAPPROVED_WITH_CONDITIONS: {
    id: 'decisionRegister.outcome.approvedWithConditions',
    defaultMessage: 'Approved with conditions',
  },
  outcomeREJECTED: { id: 'decisionRegister.outcome.rejected', defaultMessage: 'Rejected' },
  outcomeDEFERRED: { id: 'decisionRegister.outcome.deferred', defaultMessage: 'Deferred' },
  outcomeREFERRED: { id: 'decisionRegister.outcome.referred', defaultMessage: 'Referred' },
  outcomeRETURNED: { id: 'decisionRegister.outcome.returned', defaultMessage: 'Returned for more information' },
  outcomeWITHDRAWN: { id: 'decisionRegister.outcome.withdrawn', defaultMessage: 'Withdrawn' },
  outcomeNOTED: { id: 'decisionRegister.outcome.noted', defaultMessage: 'Noted' },

  // Exception filters
  flagWITH_CONDITIONS: { id: 'decisionRegister.flag.withConditions', defaultMessage: 'With conditions' },
  flagWITH_DISSENT: { id: 'decisionRegister.flag.withDissent', defaultMessage: 'With dissent' },
  flagTO_BE_RATIFIED: { id: 'decisionRegister.flag.toBeRatified', defaultMessage: 'To be ratified' },
  flagCORRECTED: { id: 'decisionRegister.flag.corrected', defaultMessage: 'Corrected' },
  flagVALIDITY_PASSED: { id: 'decisionRegister.flag.validityPassed', defaultMessage: 'Validity passed' },

  // Refusals, in words
  textTooLong: { id: 'decisionRegister.problem.textTooLong', defaultMessage: 'Use at most 200 characters.' },
  tooManyTerms: { id: 'decisionRegister.problem.tooManyTerms', defaultMessage: 'Use at most 12 words.' },
  outOfScope: {
    id: 'decisionRegister.problem.outOfScope',
    defaultMessage:
      '{forumGender, select, other {This {forum} is not in your register. Choose one from the list, or reset the filters.}}',
  },
  range: {
    id: 'decisionRegister.problem.range',
    defaultMessage: 'The end date must be on or after the start date, and at most 25 years after it.',
  },
  sortNeedsOne: {
    id: 'decisionRegister.problem.sortNeedsOne',
    defaultMessage: 'Number order needs one {forum}. Choose a {forum} first.',
  },
  tooManyValues: { id: 'decisionRegister.problem.tooManyValues', defaultMessage: 'A filter has too many values.' },
  cursorInvalid: {
    id: 'decisionRegister.problem.cursor',
    defaultMessage: 'The list has changed since it was shown. Search again to see it from the start.',
  },
  invalid: { id: 'decisionRegister.problem.invalid', defaultMessage: 'This search cannot be made. Check the filters.' },
  rateLimited: {
    id: 'decisionRegister.problem.rateLimited',
    defaultMessage: 'You have searched many times in the last minute. Wait a moment, then try again.',
  },
  timeout: {
    id: 'decisionRegister.problem.timeout',
    defaultMessage: 'The search took too long. Add words or narrow the dates, then try again.',
  },
  searchAgain: { id: 'decisionRegister.searchAgain', defaultMessage: 'Search again' },

  // Check the numbers (E06's per-committee register)
  checkNumbers: { id: 'decisionRegister.check', defaultMessage: 'Check the numbers' },
  checking: { id: 'decisionRegister.check.checking', defaultMessage: 'Checking the numbers…' },
  checkComplete: {
    id: 'decisionRegister.check.complete',
    defaultMessage: '{period}: resolutions {first} to {last} are all accounted for ({inForce} in force, {void} void).',
  },
  checkMissing: {
    id: 'decisionRegister.check.missing',
    defaultMessage:
      '{period}: resolutions {first} to {last}, {count, plural, one {# number is missing} other {# numbers are missing}}: {numbers}.',
  },
  checkDuplicates: { id: 'decisionRegister.check.duplicates', defaultMessage: 'Numbers given twice: {numbers}.' },
  checkOutOfRange: {
    id: 'decisionRegister.check.outOfRange',
    defaultMessage: 'Numbers outside the range: {numbers}.',
  },
  checkNone: { id: 'decisionRegister.check.none', defaultMessage: '{period}: no resolution has a number yet.' },
  checkMore: { id: 'decisionRegister.check.more', defaultMessage: '{numbers} and {count} more' },
  checkForbidden: {
    id: 'decisionRegister.check.forbidden',
    defaultMessage: 'Only the {forum}’s secretaries, chair and oversight can check its numbers.',
  },
  checkFailed: { id: 'decisionRegister.check.failed', defaultMessage: 'The numbers could not be checked. Try again.' },

  // Export (flow AT)
  export: { id: 'decisionRegister.export', defaultMessage: 'Export' },
  exportTitle: { id: 'decisionRegister.export.title', defaultMessage: 'Export decisions' },
  exportCount: {
    id: 'decisionRegister.export.count',
    defaultMessage: '{count, plural, one {# decision matches your filters:} other {# decisions match your filters:}}',
  },
  exportCountCapped: {
    id: 'decisionRegister.export.countCapped',
    defaultMessage: 'More than {count} decisions match your filters:',
  },
  exportAllCommittees: { id: 'decisionRegister.export.allCommittees', defaultMessage: 'All your {forums}' },
  exportSomeCommittees: {
    id: 'decisionRegister.export.someCommittees',
    defaultMessage: '{count, plural, other {# {forums}}}',
  },
  exportAllDates: { id: 'decisionRegister.export.allDates', defaultMessage: 'All dates' },
  exportDates: { id: 'decisionRegister.export.dates', defaultMessage: '{from} – {to}' },
  exportFromOnly: { id: 'decisionRegister.export.fromOnly', defaultMessage: 'From {from}' },
  exportToOnly: { id: 'decisionRegister.export.toOnly', defaultMessage: 'Up to {to}' },
  exportWords: { id: 'decisionRegister.export.words', defaultMessage: 'Words: “{words}”' },
  format: { id: 'decisionRegister.export.format', defaultMessage: 'Format' },
  formatXlsx: { id: 'decisionRegister.export.xlsx', defaultMessage: 'Spreadsheet (.xlsx)' },
  formatXlsxHint: {
    id: 'decisionRegister.export.xlsxHint',
    defaultMessage: 'For sorting and checking, up to 20,000 rows.',
  },
  formatPdf: { id: 'decisionRegister.export.pdf', defaultMessage: 'PDF' },
  formatPdfHint: { id: 'decisionRegister.export.pdfHint', defaultMessage: 'For filing, up to 2,000 rows.' },
  exportAbout: {
    id: 'decisionRegister.export.about',
    defaultMessage:
      'The export includes a page “About this export” with these filters, your name and the time, and a number check for each {forum} and year.',
  },
  exportRestricted: {
    id: 'decisionRegister.export.restricted',
    defaultMessage: 'Restricted items show their number only. Each export is recorded.',
  },
  exportTooManyPdf: {
    id: 'decisionRegister.export.tooManyPdf',
    defaultMessage: 'This is {count} decisions; a PDF holds up to 2,000. Narrow the dates or choose a spreadsheet.',
  },
  exportTooManyXlsx: {
    id: 'decisionRegister.export.tooManyXlsx',
    defaultMessage: 'This is {count} decisions; a spreadsheet holds up to 20,000. Narrow the dates or the filters.',
  },
  exportTooManyMore: {
    id: 'decisionRegister.export.tooManyMore',
    defaultMessage:
      'This is more than {count} decisions; the {format, select, PDF {PDF holds up to 2,000} other {spreadsheet holds up to 20,000}}. Narrow the dates or the filters.',
  },
  exportRateLimitedAt: {
    id: 'decisionRegister.export.rateLimitedAt',
    defaultMessage: 'You have exported 5 times in the last hour. Please try again at {time}.',
  },
  exportRateLimited: {
    id: 'decisionRegister.export.rateLimited',
    defaultMessage: 'You have exported 5 times in the last hour. Please try again later.',
  },
  exportForbidden: {
    id: 'decisionRegister.export.forbidden',
    defaultMessage: 'Only the {forums}’ secretaries, chairs and oversight can export the register.',
  },
  exportOutOfScope: {
    id: 'decisionRegister.export.outOfScope',
    defaultMessage:
      'You can export the decisions of the {forums} where you are a secretary or the chair. Choose one of those.',
  },
  exportFailed: { id: 'decisionRegister.export.failed', defaultMessage: 'The export could not be made. Try again.' },
  cancel: { id: 'decisionRegister.export.cancel', defaultMessage: 'Cancel' },
  download: { id: 'decisionRegister.export.download', defaultMessage: 'Download' },
  preparing: { id: 'decisionRegister.export.preparing', defaultMessage: 'Preparing the file…' },
  downloaded: { id: 'decisionRegister.export.downloaded', defaultMessage: 'The register has been downloaded.' },

  // A committee's Decisions tab (2026-12-15): the register filtered to the committee, on its page
  committeeSearch: { id: 'decisionRegister.committee.search', defaultMessage: 'Search and filter the decisions' },
  committeeWords: { id: 'decisionRegister.committee.words', defaultMessage: 'Search decisions' },
  committeeYear: { id: 'decisionRegister.committee.year', defaultMessage: 'Year' },
  committeeNoYears: { id: 'decisionRegister.committee.noYears', defaultMessage: 'No decision has a year yet.' },
  committeeLead: {
    id: 'decisionRegister.committee.lead',
    defaultMessage: 'The latest first. Resolutions are numbered in order; a void number is never given again.',
  },
  committeeEmpty: {
    id: 'decisionRegister.committee.empty',
    defaultMessage: '{forumGender, select, other {No decision of this {forum} has been recorded yet.}}',
  },
  committeeShow: {
    id: 'decisionRegister.committee.show',
    defaultMessage: '{count, plural, one {Show # decision} other {Show # decisions}}',
  },
})
