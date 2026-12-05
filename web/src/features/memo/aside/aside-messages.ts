import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The right column's state cards and the approvers (redesign E05 T11, design §6): Your decision, Your opinion and Your
 * answer, Waiting for approval, Back with you, Approvals and `RouteProgress`, in the `memoPage` catalogue part, which
 * loads under `/memos`.
 */

export const cm = defineMessages<{
  yourDecision: NoMessageValues
  moreDecisions: NoMessageValues
  hintReject: NoMessageValues
  hintSendBack: NoMessageValues
  hintAsk: NoMessageValues
  hintRefer: NoMessageValues
  hintForward: NoMessageValues
  hintDelegate: NoMessageValues
  hintRecuse: NoMessageValues
  blockedNoClearance: NoMessageValues
  blockedInactive: NoMessageValues
  blockedUnresolved: NoMessageValues
  sharedShort: NoMessageValues
  claimedShort: NoMessageValues
  yourOpinion: NoMessageValues
  yourAnswer: NoMessageValues
  waitingForApproval: NoMessageValues
  recall: NoMessageValues
  recallHint: NoMessageValues
  withdrawHint: NoMessageValues
  backWithYou: NoMessageValues
  backWithYouLead: NoMessageValues
  changedSince: NoMessageValues
  document: NoMessageValues
  attachments: NoMessageValues
  noNewFiles: NoMessageValues
  detailsAndRoute: NoMessageValues
  changed: NoMessageValues
  unchanged: NoMessageValues
  srChanged: NoMessageValues
  srNotChanged: NoMessageValues
  nothingChanged: NoMessageValues
  approvals: NoMessageValues
  approvalsFootnote: NoMessageValues
  approvalsFailed: NoMessageValues
  factorsPassword: NoMessageValues
  factorsTotp: NoMessageValues
  factorsRecovery: NoMessageValues
  approvers: NoMessageValues
  plannedApprovers: NoMessageValues
  stepsLabel: NoMessageValues
  neverSubmitted: NoMessageValues
  editRoute: NoMessageValues
  editRouteLabel: NoMessageValues
  doneEditing: NoMessageValues
  waitingForYou: NoMessageValues
  waitsForCommittee: NoMessageValues
  notYet: NoMessageValues
  notReached: NoMessageValues
  planned: NoMessageValues
  positionHolder: NoMessageValues
  currentStep: NoMessageValues
  dueTomorrow: NoMessageValues
}>({
  yourDecision: { id: 'memoPage.card.decision', defaultMessage: 'Your decision' },
  moreDecisions: { id: 'memoPage.card.decision.more', defaultMessage: 'More decisions' },
  hintReject: { id: 'memoPage.card.hint.reject', defaultMessage: 'Ends the memo' },
  hintSendBack: { id: 'memoPage.card.hint.sendBack', defaultMessage: 'To an earlier approver in this round' },
  hintAsk: { id: 'memoPage.card.hint.ask', defaultMessage: 'The initiator answers before you decide' },
  hintRefer: { id: 'memoPage.card.hint.refer', defaultMessage: 'Others advise; you still decide' },
  hintForward: { id: 'memoPage.card.hint.forward', defaultMessage: 'Hand the decision to someone else' },
  hintDelegate: { id: 'memoPage.card.hint.delegate', defaultMessage: 'Someone acts for you on this memo' },
  hintRecuse: { id: 'memoPage.card.hint.recuse', defaultMessage: 'You can no longer approve this memo' },
  blockedNoClearance: {
    id: 'memoPage.card.blocked.clearance',
    defaultMessage: 'This task waits for reassignment: its holder is not cleared for the memo’s classification.',
  },
  blockedInactive: {
    id: 'memoPage.card.blocked.inactive',
    defaultMessage: 'This task waits for reassignment: its holder cannot sign in at the moment.',
  },
  blockedUnresolved: {
    id: 'memoPage.card.blocked.unresolved',
    defaultMessage: 'This task waits for reassignment: nobody was found for this step.',
  },
  sharedShort: { id: 'memoPage.card.shared', defaultMessage: 'Others can act on this too' },
  claimedShort: { id: 'memoPage.card.claimed', defaultMessage: 'You claimed this task' },
  yourOpinion: { id: 'memoPage.card.opinion', defaultMessage: 'Your opinion' },
  yourAnswer: { id: 'memoPage.card.answer', defaultMessage: 'Your answer' },
  waitingForApproval: { id: 'memoPage.card.waiting', defaultMessage: 'Waiting for approval' },
  recall: { id: 'memoPage.card.recall', defaultMessage: 'Recall to change it' },
  recallHint: {
    id: 'memoPage.card.recall.hint',
    defaultMessage: 'Nobody has acted in this round yet. Recall it to change and resubmit.',
  },
  withdrawHint: {
    id: 'memoPage.card.withdraw.hint',
    defaultMessage:
      'Approvers have already acted in this round, so it can no longer be recalled. Withdrawing ends the approval for good.',
  },
  backWithYou: { id: 'memoPage.card.back', defaultMessage: 'Back with you' },
  backWithYouLead: { id: 'memoPage.card.back.lead', defaultMessage: 'Only you and your co-authors can change it now.' },
  changedSince: { id: 'memoPage.card.back.changed', defaultMessage: 'Changed since it was returned' },
  document: { id: 'memoPage.card.back.document', defaultMessage: 'Document' },
  attachments: { id: 'memoPage.card.back.attachments', defaultMessage: 'Attachments' },
  noNewFiles: { id: 'memoPage.card.back.noFiles', defaultMessage: 'No new files' },
  detailsAndRoute: { id: 'memoPage.card.back.details', defaultMessage: 'Details and approvers' },
  changed: { id: 'memoPage.card.back.detailsChanged', defaultMessage: 'Changed' },
  unchanged: {
    id: 'memoPage.card.back.detailsUnchanged',
    defaultMessage: 'Unchanged (that’s fine if nothing was asked)',
  },
  srChanged: { id: 'memoPage.card.back.sr.changed', defaultMessage: '(changed)' },
  srNotChanged: { id: 'memoPage.card.back.sr.notChanged', defaultMessage: '(not changed)' },
  nothingChanged: {
    id: 'memoPage.card.back.nothing',
    defaultMessage: 'Nothing has changed yet. You can still resubmit, but the request above will probably come back.',
  },
  approvals: { id: 'memoPage.card.approvals', defaultMessage: 'Approvals' },
  approvalsFootnote: {
    id: 'memoPage.card.approvals.footnote',
    defaultMessage:
      'Each approval is stamped with who, as which position, when, how they signed in and the document version. The stamps cannot be changed.',
  },
  approvalsFailed: { id: 'memoPage.card.approvals.failed', defaultMessage: 'The approvals could not be loaded.' },
  factorsPassword: { id: 'memoPage.card.factors.password', defaultMessage: 'Password' },
  factorsTotp: { id: 'memoPage.card.factors.totp', defaultMessage: 'Password + authenticator' },
  factorsRecovery: { id: 'memoPage.card.factors.recovery', defaultMessage: 'Password + recovery code' },
  approvers: { id: 'memoPage.route.title', defaultMessage: 'Approvers' },
  plannedApprovers: { id: 'memoPage.route.planned.title', defaultMessage: 'Planned approvers' },
  stepsLabel: { id: 'memoPage.route.steps', defaultMessage: 'Steps' },
  neverSubmitted: { id: 'memoPage.route.neverSubmitted', defaultMessage: 'Never submitted' },
  editRoute: { id: 'memoPage.route.edit', defaultMessage: 'Edit' },
  editRouteLabel: { id: 'memoPage.route.edit.label', defaultMessage: 'Edit approvers' },
  doneEditing: { id: 'memoPage.route.editDone', defaultMessage: 'Done' },
  waitingForYou: { id: 'memoPage.route.waitingForYou', defaultMessage: 'Waiting for you' },
  waitsForCommittee: { id: 'memoPage.route.waitsForCommittee', defaultMessage: 'Waits for the committee’s decision' },
  notYet: { id: 'memoPage.route.notYet', defaultMessage: 'Not yet' },
  notReached: { id: 'memoPage.route.notReached', defaultMessage: 'Not reached' },
  planned: { id: 'memoPage.route.plannedStep', defaultMessage: 'Planned' },
  positionHolder: { id: 'memoPage.route.positionHolder', defaultMessage: 'Position holder' },
  currentStep: { id: 'memoPage.route.current', defaultMessage: '(current step)' },
  dueTomorrow: { id: 'memoPage.due.tomorrow', defaultMessage: 'Due tomorrow' },
})

export const cmv = defineMessages<{
  stepOf: { step: string; n: number; m: number }
  stepOfRound: { n: number; m: number; round: number }
  claimedBy: { name: string }
  hasItSince: { time: string }
  versionUploaded: { number: number }
  stillVersion: { number: number }
  attachmentsAdded: { count: number }
  startsRound: { round: number; name: string }
  approvalsRound: { round: number; number: number }
  approvalsRoundOnly: { round: number }
  positionDecision: { position: string; decision: string }
  actingFor: { name: string }
  inOrder: { round: number }
  returnedRound: { round: number; next: number }
  stoppedAt: { n: number }
  outcomeAt: { outcome: string; time: string }
  outcomeBy: { outcome: string; name: string; time: string }
  waitingForYouDue: { due: string }
  hasItDue: { due: string }
  meetingOf: { date: string }
  notYetMeeting: { date: string }
  returnedIt: { date: string }
  rejectedAt: { time: string }
  stoppedWithdrawn: { time: string }
  stoppedCancelled: { time: string }
  you: { name: string }
  overdueDays: { days: number }
  overdueSince: { time: string }
  dueToday: { time: string }
  dueInDays: { days: number }
  dueOn: { date: string }
}>({
  stepOf: { id: 'memoPage.card.step', defaultMessage: '{step} · step {n} of {m}' },
  stepOfRound: { id: 'memoPage.card.stepRound', defaultMessage: 'Step {n} of {m} · round {round}' },
  claimedBy: { id: 'memoPage.card.claimedBy', defaultMessage: 'Claimed by {name}' },
  hasItSince: { id: 'memoPage.card.hasItSince', defaultMessage: 'Has it since {time}' },
  versionUploaded: { id: 'memoPage.card.back.version', defaultMessage: 'Version {number} uploaded' },
  stillVersion: { id: 'memoPage.card.back.stillVersion', defaultMessage: 'Still version {number}, as returned' },
  attachmentsAdded: {
    id: 'memoPage.card.back.added',
    defaultMessage: '{count, plural, one {# added} other {# added}}',
  },
  startsRound: { id: 'memoPage.card.back.startsRound', defaultMessage: 'Starts round {round} with {name}.' },
  approvalsRound: { id: 'memoPage.card.approvals.round', defaultMessage: 'Round {round} · on document v{number}' },
  approvalsRoundOnly: { id: 'memoPage.card.approvals.roundOnly', defaultMessage: 'Round {round}' },
  positionDecision: { id: 'memoPage.card.approvals.line', defaultMessage: '{position} · {decision}' },
  actingFor: { id: 'memoPage.card.approvals.actingFor', defaultMessage: 'Acting for {name}' },
  inOrder: { id: 'memoPage.route.inOrder', defaultMessage: 'In order · round {round}' },
  returnedRound: {
    id: 'memoPage.route.returned',
    defaultMessage: 'Round {round} results are shown for reference; everyone acts again in round {next}.',
  },
  stoppedAt: { id: 'memoPage.route.stoppedAt', defaultMessage: 'Stopped at step {n}' },
  outcomeAt: { id: 'memoPage.route.outcomeAt', defaultMessage: '{outcome} · {time}' },
  outcomeBy: { id: 'memoPage.route.outcomeBy', defaultMessage: '{outcome} by {name} · {time}' },
  waitingForYouDue: { id: 'memoPage.route.waitingForYouDue', defaultMessage: 'Waiting for you · {due}' },
  hasItDue: { id: 'memoPage.route.hasItDue', defaultMessage: 'Has it · {due}' },
  meetingOf: { id: 'memoPage.route.meetingOf', defaultMessage: 'Meeting of {date}' },
  notYetMeeting: { id: 'memoPage.route.notYetMeeting', defaultMessage: 'Not yet · meeting of {date}' },
  returnedIt: { id: 'memoPage.route.returnedIt', defaultMessage: 'Returned it · {date}' },
  rejectedAt: { id: 'memoPage.route.rejectedAt', defaultMessage: 'Rejected · {time}' },
  stoppedWithdrawn: { id: 'memoPage.route.stoppedWithdrawn', defaultMessage: 'Was waiting · withdrawn {time}' },
  stoppedCancelled: { id: 'memoPage.route.stoppedCancelled', defaultMessage: 'Was waiting · cancelled {time}' },
  you: { id: 'memoPage.route.you', defaultMessage: '{name} (you)' },
  overdueDays: {
    id: 'memoPage.due.overdueDays',
    defaultMessage: '{days, plural, one {Overdue # day} other {Overdue # days}}',
  },
  overdueSince: { id: 'memoPage.due.overdueSince', defaultMessage: 'Overdue since {time}' },
  dueToday: { id: 'memoPage.due.today', defaultMessage: 'Due today, {time}' },
  dueInDays: {
    id: 'memoPage.due.inDays',
    defaultMessage: '{days, plural, one {Due in # day} other {Due in # days}}',
  },
  dueOn: { id: 'memoPage.due.on', defaultMessage: 'Due {date}' },
})
