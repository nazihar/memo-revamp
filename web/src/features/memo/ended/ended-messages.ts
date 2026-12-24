import { defineMessages } from 'react-intl'

/*
 * The words of a memo's page once it has ended (the `Approved`, `Closed`, `Rejected`, `Withdrawn`, `Cancelled` and
 * `Discarded` boards, 2026-12-13): how it ended, the round's timeline and its end, what can be done next, and the phone's
 * bottom bar. The `memoPage` catalogue part, which loads under `/memos`.
 */

export const edm = defineMessages({
  howItEnded: { id: 'memoPage.ended.howItEnded', defaultMessage: 'How it ended' },
  keptApproved: {
    id: 'memoPage.ended.approved.foot',
    defaultMessage:
      'Kept as approved: the document, the approvals, the note sheet and the attachments cannot be changed.',
  },
  rejectedFoot: {
    id: 'memoPage.ended.rejected.foot',
    defaultMessage: 'A rejected memo can’t be resubmitted. Nobody can act on it again.',
  },
  withdrawnFoot: {
    id: 'memoPage.ended.withdrawn.foot',
    defaultMessage: 'A withdrawn memo can’t be resubmitted. Nobody can act on it again.',
  },
  cancelledFoot: {
    id: 'memoPage.ended.cancelled.foot',
    defaultMessage: 'A cancelled memo can’t be resubmitted. Nobody can act on it again.',
  },
  discardedFoot: {
    id: 'memoPage.ended.discarded.foot',
    defaultMessage:
      'Its author can restore it. Its author, its co-authors and people who may read all of the unit’s memos can see it.',
  },
  neverSubmitted: { id: 'memoPage.ended.neverSubmitted', defaultMessage: 'Never submitted' },
  neverSubmittedLine: {
    id: 'memoPage.ended.discarded.line',
    defaultMessage: 'never submitted, so it has no number and no approvals',
  },
  reasonAtTop: { id: 'memoPage.ended.reasonAtTop', defaultMessage: 'The reason is at the top of the page.' },
  decisionAtTop: {
    id: 'memoPage.ended.decisionAtTop',
    defaultMessage: 'The final decision is at the top of the page.',
  },
  closingAtTop: {
    id: 'memoPage.ended.closingAtTop',
    defaultMessage: 'The closing remark is at the top of the page.',
  },
  wasWaiting: { id: 'memoPage.ended.wasWaiting', defaultMessage: 'Was waiting here' },
  showFiles: { id: 'memoPage.ended.showFiles', defaultMessage: 'Show files' },
  workDone: { id: 'memoPage.ended.workDone', defaultMessage: 'When the work is done' },
  workDoneText: {
    id: 'memoPage.ended.workDone.text',
    defaultMessage:
      'Close the memo once the work it approved is done. Closing records that nothing is left to do; nobody can act on it after.',
  },
  downloadRecord: { id: 'memoPage.ended.downloadRecord', defaultMessage: 'Download record' },
  downloadFinalRecord: { id: 'memoPage.ended.downloadFinalRecord', defaultMessage: 'Download final record' },
  youClosed: { id: 'memoPage.ended.youClosed', defaultMessage: 'You closed it' },
  youWithdrew: { id: 'memoPage.ended.youWithdrew', defaultMessage: 'You withdrew it' },
  closedAutomatically: { id: 'memoPage.ended.closedAutomatically', defaultMessage: 'It was closed automatically' },
})

export const edmv = defineMessages<{
  approvedBy: { who: string }
  closedBy: { who: string }
  rejectedBy: { who: string }
  withdrawnBy: { who: string }
  cancelledBy: { who: string }
  discardedBy: { who: string }
  stepOf: { n: number; m: number }
  waitedAt: { n: number; m: number }
  onVersion: { version: number }
  approvers: { done: number; steps: number }
  rounds: { rounds: number }
  days: { days: number }
  approvedEarlier: { date: string; who: string }
  roundAsItWent: { round: number }
  wasWaitingSince: { time: string }
  files: { count: number }
  theyClosed: { name: string }
  theyWithdrew: { name: string }
  theyCancelled: { name: string }
}>({
  approvedBy: { id: 'memoPage.ended.approvedBy', defaultMessage: 'Approved by {who}' },
  closedBy: { id: 'memoPage.ended.closedBy', defaultMessage: 'Closed by {who}' },
  rejectedBy: { id: 'memoPage.ended.rejectedBy', defaultMessage: 'Rejected by {who}' },
  withdrawnBy: { id: 'memoPage.ended.withdrawnBy', defaultMessage: 'Withdrawn by {who}' },
  cancelledBy: { id: 'memoPage.ended.cancelledBy', defaultMessage: 'Cancelled by {who}' },
  discardedBy: { id: 'memoPage.ended.discardedBy', defaultMessage: 'Discarded by {who}' },
  stepOf: { id: 'memoPage.ended.stepOf', defaultMessage: 'Step {n, number} of {m, number}' },
  waitedAt: { id: 'memoPage.ended.waitedAt', defaultMessage: 'While it waited at step {n, number} of {m, number}' },
  onVersion: { id: 'memoPage.ended.onVersion', defaultMessage: 'on document version {version, number}' },
  approvers: {
    id: 'memoPage.ended.approvers',
    defaultMessage: '{done, number} of {steps, plural, one {# approver} other {# approvers}}',
  },
  rounds: { id: 'memoPage.ended.rounds', defaultMessage: '{rounds, plural, one {# round} other {# rounds}}' },
  days: {
    id: 'memoPage.ended.days',
    defaultMessage:
      '{days, plural, =0 {the same day it was first submitted} one {# day from first submission} other {# days from first submission}}',
  },
  approvedEarlier: { id: 'memoPage.ended.approvedEarlier', defaultMessage: 'approved {date} by {who}' },
  roundAsItWent: { id: 'memoPage.ended.roundAsItWent', defaultMessage: 'Round {round, number}, as it went' },
  wasWaitingSince: { id: 'memoPage.ended.wasWaitingSince', defaultMessage: 'Was waiting here since {time}' },
  files: { id: 'memoPage.ended.files', defaultMessage: '{count, plural, =0 {No files} one {# file} other {# files}}' },
  theyClosed: { id: 'memoPage.ended.theyClosed', defaultMessage: '{name} closed it' },
  theyWithdrew: { id: 'memoPage.ended.theyWithdrew', defaultMessage: '{name} withdrew it' },
  theyCancelled: { id: 'memoPage.ended.theyCancelled', defaultMessage: '{name} cancelled it' },
})
