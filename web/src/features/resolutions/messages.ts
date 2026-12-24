import { defineMessages } from 'react-intl'

/**
 * Texts of resolutions (Phase 4 E06 T10, flow AC): one resolution's page, certified extracts and the starting number
 * (set from the committee's Decisions tab). The `resolutions` prefix is its own catalogue part, loaded on the
 * committee pages and the resolution pages.
 */
export const rsm = defineMessages({
  inForce: { id: 'resolutions.inForce', defaultMessage: 'In force' },
  void: { id: 'resolutions.void', defaultMessage: 'Void' },
  failed: { id: 'resolutions.failed', defaultMessage: 'That did not work. Try again.' },
  startNumber: { id: 'resolutions.start', defaultMessage: 'Set the starting resolution number' },
  startTitle: { id: 'resolutions.start.title', defaultMessage: 'Set the starting resolution number' },
  startLead: {
    id: 'resolutions.start.lead',
    defaultMessage:
      'For going live: the first number memo gives in a year, when earlier numbers were given on paper. Once only, before the first number; you confirm with your authenticator.',
  },
  startPeriod: { id: 'resolutions.start.period', defaultMessage: 'Numbering period' },
  startPeriodHint: {
    id: 'resolutions.start.periodHint',
    defaultMessage: 'The year (2026), the financial year (FY2026-27) or ALL, as the committee type numbers them.',
  },
  startNext: { id: 'resolutions.start.next', defaultMessage: 'The next number to give' },
  startSubmit: { id: 'resolutions.start.submit', defaultMessage: 'Confirm with your authenticator' },
  startDone: { id: 'resolutions.start.done', defaultMessage: 'The starting number is set.' },
  ALREADY_STARTED: {
    id: 'resolutions.refusal.alreadyStarted',
    defaultMessage: 'Numbers have already been given in this period, so its starting number cannot be set.',
  },
  FORMAT: {
    id: 'resolutions.refusal.format',
    defaultMessage: 'This is not a period of the committee type’s numbering. Check how its numbers start again.',
  },
  RANGE: { id: 'resolutions.refusal.range', defaultMessage: 'Must be a whole number of 1 or more.' },
  stepUpCancelled: {
    id: 'resolutions.refusal.stepUp',
    defaultMessage: 'Nothing was done: the authenticator code was not confirmed.',
  },
  cancel: { id: 'resolutions.cancel', defaultMessage: 'Cancel' },
  // One resolution
  conditions: { id: 'resolutions.page.conditions', defaultMessage: 'Conditions' },
  actions: { id: 'resolutions.page.actions', defaultMessage: 'Resolution actions' },
  whereItStands: { id: 'resolutions.page.whereItStands', defaultMessage: 'Where the resolution stands' },
  minutesPendingLine: {
    id: 'resolutions.page.minutesPendingLine',
    defaultMessage: 'The minutes are not yet approved. An extract issued now says so.',
  },
  voidLine: {
    id: 'resolutions.page.voidLine',
    defaultMessage: 'It no longer has effect, and no extract can be issued.',
  },
  recused: {
    id: 'resolutions.page.recused',
    defaultMessage: 'You declared an interest in this item and took no part.',
  },
  recusedLine: {
    id: 'resolutions.page.recusedLine',
    defaultMessage:
      'You see the outcome, the text and the conditions. The meeting, the memo and the extracts are left out.',
  },
  backToMeeting: { id: 'resolutions.page.backToMeeting', defaultMessage: 'Back to the meeting' },
  theResolution: { id: 'resolutions.page.theResolution', defaultMessage: 'The resolution' },
  theResolutionLead: {
    id: 'resolutions.page.theResolutionLead',
    defaultMessage: 'What the committee resolved, as the minutes record it.',
  },
  about: { id: 'resolutions.page.about', defaultMessage: 'About this resolution' },
  aboutAside: { id: 'resolutions.page.aboutAside', defaultMessage: 'About the resolution' },
  number: { id: 'resolutions.page.number', defaultMessage: 'Number' },
  committee: { id: 'resolutions.page.committee', defaultMessage: 'Committee' },
  meeting: { id: 'resolutions.page.meeting', defaultMessage: 'Meeting' },
  item: { id: 'resolutions.page.item', defaultMessage: 'Item' },
  numbered: { id: 'resolutions.page.numbered', defaultMessage: 'Numbered' },
  minutes: { id: 'resolutions.page.minutes', defaultMessage: 'Minutes' },
  minutesNotApproved: { id: 'resolutions.page.minutesNotApproved', defaultMessage: 'Not yet approved' },
  theMemo: { id: 'resolutions.page.theMemo', defaultMessage: 'The memo' },
  openMemo: { id: 'resolutions.page.openMemo', defaultMessage: 'Open the memo' },
  movedOn: { id: 'resolutions.page.movedOn', defaultMessage: 'Moved on' },
  notNumbered: { id: 'resolutions.page.notNumbered', defaultMessage: 'Not numbered yet' },
  missing: {
    id: 'resolutions.page.missing',
    defaultMessage: 'This resolution is not there, or it is not yours to see.',
  },
  missingHint: {
    id: 'resolutions.page.missingHint',
    defaultMessage: 'The decisions and resolutions you may see are in the register.',
  },
  goToDecisions: { id: 'resolutions.page.goToDecisions', defaultMessage: 'Go to Decisions' },
  // Extracts
  extracts: { id: 'resolutions.extracts', defaultMessage: 'Certified extracts' },
  extractsLead: {
    id: 'resolutions.extracts.lead',
    defaultMessage:
      'A signed copy for use outside the committee: the number, the outcome, the text and the conditions.',
  },
  extractsNone: { id: 'resolutions.extracts.none', defaultMessage: 'No certified extract has been issued.' },
  issue: { id: 'resolutions.extracts.issue', defaultMessage: 'Issue a certified extract' },
  issueTitle: { id: 'resolutions.extracts.issueTitle', defaultMessage: 'Issue a certified extract' },
  issueSubmit: { id: 'resolutions.extracts.issueSubmit', defaultMessage: 'Confirm with your authenticator' },
  issueApproved: {
    id: 'resolutions.extracts.issueApproved',
    defaultMessage: 'It will say that the minutes of the meeting are approved.',
  },
  issueNotApproved: {
    id: 'resolutions.extracts.issueNotApproved',
    defaultMessage: 'It will say that the minutes have not yet been approved.',
  },
  whatGoesOn: { id: 'resolutions.extracts.whatGoesOn', defaultMessage: 'What goes on the extract' },
  secretary: { id: 'resolutions.extracts.secretary', defaultMessage: 'Secretary' },
  issueWhat: {
    id: 'resolutions.extracts.issueWhat',
    defaultMessage:
      'One page with the number, the outcome, the text and the conditions; never the vote, names or discussion.',
  },
  issued: {
    id: 'resolutions.extracts.issued',
    defaultMessage: 'The extract is being made. It opens from here when ready.',
  },
  pending: { id: 'resolutions.extracts.pending', defaultMessage: 'Being made. It opens from here when ready.' },
  open: { id: 'resolutions.extracts.open', defaultMessage: 'Open' },
  failedExtract: { id: 'resolutions.extracts.failed', defaultMessage: 'It could not be made. Issue a new one.' },
  changedExtract: {
    id: 'resolutions.extracts.changed',
    defaultMessage: 'The resolution was corrected while the extract was made. Issue a new one.',
  },
  NOT_SECRETARY: {
    id: 'resolutions.refusal.notSecretary',
    defaultMessage: 'Only a secretary of the committee in office issues certified extracts.',
  },
  RECUSED: {
    id: 'resolutions.refusal.recused',
    defaultMessage: 'You declared an interest in this item, so another secretary issues its extract.',
  },
  VOID: { id: 'resolutions.refusal.void', defaultMessage: 'This resolution is void: no extract can be issued.' },
  NOT_RELEASED: {
    id: 'resolutions.refusal.notReleased',
    defaultMessage: 'An extract can be issued once the memo has moved on with this decision.',
  },
})

/** Texts with values. */
export const rsmv = defineMessages<{
  backTo: { meeting: string }
  resolutionOf: { committee: string }
  meetingOn: { meeting: string; date: string }
  itemNumber: { number: string }
  itemTitle: { number: string; title: string }
  inForceSince: { date: string }
  voidSince: { date: string }
  minutesApprovedLine: { date: string }
  validUntil: { date: string }
  minutesApproved: { date: string }
  movedOnValue: { date: string }
  extractTitle: { time: string }
  extractOpen: { time: string }
  extractSub: { name: string; approved: string }
  extractSubPages: { name: string; approved: string; pages: number }
  fingerprint: { hash: string }
  certifyAs: { committee: string }
  numberTitle: { number: string }
}>({
  backTo: { id: 'resolutions.backTo', defaultMessage: 'Back to {meeting}' },
  resolutionOf: { id: 'resolutions.resolutionOf', defaultMessage: 'Resolution of the {committee}' },
  meetingOn: { id: 'resolutions.meetingOn', defaultMessage: '{meeting}, {date}' },
  itemNumber: { id: 'resolutions.itemNumber', defaultMessage: 'Item {number}' },
  itemTitle: { id: 'resolutions.itemTitle', defaultMessage: '{number}, {title}' },
  inForceSince: { id: 'resolutions.inForceSince', defaultMessage: 'In force since {date}' },
  voidSince: { id: 'resolutions.voidSince', defaultMessage: 'Void since {date}' },
  minutesApprovedLine: {
    id: 'resolutions.minutesApprovedLine',
    defaultMessage: 'The minutes were approved on {date}.',
  },
  validUntil: { id: 'resolutions.validUntil', defaultMessage: 'Valid until {date}' },
  minutesApproved: { id: 'resolutions.minutesApproved', defaultMessage: 'Approved on {date}' },
  movedOnValue: { id: 'resolutions.movedOnValue', defaultMessage: '{date}, with this decision' },
  extractTitle: { id: 'resolutions.extracts.title', defaultMessage: 'Certified extract, {time}' },
  extractOpen: { id: 'resolutions.extracts.openNamed', defaultMessage: 'Open the certified extract of {time}' },
  extractSub: {
    id: 'resolutions.extracts.sub',
    defaultMessage:
      'Issued by {name} · {approved, select, yes {says the minutes are approved} other {says the minutes are not yet approved}}',
  },
  extractSubPages: {
    id: 'resolutions.extracts.subPages',
    defaultMessage:
      'Issued by {name} · {approved, select, yes {says the minutes are approved} other {says the minutes are not yet approved}} · {pages, plural, one {# page} other {# pages}}',
  },
  fingerprint: { id: 'resolutions.extracts.fingerprint', defaultMessage: 'SHA-256 {hash}' },
  certifyAs: {
    id: 'resolutions.extracts.certifyAs',
    defaultMessage: 'You will certify this extract as a secretary of the {committee}.',
  },
  numberTitle: { id: 'resolutions.numberTitle', defaultMessage: 'Resolution {number}' },
})
