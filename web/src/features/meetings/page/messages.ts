import { defineMessages } from 'react-intl'

/**
 * Texts of the meeting page members read (Phase 4 E03 T8, flow P): the agenda as the reader may see it, papers in the
 * PDF viewer, "What changed since you last looked", consent requests and earlier revisions. The `meetingPage` prefix is
 * its own catalogue part, loaded on `/meetings` pages only.
 */
export const pm = defineMessages({
  agenda: { id: 'meetingPage.agenda', defaultMessage: 'Agenda' },
  notPublished: {
    id: 'meetingPage.notPublished',
    defaultMessage: 'The agenda has not been published yet. It appears here when the secretary publishes it.',
  },
  nothingShown: { id: 'meetingPage.nothingShown', defaultMessage: 'No item of this agenda is shown to you.' },
  print: { id: 'meetingPage.print', defaultMessage: 'Print the agenda' },
  // Revisions
  readLatest: { id: 'meetingPage.readLatest', defaultMessage: 'Read the latest revision' },
  showChanges: { id: 'meetingPage.showChanges', defaultMessage: 'Show changes' },
  changesTitle: { id: 'meetingPage.changes.title', defaultMessage: 'Changes since you last looked' },
  close: { id: 'meetingPage.close', defaultMessage: 'Close' },
  restrictedItem: { id: 'meetingPage.restrictedItem', defaultMessage: 'Restricted item' },
  // Items
  DECISION: { id: 'meetingPage.purpose.decision', defaultMessage: 'For decision' },
  DISCUSSION: { id: 'meetingPage.purpose.discussion', defaultMessage: 'For discussion' },
  INFORMATION: { id: 'meetingPage.purpose.information', defaultMessage: 'For noting' },
  break: { id: 'meetingPage.break', defaultMessage: 'Break' },
  LATE: { id: 'meetingPage.late', defaultMessage: 'Late paper' },
  TABLED: { id: 'meetingPage.tabled', defaultMessage: 'Tabled at the meeting' },
  membersOnly: { id: 'meetingPage.membersOnly', defaultMessage: 'Members only' },
  consentHint: { id: 'meetingPage.consentHint', defaultMessage: 'Taken together without discussion' },
  // Papers
  opened: { id: 'meetingPage.paper.opened', defaultMessage: 'Opened' },
  notReadyHint: { id: 'meetingPage.paper.notReadyHint', defaultMessage: 'Being prepared: it can be read shortly.' },
  back: { id: 'meetingPage.paper.back', defaultMessage: 'Back to the agenda' },
  paperMissing: {
    id: 'meetingPage.paper.missing',
    defaultMessage: 'That paper is not on this agenda, or it is not shown to you.',
  },
  // Consent
  askItem: { id: 'meetingPage.ask.item', defaultMessage: 'Ask to discuss this item' },
  askSubmit: { id: 'meetingPage.ask.submit', defaultMessage: 'Ask to discuss' },
  askExplain: {
    id: 'meetingPage.ask.explain',
    defaultMessage: 'The secretary and the chair will be told. You can withdraw this until the meeting starts.',
  },
  cancel: { id: 'meetingPage.cancel', defaultMessage: 'Cancel' },
  asked: { id: 'meetingPage.ask.done', defaultMessage: 'Your request has been sent to the secretary and the chair.' },
  withdraw: { id: 'meetingPage.withdraw', defaultMessage: 'Withdraw my request' },
  withdrawn: { id: 'meetingPage.withdraw.done', defaultMessage: 'Your request has been withdrawn.' },
  ALREADY_ASKED: {
    id: 'meetingPage.problem.alreadyAsked',
    defaultMessage: 'You have already asked to discuss this item.',
  },
  NO_REQUEST: { id: 'meetingPage.problem.noRequest', defaultMessage: 'You have no request on this item to withdraw.' },
  WRONG_STATE: {
    id: 'meetingPage.problem.wrongState',
    defaultMessage:
      'This cannot be changed now: the meeting has started or the item has moved. The page shows the latest agenda.',
  },
  forbidden: {
    id: 'meetingPage.problem.forbidden',
    defaultMessage: 'Only the members and guests of the meeting can ask for an item to be discussed.',
  },
  failed: { id: 'meetingPage.problem.failed', defaultMessage: 'That did not work. Try again in a moment.' },
  // The page's frame (redesign E09 T5)
  about: { id: 'meetingPage.about', defaultMessage: 'About this meeting' },
  builder: { id: 'meetingPage.builder', defaultMessage: 'Agenda builder' },
  notScheduledTitle: { id: 'meetingPage.notice.notScheduledTitle', defaultMessage: 'Saved as a draft, not scheduled' },
  guestsFailedTitle: { id: 'meetingPage.notice.guestsFailedTitle', defaultMessage: 'Not every guest was added' },
})

/** Words for what a revision changed on an item, after a colon ("Changed: paper replaced"). */
export const itemFlags = defineMessages({
  ADDED: { id: 'meetingPage.flag.added', defaultMessage: 'added' },
  REMOVED: { id: 'meetingPage.flag.removed', defaultMessage: 'removed' },
  MOVED: { id: 'meetingPage.flag.moved', defaultMessage: 'moved' },
  RETITLED: { id: 'meetingPage.flag.retitled', defaultMessage: 'renamed' },
  TIME_CHANGED: { id: 'meetingPage.flag.timeChanged', defaultMessage: 'time changed' },
  PAPER_ADDED: { id: 'meetingPage.flag.paperAdded', defaultMessage: 'paper added' },
  PAPER_REPLACED: { id: 'meetingPage.flag.paperReplaced', defaultMessage: 'paper replaced' },
  PAPER_REMOVED: { id: 'meetingPage.flag.paperRemoved', defaultMessage: 'paper removed' },
  LATE: { id: 'meetingPage.flag.late', defaultMessage: 'late paper' },
  TABLED: { id: 'meetingPage.flag.tabled', defaultMessage: 'tabled at the meeting' },
})

/** Words for what a revision changed on a paper, after a colon. */
export const paperFlags = defineMessages({
  ADDED: { id: 'meetingPage.paperFlag.added', defaultMessage: 'added' },
  REPLACED: { id: 'meetingPage.paperFlag.replaced', defaultMessage: 'replaced with a new version' },
  REMOVED: { id: 'meetingPage.paperFlag.removed', defaultMessage: 'removed' },
  LATE: { id: 'meetingPage.paperFlag.late', defaultMessage: 'late paper' },
  TABLED: { id: 'meetingPage.paperFlag.tabled', defaultMessage: 'tabled at the meeting' },
})

export const pmv = defineMessages<{
  yourTimes: { times: string; city: string }
  readingEarlier: { number: number; date: string }
  publishedOn: { number: number; date: string }
  changedOn: { number: number; date: string }
  note: { note: string }
  changesSince: { count: number }
  changesOf: { number: number; date: string }
  changedLine: { line: string; changes: string }
  numbered: { number: string; title: string }
  moved: { number: string }
  presenters: { count: number; names: string }
  papersOf: { item: string }
  liftedBy: { names: string }
  askNamed: { item: string }
  withdrawNamed: { item: string }
  askTitle: { number: string }
  printedRevision: { number: number; date: string }
  guestsFailed: { count: number }
}>({
  yourTimes: { id: 'meetingPage.when.yours', defaultMessage: '({times} your time, {city})' },
  readingEarlier: {
    id: 'meetingPage.revision.earlier',
    defaultMessage: 'You are reading revision {number} of {date}, an earlier version of the agenda.',
  },
  publishedOn: {
    id: 'meetingPage.revision.published',
    defaultMessage: 'The agenda was published on {date} (revision {number}).',
  },
  changedOn: {
    id: 'meetingPage.revision.changed',
    defaultMessage: 'The agenda changed on {date} (revision {number}).',
  },
  note: { id: 'meetingPage.revision.note', defaultMessage: '“{note}”' },
  changesSince: {
    id: 'meetingPage.changes.count',
    defaultMessage: '{count, plural, one {# change} other {# changes}} since you last looked',
  },
  changesOf: { id: 'meetingPage.changes.of', defaultMessage: 'Revision {number}, {date}' },
  changedLine: { id: 'meetingPage.changes.line', defaultMessage: '{line}: {changes}' },
  numbered: { id: 'meetingPage.numbered', defaultMessage: '{number} {title}' },
  moved: { id: 'meetingPage.flag.movedFrom', defaultMessage: 'moved (was item {number})' },
  presenters: {
    id: 'meetingPage.presenters',
    defaultMessage: '{count, plural, one {Presenter} other {Presenters}}: {names}',
  },
  papersOf: { id: 'meetingPage.papersOf', defaultMessage: 'Papers for {item}' },
  liftedBy: { id: 'meetingPage.liftedBy', defaultMessage: 'Lifted for discussion at the request of {names}.' },
  askNamed: { id: 'meetingPage.ask.named', defaultMessage: 'Ask to discuss this item: {item}' },
  withdrawNamed: { id: 'meetingPage.withdraw.named', defaultMessage: 'Withdraw my request: {item}' },
  askTitle: { id: 'meetingPage.ask.title', defaultMessage: 'Ask for item {number} to be discussed separately?' },
  printedRevision: {
    id: 'meetingPage.printed',
    defaultMessage: 'Agenda, revision {number}, published on {date}',
  },
  guestsFailed: {
    id: 'meetingPage.notice.guestsFailed',
    defaultMessage:
      '{count, plural, one {# guest could not be added} other {# guests could not be added}}. Add them under Guests below.',
  },
})

/** Where the meeting stands, and the header's actions (the `Meeting` boards, 2026-12-16). */
export const sm = defineMessages({
  whereItStands: { id: 'meetingPage.stands.label', defaultMessage: 'Where the meeting stands' },
  cancelled: { id: 'meetingPage.stands.cancelled', defaultMessage: 'Cancelled' },
  draft: { id: 'meetingPage.stands.draft', defaultMessage: 'A draft: only the secretaries and the chair see it' },
  draftOfficer: {
    id: 'meetingPage.stands.draftOfficer',
    defaultMessage: 'Schedule it to send the invitations to the members.',
  },
  draftOther: {
    id: 'meetingPage.stands.draftOther',
    defaultMessage: 'The secretary schedules it to send the invitations.',
  },
  reader: { id: 'meetingPage.stands.reader', defaultMessage: 'You can read this meeting' },
  readerLine: {
    id: 'meetingPage.stands.readerLine',
    defaultMessage: 'You were not invited: the place and the link are shown to the people attending.',
  },
  readerHeld: {
    id: 'meetingPage.stands.readerHeld',
    defaultMessage: 'You can read this meeting. You were not invited.',
  },
  scheduled: { id: 'meetingPage.stands.scheduled', defaultMessage: 'Scheduled' },
  everyoneAnswered: { id: 'meetingPage.stands.everyoneAnswered', defaultMessage: 'Everyone has answered.' },
  seeReplies: { id: 'meetingPage.stands.seeReplies', defaultMessage: 'See the replies' },
  moved: { id: 'meetingPage.stands.moved', defaultMessage: 'The meeting moved: will you still attend?' },
  canChange: {
    id: 'meetingPage.stands.canChange',
    defaultMessage: 'You can change your answer until the meeting starts.',
  },
  minutesNext: { id: 'meetingPage.stands.minutesNext', defaultMessage: 'Held: the minutes are next' },
  minutesApproved: { id: 'meetingPage.stands.minutesApproved', defaultMessage: 'Held: the minutes are approved' },
  minutesLater: {
    id: 'meetingPage.stands.minutesLater',
    defaultMessage: 'The minutes are shared once they are approved.',
  },
  actions: { id: 'meetingPage.actions', defaultMessage: 'Meeting actions' },
  hiddenDescription: {
    id: 'meetingPage.missing.description',
    defaultMessage: 'If you should see it, ask the committee’s secretary to add you.',
  },
})

export const smv = defineMessages<{
  replied: { replied: number; total: number }
  notAnswered: { count: number }
  answeredOn: { at: string }
  reason: { reason: string }
  heldOn: { date: string }
  more: { name: string }
  withOnline: { place: string }
}>({
  replied: { id: 'meetingPage.stands.replied', defaultMessage: 'Scheduled: {replied} of {total} have replied' },
  notAnswered: {
    id: 'meetingPage.stands.notAnswered',
    defaultMessage: '{count, plural, one {# has not answered yet.} other {# have not answered yet.}}',
  },
  answeredOn: { id: 'meetingPage.stands.answeredOn', defaultMessage: 'Answered {at}.' },
  reason: { id: 'meetingPage.stands.reason', defaultMessage: 'Reason: {reason}' },
  heldOn: { id: 'meetingPage.stands.heldOn', defaultMessage: 'Held on {date}' },
  more: { id: 'meetingPage.more', defaultMessage: 'More actions for {name}' },
  withOnline: { id: 'meetingPage.place.withOnline', defaultMessage: '{place}, and online' },
})
