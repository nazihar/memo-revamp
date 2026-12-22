import { defineMessages, type MessageTag } from 'react-intl'

/**
 * Voting's words (Phase 5 E05 T8, boards B2 and B6; the result and refusal lines B3–B5 share). The `voting` prefix is a
 * catalogue part of its own, loaded on the meeting and committee pages. Words the app already had are reused where they
 * are the same (Cancel, Close, the step-up dialog's).
 */
export const vm = defineMessages({
  panelTitle: { id: 'voting.panel.title', defaultMessage: 'Vote on this item' },
  secretBallot: { id: 'voting.secretBallot', defaultMessage: 'Secret ballot' },
  // States
  statePrepared: { id: 'voting.state.prepared', defaultMessage: 'Prepared' },
  stateOpen: { id: 'voting.state.open', defaultMessage: 'Open' },
  stateTied: { id: 'voting.state.tied', defaultMessage: 'Waiting for the chair' },
  stateClosed: { id: 'voting.state.closed', defaultMessage: 'Closed' },
  stateCancelled: { id: 'voting.state.cancelled', defaultMessage: 'Cancelled' },
  // No vote yet
  none: {
    id: 'voting.none',
    defaultMessage:
      'No vote on this item yet. Prepare the motion; members vote in memo when you open it, in the room or on their phones.',
  },
  prepare: { id: 'voting.prepare', defaultMessage: 'Prepare a vote' },
  prepareAnother: { id: 'voting.prepareAnother', defaultMessage: 'Prepare another vote' },
  byHand: { id: 'voting.byHand', defaultMessage: 'Record the decision without a vote' },
  // The motion
  theMotion: { id: 'voting.motion', defaultMessage: 'The motion' },
  noDecision: { id: 'voting.motion.noDecision', defaultMessage: 'No decision' },
  noDecisionDeferred: { id: 'voting.motion.noDecisionDeferred', defaultMessage: 'No decision: deferred' },
  noMotionText: { id: 'voting.motion.none', defaultMessage: 'No wording: the decision is recorded by its outcome.' },
  openVote: { id: 'voting.open', defaultMessage: 'Open the vote' },
  editMotion: { id: 'voting.editMotion', defaultMessage: 'Edit the motion' },
  cancelVote: { id: 'voting.cancelVote', defaultMessage: 'Cancel the vote' },
  closeVote: { id: 'voting.closeVote', defaultMessage: 'Close the vote' },
  onBehalf: { id: 'voting.onBehalf', defaultMessage: 'Record a vote for someone' },
  // Open
  whoSees: {
    id: 'voting.whoSees',
    defaultMessage: 'You see who has voted, never how. The panel updates by itself.',
  },
  secretNote: {
    id: 'voting.secretNote',
    defaultMessage: 'Secret ballot: only the counts are kept, and nobody can record a vote for someone else.',
  },
  votedBar: { id: 'voting.votedBar', defaultMessage: 'Voted' },
  noneYet: { id: 'voting.noneYet', defaultMessage: 'Nobody yet.' },
  // Closed
  secretCounts: { id: 'voting.secretCounts', defaultMessage: 'Secret ballot: counts only. Nobody is named.' },
  undecided: {
    id: 'voting.undecided',
    defaultMessage:
      'No decision is recorded. The item stays open: prepare another motion, or record the decision by hand.',
  },
  // Cancelled
  cancelledVoid: { id: 'voting.cancelled.void', defaultMessage: 'Any votes cast count for nothing.' },
  cancelledAgain: {
    id: 'voting.cancelled.again',
    defaultMessage:
      'Any votes cast count for nothing. Open the vote again: the people who may vote now are counted afresh.',
  },
  // Toasts
  prepared: {
    id: 'voting.done.prepared',
    defaultMessage: 'The vote is prepared. Open it when the committee is ready.',
  },
  motionSaved: { id: 'voting.done.motionSaved', defaultMessage: 'The motion is saved.' },
  opened: { id: 'voting.done.opened', defaultMessage: 'The vote is open. Members can vote now.' },
  closed: { id: 'voting.done.closed', defaultMessage: 'The vote is closed. The result is recorded.' },
  closedTied: {
    id: 'voting.done.closedTied',
    defaultMessage: 'The votes are equal. The chair gives a casting vote.',
  },
  cancelled: { id: 'voting.done.cancelled', defaultMessage: 'The vote is cancelled.' },
  // The prepare dialog
  prepareLead: {
    id: 'voting.prepare.lead',
    defaultMessage: 'Members see the motion when you open the vote. Until then you can change it.',
  },
  motionLabel: { id: 'voting.prepare.motionLabel', defaultMessage: 'The motion (as it will be minuted)' },
  motionHint: { id: 'voting.prepare.motionHint', defaultMessage: 'At most 4,000 characters.' },
  ifCarried: { id: 'voting.prepare.ifCarried', defaultMessage: 'If carried' },
  ifCarriedHint: { id: 'voting.prepare.ifCarriedHint', defaultMessage: 'The outcomes of the committee’s type.' },
  ifNotCarried: { id: 'voting.prepare.ifNotCarried', defaultMessage: 'If not carried' },
  notCarriedReject: { id: 'voting.prepare.notCarried.reject', defaultMessage: 'Declined' },
  notCarriedNothing: {
    id: 'voting.prepare.notCarried.nothing',
    defaultMessage: 'No decision: the item stays open for another motion',
  },
  notCarriedNothingCirculation: {
    id: 'voting.prepare.notCarried.nothingCirculation',
    defaultMessage: 'No decision: deferred to the next meeting',
  },
  secretHint: {
    id: 'voting.prepare.secretHint',
    defaultMessage:
      'Only the counts are shown, during and after the vote, and nobody can record a vote for someone else. Only where the committee’s type allows it.',
  },
  secretNotAllowed: {
    id: 'voting.prepare.secretNotAllowed',
    defaultMessage: 'This committee’s type does not allow a secret ballot.',
  },
  notCarriedNotOffered: {
    id: 'voting.prepare.notCarriedNotOffered',
    defaultMessage: 'This committee does not record rejections.',
  },
  recountNote: {
    id: 'voting.prepare.recount',
    defaultMessage: 'This is counted again when you open the vote, and again at each vote cast.',
  },
  prepareSubmit: { id: 'voting.prepare.submit', defaultMessage: 'Prepare the vote' },
  saveMotion: { id: 'voting.prepare.save', defaultMessage: 'Save the motion' },
  alreadyVote: {
    id: 'voting.prepare.already',
    defaultMessage: 'This item already has a vote. Cancel it before preparing another.',
  },
  // The close dialog
  closeAll: { id: 'voting.close.all', defaultMessage: 'Everyone who may vote has voted.' },
  closeSecret: {
    id: 'voting.close.secret',
    defaultMessage: 'The sealed ballots are opened and counted now, then destroyed. Only the counts are kept.',
  },
  closeOverrideLead: {
    id: 'voting.close.overrideLead',
    defaultMessage:
      'The committee’s rules allow a decision without a quorum only with a reason, and it must be ratified at a later quorate meeting.',
  },
  closeOverrideNever: {
    id: 'voting.close.overrideNever',
    defaultMessage:
      'The committee’s rules do not allow a decision without a quorum. Wait for quorum, or cancel the vote.',
  },
  reason: { id: 'voting.reason', defaultMessage: 'Reason' },
  closeReasonHint: {
    id: 'voting.close.reasonHint',
    defaultMessage: 'For example “Urgent: the facility expires on 15 December”. At most 500 characters.',
  },
  closeReasonRequired: {
    id: 'voting.close.reasonRequired',
    defaultMessage: 'Give the reason for recording this decision without a quorum.',
  },
  // The on-behalf dialog
  onBehalfLead: {
    id: 'voting.onBehalf.lead',
    defaultMessage:
      'For a vote given by show of hands, on paper, by phone or by email. They are told at once that you recorded it.',
  },
  onBehalfMember: { id: 'voting.onBehalf.member', defaultMessage: 'Member' },
  onBehalfMemberHint: {
    id: 'voting.onBehalf.memberHint',
    defaultMessage: 'Only people who may vote now and have not voted. Never yourself.',
  },
  onBehalfNobody: { id: 'voting.onBehalf.nobody', defaultMessage: 'Everyone who may vote has voted.' },
  onBehalfChoice: { id: 'voting.onBehalf.choice', defaultMessage: 'Their vote' },
  onBehalfHow: { id: 'voting.onBehalf.how', defaultMessage: 'How they gave it' },
  howSHOW_OF_HANDS: { id: 'voting.how.showOfHands', defaultMessage: 'By show of hands' },
  howPAPER: { id: 'voting.how.paper', defaultMessage: 'On paper' },
  howPHONE: { id: 'voting.how.phone', defaultMessage: 'By phone' },
  howEMAIL: { id: 'voting.how.email', defaultMessage: 'By email' },
  howIN_APP: { id: 'voting.how.inApp', defaultMessage: 'In memo' },
  note: { id: 'voting.note', defaultMessage: 'Note' },
  onBehalfNoteHint: {
    id: 'voting.onBehalf.noteHint',
    defaultMessage: 'For example “raised her hand; seen by the chair”. At most 500 characters.',
  },
  onBehalfStepUp: {
    id: 'voting.onBehalf.stepUp',
    defaultMessage: 'You will be asked for the code from your authenticator app. Their vote is final once recorded.',
  },
  onBehalfSubmit: { id: 'voting.onBehalf.submit', defaultMessage: 'Record the vote' },
  // The cancel dialog
  cancelLead: {
    id: 'voting.cancel.lead',
    defaultMessage: 'Any votes cast count for nothing. You can prepare another vote on the item.',
  },
  cancelReasonHint: {
    id: 'voting.cancel.reasonHint',
    defaultMessage: 'For example “The conditions in the motion were wrong”. At most 500 characters.',
  },
  keepVote: { id: 'voting.cancel.keep', defaultMessage: 'Keep the vote' },
  giveReason: { id: 'voting.giveReason', defaultMessage: 'Give a reason.' },
  validUntilRange: { id: 'voting.validUntilRange', defaultMessage: 'Not before the meeting’s date.' },
  // Choices
  FOR: { id: 'voting.choice.for', defaultMessage: 'For' },
  AGAINST: { id: 'voting.choice.against', defaultMessage: 'Against' },
  ABSTAIN: { id: 'voting.choice.abstain', defaultMessage: 'Abstain' },
  // Refusals
  refusedMoved: {
    id: 'voting.refused.moved',
    defaultMessage: 'This cannot be done now: the vote has moved on. The panel shows its latest state.',
  },
  refusedSeal: {
    id: 'voting.refused.seal',
    defaultMessage:
      'The secret ballots could not be counted: a sealed ballot did not open. Nothing was counted, the vote is still open, and the security team has been alerted. Cancel this vote and take it again.',
  },
  refusedDecided: { id: 'voting.refused.decided', defaultMessage: 'This item is already decided.' },
  refusedWrongState: {
    id: 'voting.refused.wrongState',
    defaultMessage: 'A vote opens only while the meeting is in progress.',
  },
  refusedNotQuorate: {
    id: 'voting.refused.notQuorate',
    defaultMessage: 'The item is not quorate, and the committee’s rules do not allow a vote without a quorum.',
  },
  refusedSecretOnBehalf: {
    id: 'voting.refused.secretOnBehalf',
    defaultMessage: 'Nobody can record a vote for someone else on a secret ballot.',
  },
  refusedOnBehalfOff: {
    id: 'voting.refused.onBehalfOff',
    defaultMessage: 'This committee does not record votes on a member’s behalf.',
  },
  refusedAlreadyVoted: { id: 'voting.refused.alreadyVoted', defaultMessage: 'They have already voted.' },
  refusedNotEligible: { id: 'voting.refused.notEligible', defaultMessage: 'They may not vote on this item now.' },
  refusedRecused: {
    id: 'voting.refused.recused',
    defaultMessage: 'You declared an interest in this item, so you cannot run its vote.',
  },
  refusedForbidden: { id: 'voting.refused.forbidden', defaultMessage: 'You cannot do this.' },
  refusedFailed: { id: 'voting.refused.failed', defaultMessage: 'That did not work. Try again.' },
})

/** Voting's words with values. */
export const vmv = defineMessages<{
  ifCarriedLine: { outcome: MessageTag }
  ifNotCarriedLine: { outcome: MessageTag }
  validUntilLine: { date: string }
  panelTitleItem: { item: string }
  itemName: { number: string }
  mayVoteCount: { count: number }
  mayVoteNames: { count: number; names: string }
  notVoting: { names: string }
  notVotingPerson: { name: string; why: string }
  forWhom: { name: string; holder: string }
  votedOf: { voted: number; of: number }
  openSince: { time: string }
  votedList: { count: number }
  waitingList: { count: number }
  notVotingList: { count: number }
  tiedHead: { for: number; against: number; abstain: number }
  tiedChair: { name: string; role: string }
  resultHead: { outcome: string; for: number; against: number; abstain: number }
  resultCasting: { for: number; against: number; choice: string }
  basis: { needed: number; base: number; kind: string; abstentions: string }
  castingBasis: { choice: string }
  namesFor: { names: string }
  namesAgainst: { names: string }
  namesAbstain: { names: string }
  decidedAs: { outcome: string }
  cancelledOfficer: { time: string; reason: string }
  cancelledOfficerNoReason: { time: string }
  cancelledDeclared: { time: string; name: string }
  cancelledEnded: { time: string; kind: string }
  closeTitle: { item: string }
  closeLead: { count: number; names: string }
  prepareTitle: { item: string }
  editTitle: { item: string }
  onBehalfTitle: { item: string }
  cancelTitle: { item: string }
  onBehalfDone: { name: string }
  fewVoters: { count: number }
  fewVotersOpened: { count: number }
  notQuorate: { present: number; needed: number }
  notQuorateOpened: { present: number; needed: number }
  navLine: { state: string; voted: number }
  quorumLine: { item: string; present: number; needed: number; quorate: string }
}>({
  ifCarriedLine: { id: 'voting.motion.ifCarried', defaultMessage: 'If carried: <outcome></outcome>' },
  ifNotCarriedLine: { id: 'voting.motion.ifNotCarried', defaultMessage: 'If not carried: <outcome></outcome>' },
  validUntilLine: { id: 'voting.motion.validUntil', defaultMessage: 'Valid until {date}.' },
  itemName: { id: 'voting.itemName', defaultMessage: 'item {number}' },
  panelTitleItem: { id: 'voting.panel.titleItem', defaultMessage: 'Vote on {item}' },
  mayVoteCount: {
    id: 'voting.mayVote.count',
    defaultMessage: '{count, plural, =0 {Nobody may vote now.} one {# may vote now.} other {# may vote now.}}',
  },
  mayVoteNames: {
    id: 'voting.mayVote.names',
    defaultMessage: '{count, plural, one {# may vote now:} other {# may vote now:}} {names}.',
  },
  notVoting: { id: 'voting.notVoting', defaultMessage: 'Not voting: {names}.' },
  notVotingPerson: { id: 'voting.notVoting.person', defaultMessage: '{name} ({why})' },
  forWhom: { id: 'voting.forWhom', defaultMessage: '{name} (for {holder})' },
  votedOf: { id: 'voting.votedOf', defaultMessage: '{voted} of {of} have voted' },
  openSince: { id: 'voting.openSince', defaultMessage: 'Open since {time}' },
  votedList: { id: 'voting.list.voted', defaultMessage: 'Voted ({count})' },
  waitingList: { id: 'voting.list.waiting', defaultMessage: 'Waiting ({count})' },
  notVotingList: { id: 'voting.list.notVoting', defaultMessage: 'Not voting ({count})' },
  tiedHead: {
    id: 'voting.tied.head',
    defaultMessage: 'The votes are equal: {for} for, {against} against, {abstain} abstained.',
  },
  tiedChair: {
    id: 'voting.tied.chair',
    defaultMessage:
      '{name, select, none {{role, select, VICE_CHAIR {The vice-chair} other {The chair}}} other {{role, select, VICE_CHAIR {{name}, the vice-chair,} other {{name}, the chair,}}}} gives a casting vote, For or Against. The result is recorded when they have.',
  },
  resultHead: {
    id: 'voting.result.head',
    defaultMessage:
      '{outcome, select, CARRIED {Carried} NO_QUORUM {No decision} other {Not carried}}: {for} for, {against} against, {abstain} abstained.',
  },
  resultCasting: {
    id: 'voting.result.casting',
    defaultMessage:
      '{choice, select, FOR {Carried on the chair’s casting vote} other {Not carried on the chair’s casting vote}}: {for} for, {against} against.',
  },
  basis: {
    id: 'voting.result.basis',
    defaultMessage:
      '{needed} of the {base} {kind, select, VOTES_CAST {votes cast} ELIGIBLE_PRESENT {eligible members present} other {eligible members in office}} {needed, plural, one {was} other {were}} needed{abstentions, select, uncounted {; abstentions are not counted} other {}}.',
  },
  castingBasis: {
    id: 'voting.result.castingBasis',
    defaultMessage:
      'The votes being equal, the chair gave a casting vote {choice, select, FOR {for} other {against}} the motion.',
  },
  namesFor: { id: 'voting.result.namesFor', defaultMessage: 'For: {names}' },
  namesAgainst: { id: 'voting.result.namesAgainst', defaultMessage: 'Against: {names}' },
  namesAbstain: { id: 'voting.result.namesAbstain', defaultMessage: 'Abstained: {names}' },
  decidedAs: {
    id: 'voting.result.decidedAs',
    defaultMessage: 'Recorded as the decision: {outcome}. Its resolution number is given when the meeting ends.',
  },
  cancelledOfficer: { id: 'voting.cancelled.officer', defaultMessage: 'Cancelled at {time}: “{reason}”' },
  cancelledOfficerNoReason: { id: 'voting.cancelled.officerNoReason', defaultMessage: 'Cancelled at {time}.' },
  cancelledDeclared: {
    id: 'voting.cancelled.declared',
    defaultMessage: 'Cancelled at {time}: {name} declared an interest after voting.',
  },
  cancelledEnded: {
    id: 'voting.cancelled.ended',
    defaultMessage:
      'Cancelled at {time}, when the {kind, select, MEETING_CANCELLED {meeting was cancelled} other {meeting ended}}.',
  },
  closeTitle: { id: 'voting.close.title', defaultMessage: 'Close the vote on {item}?' },
  closeLead: {
    id: 'voting.close.lead',
    defaultMessage:
      '{count, plural, one {# has not voted} other {# have not voted}}: {names}. Once closed, nobody else can vote.',
  },
  prepareTitle: { id: 'voting.prepare.title', defaultMessage: 'Prepare a vote — {item}' },
  editTitle: { id: 'voting.prepare.editTitle', defaultMessage: 'The motion — {item}' },
  onBehalfTitle: { id: 'voting.onBehalf.title', defaultMessage: 'Record a vote for someone — {item}' },
  cancelTitle: { id: 'voting.cancel.title', defaultMessage: 'Cancel the vote on {item}?' },
  onBehalfDone: { id: 'voting.onBehalf.done', defaultMessage: 'Recorded. {name} has been told.' },
  fewVoters: {
    id: 'voting.warn.fewVoters',
    defaultMessage:
      'Only {count, plural, one {# person} other {# people}} may vote. On a secret ballot the result can show how each of them voted. Open it anyway, or make it an open ballot.',
  },
  fewVotersOpened: {
    id: 'voting.warn.fewVotersOpened',
    defaultMessage:
      'Opened with only {count, plural, one {# person} other {# people}} able to vote. On a secret ballot the result can show how each of them voted.',
  },
  notQuorate: {
    id: 'voting.warn.notQuorate',
    defaultMessage:
      'The item is not quorate: {present} of the voting members present, {needed} needed. Closing the vote asks for the reason, and the decision is to be ratified at a later quorate meeting.',
  },
  notQuorateOpened: {
    id: 'voting.warn.notQuorateOpened',
    defaultMessage:
      'Open without a quorum ({present} present, {needed} needed). Closing it asks for the reason; the decision is to be ratified at a later quorate meeting.',
  },
  quorumLine: {
    id: 'voting.quorumLine',
    defaultMessage:
      '{quorate, select, yes {Quorate for {item}} other {{item} is not quorate}}: {present} of the voting members present, {needed} needed.',
  },
  navLine: {
    id: 'voting.navLine',
    defaultMessage:
      '{state, select, PREPARED {Vote prepared} OPEN {Vote open: {voted} voted} AWAITING_CASTING_VOTE {Tied: waiting for the chair} other {Vote cancelled}}',
  },
})

/** Why someone may not vote now, as the panel lists them (`progress.excluded`, `me.reason`). */
export const reasons = defineMessages({
  RECUSED: { id: 'voting.why.recused', defaultMessage: 'declared an interest' },
  NOT_VOTING: { id: 'voting.why.notVoting', defaultMessage: 'stays for the discussion, does not vote' },
  STEPPED_OUT: { id: 'voting.why.steppedOut', defaultMessage: 'stepped out' },
  NOT_PRESENT: { id: 'voting.why.notPresent', defaultMessage: 'not present' },
  NON_VOTING_SEAT: { id: 'voting.why.nonVotingSeat', defaultMessage: 'their seat does not vote' },
  NO_SEAT: { id: 'voting.why.noSeat', defaultMessage: 'no seat on the committee' },
  SEAT_TAKEN: { id: 'voting.why.seatTaken', defaultMessage: 'their member is present' },
})
