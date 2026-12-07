import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The Overview's words (redesign E05 T12, design §3 and §5): the outcome bar, the lead cards, the document card and the
 * latest note. In the `memoPage` catalogue part.
 */

export const om = defineMessages<{
  // The outcome bar (§4.2).
  returnedToYou: { date: string }
  returnedToAuthor: { date: string }
  returnedNext: NoMessageValues
  approvedOn: { date: string }
  approvedBy: { who: string }
  approvedFacts: { done: number; steps: number; rounds: number; days: number }
  approvedFactsNoDays: { done: number; steps: number; rounds: number }
  closedOn: { date: string }
  closedApproved: { date: string; who: string }
  closedBy: { who: string }
  closedAutomatically: NoMessageValues
  closedNext: NoMessageValues
  rejectedOn: { date: string }
  withdrawnOn: { date: string }
  cancelledOn: { date: string }
  discardedOn: { date: string }
  endedNext: NoMessageValues
  withdrawnNext: NoMessageValues
  discardedNext: NoMessageValues
  by: { who: string }
  byAtStep: { who: string; step: number; steps: number }
  byWhileWaiting: { who: string; step: number; steps: number }
  whoPosition: { name: string; position: string }
  whoYou: { name: string }
  whoAdministrator: { name: string }
  you: NoMessageValues
  // The lead cards (§5.3).
  whatToChange: NoMessageValues
  reasonRejected: NoMessageValues
  reasonWithdrawn: NoMessageValues
  reasonCancelled: NoMessageValues
  noReason: NoMessageValues
  authorLine: { position: string; time: string }
  authorLineVersion: { position: string; time: string; version: number }
  timeLine: { time: string }
  timeLineVersion: { time: string; version: number }
  tryAgain: NoMessageValues
  tryAgainRejected: { reference: string }
  tryAgainWithdrawn: { reference: string }
  stillStands: NoMessageValues
  stillStandsCancelled: { reference: string }
  ifStillNeeded: NoMessageValues
  ifStillNeededText: NoMessageValues
  newMemo: NoMessageValues
  finalDecision: NoMessageValues
  closingRemark: NoMessageValues
  asked: { name: string }
  askedOpinions: { name: string }
  // The document card (§5.5).
  document: NoMessageValues
  documentHint: NoMessageValues
  approvedDocument: { name: string }
  documentLine: { version: number; size: string; date: string }
  documentReturned: { version: number }
  documentRejected: { version: number }
  documentInReview: { version: number }
  documentApproved: { version: number; round: number }
  documentDiscarded: { version: number }
  changedSinceReturn: NoMessageValues
  compareWith: { version: number }
  compareVersions: NoMessageValues
  open: NoMessageValues
  download: NoMessageValues
  editInBrowser: NoMessageValues
  uploadNewVersion: NoMessageValues
  uploadDocument: NoMessageValues
  noDocument: NoMessageValues
  phoneReadOnly: NoMessageValues
  // Details (§5.6) and the latest note (§5.7).
  editDetails: NoMessageValues
  latestNote: NoMessageValues
  openNoteSheet: NoMessageValues
  sizeMb: { size: number }
  sizeKb: { size: number }
}>({
  returnedToYou: { id: 'memoPage.outcome.returnedToYou', defaultMessage: 'Returned to you on {date}' },
  returnedToAuthor: { id: 'memoPage.outcome.returnedToAuthor', defaultMessage: 'Returned to its author on {date}' },
  returnedNext: {
    id: 'memoPage.outcome.returned.next',
    defaultMessage: 'Change it and resubmit. Approvals in this round will need to be given again.',
  },
  approvedOn: { id: 'memoPage.outcome.approvedOn', defaultMessage: 'Approved on {date}' },
  approvedBy: { id: 'memoPage.outcome.approvedBy', defaultMessage: 'Final decision by {who}' },
  approvedFacts: {
    id: 'memoPage.outcome.approved.facts',
    defaultMessage:
      '{done, number} of {steps, plural, one {# approver} other {# approvers}} · {rounds, plural, one {# round} other {# rounds}} · {days, plural, =0 {the same day as the first submission} one {# day from first submission} other {# days from first submission}}',
  },
  approvedFactsNoDays: {
    id: 'memoPage.outcome.approved.factsNoDays',
    defaultMessage:
      '{done, number} of {steps, plural, one {# approver} other {# approvers}} · {rounds, plural, one {# round} other {# rounds}}',
  },
  closedOn: { id: 'memoPage.outcome.closedOn', defaultMessage: 'Closed on {date}' },
  closedApproved: { id: 'memoPage.outcome.closed.approved', defaultMessage: 'approved on {date} by {who}' },
  closedBy: { id: 'memoPage.outcome.closed.by', defaultMessage: 'Closed by {who}' },
  closedAutomatically: { id: 'memoPage.outcome.closed.automatic', defaultMessage: 'Closed automatically' },
  closedNext: { id: 'memoPage.outcome.closed.next', defaultMessage: 'Its work is done; nobody can act on it again.' },
  rejectedOn: { id: 'memoPage.outcome.rejectedOn', defaultMessage: 'Rejected on {date}' },
  withdrawnOn: { id: 'memoPage.outcome.withdrawnOn', defaultMessage: 'Withdrawn on {date}' },
  cancelledOn: { id: 'memoPage.outcome.cancelledOn', defaultMessage: 'Cancelled on {date}' },
  discardedOn: { id: 'memoPage.outcome.discardedOn', defaultMessage: 'Discarded on {date}' },
  endedNext: { id: 'memoPage.outcome.ended.next', defaultMessage: 'Nobody can act on it again.' },
  withdrawnNext: { id: 'memoPage.outcome.withdrawn.next', defaultMessage: 'The approval ended for good.' },
  discardedNext: {
    id: 'memoPage.outcome.discarded.next',
    defaultMessage: 'It was never submitted, so it has no number and no approvals.',
  },
  by: { id: 'memoPage.outcome.by', defaultMessage: 'by {who}' },
  byAtStep: { id: 'memoPage.outcome.byAtStep', defaultMessage: 'by {who}, at step {step, number} of {steps, number}' },
  byWhileWaiting: {
    id: 'memoPage.outcome.byWhileWaiting',
    defaultMessage: 'by {who}, while it waited at step {step, number} of {steps, number}',
  },
  whoPosition: { id: 'memoPage.outcome.who.position', defaultMessage: '{name}, {position}' },
  whoYou: { id: 'memoPage.outcome.who.you', defaultMessage: 'you, {name}' },
  whoAdministrator: { id: 'memoPage.outcome.who.administrator', defaultMessage: '{name}, administrator' },
  you: { id: 'memoPage.outcome.you', defaultMessage: 'you' },

  whatToChange: { id: 'memoPage.lead.whatToChange', defaultMessage: 'What to change' },
  reasonRejected: { id: 'memoPage.lead.reason.rejected', defaultMessage: 'Reason for rejecting' },
  reasonWithdrawn: { id: 'memoPage.lead.reason.withdrawn', defaultMessage: 'Reason for withdrawing' },
  reasonCancelled: { id: 'memoPage.lead.reason.cancelled', defaultMessage: 'Reason for cancelling' },
  noReason: { id: 'memoPage.lead.reason.none', defaultMessage: 'No reason was given.' },
  authorLine: { id: 'memoPage.lead.author', defaultMessage: '{position} · {time}' },
  authorLineVersion: {
    id: 'memoPage.lead.author.version',
    defaultMessage: '{position} · {time} · on document version {version, number}',
  },
  timeLine: { id: 'memoPage.lead.time', defaultMessage: '{time}' },
  timeLineVersion: {
    id: 'memoPage.lead.time.version',
    defaultMessage: '{time} · on document version {version, number}',
  },
  tryAgain: { id: 'memoPage.lead.tryAgain', defaultMessage: 'Trying again' },
  tryAgainRejected: {
    id: 'memoPage.lead.tryAgain.rejected',
    defaultMessage:
      'A rejected memo cannot be resubmitted. Start a new memo; it is linked as a follow-up of {reference}, so readers see this decision and its reason.',
  },
  tryAgainWithdrawn: {
    id: 'memoPage.lead.tryAgain.withdrawn',
    defaultMessage:
      'A withdrawn memo cannot be resubmitted. Start a new memo; it is linked as a follow-up of {reference}, so readers see why this one stopped.',
  },
  stillStands: { id: 'memoPage.lead.stillStands', defaultMessage: 'If the request still stands' },
  stillStandsCancelled: {
    id: 'memoPage.lead.stillStands.cancelled',
    defaultMessage:
      'A cancelled memo cannot be resubmitted. Start a new memo; it is linked as a follow-up of {reference}, so readers see why this one stopped.',
  },
  ifStillNeeded: { id: 'memoPage.lead.ifStillNeeded', defaultMessage: 'If you still need it' },
  ifStillNeededText: {
    id: 'memoPage.lead.ifStillNeeded.text',
    defaultMessage:
      'A discarded draft cannot be submitted, restored or linked. Start a new memo and copy what you need from this document.',
  },
  newMemo: { id: 'memoPage.lead.newMemo', defaultMessage: 'New memo' },
  finalDecision: { id: 'memoPage.lead.finalDecision', defaultMessage: 'Final decision' },
  closingRemark: { id: 'memoPage.lead.closingRemark', defaultMessage: 'Closing remark' },
  asked: { id: 'memoPage.lead.asked', defaultMessage: '{name} asked' },
  askedOpinions: { id: 'memoPage.lead.askedOpinions', defaultMessage: '{name} asked for opinions' },

  document: { id: 'memoPage.documentCard', defaultMessage: 'Document' },
  documentHint: { id: 'memoPage.documentCard.hint', defaultMessage: 'Word (.docx), up to 25 MB' },
  approvedDocument: { id: 'memoPage.documentCard.approved', defaultMessage: 'Approved document: {name}' },
  documentLine: {
    id: 'memoPage.documentCard.line',
    defaultMessage: 'Version {version, number} · {size} · uploaded {date}',
  },
  documentReturned: {
    id: 'memoPage.documentCard.returned',
    defaultMessage: 'Version {version, number} · the version that was returned',
  },
  documentRejected: {
    id: 'memoPage.documentCard.rejected',
    defaultMessage: 'Version {version, number} · the version that was rejected',
  },
  documentInReview: {
    id: 'memoPage.documentCard.inReview',
    defaultMessage: 'Version {version, number} · the version that was in review',
  },
  documentApproved: {
    id: 'memoPage.documentCard.approvedVersion',
    defaultMessage: 'Version {version, number} · the version every approval in round {round, number} was given on',
  },
  documentDiscarded: {
    id: 'memoPage.documentCard.discarded',
    defaultMessage: 'Version {version, number} · the last version saved',
  },
  changedSinceReturn: { id: 'memoPage.documentCard.changedSinceReturn', defaultMessage: 'Changed since return' },
  compareWith: { id: 'memoPage.documentCard.compareWith', defaultMessage: 'Compare with version {version, number}' },
  compareVersions: { id: 'memoPage.documentCard.compare', defaultMessage: 'Compare versions' },
  open: { id: 'memoPage.documentCard.open', defaultMessage: 'Open' },
  download: { id: 'memoPage.documentCard.download', defaultMessage: 'Download the document' },
  editInBrowser: { id: 'memoPage.documentCard.edit', defaultMessage: 'Edit in the browser' },
  uploadNewVersion: { id: 'memoPage.documentCard.uploadNew', defaultMessage: 'Upload a new version' },
  uploadDocument: { id: 'memoPage.documentCard.upload', defaultMessage: 'Upload the document' },
  noDocument: { id: 'memoPage.documentCard.none', defaultMessage: 'No document yet.' },
  phoneReadOnly: {
    id: 'memoPage.documentCard.phone',
    defaultMessage: 'Editing the document needs a computer; on a phone you can read it.',
  },

  editDetails: { id: 'memoPage.details.edit', defaultMessage: 'Edit' },
  latestNote: { id: 'memoPage.latestNote', defaultMessage: 'Latest note' },
  openNoteSheet: { id: 'memoPage.latestNote.open', defaultMessage: 'Open note sheet' },
  sizeMb: { id: 'memoPage.size.mb', defaultMessage: '{size, number} MB' },
  sizeKb: { id: 'memoPage.size.kb', defaultMessage: '{size, number} KB' },
})
