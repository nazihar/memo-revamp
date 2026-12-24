import { defineMessages, type MessageTag } from 'react-intl'

/**
 * The member's voting words (Phase 5 E05 T9, boards B3 and B4): the vote card on an item in the meeting, a
 * circulation's item for a member, the confirmation and the casting vote. Under `voting.card` and `voting.circ.member`,
 * in the `voting` catalogue part; the choices and states reuse `vm`'s.
 */
export const um = defineMessages({
  willBeTaken: { id: 'voting.card.willBeTaken', defaultMessage: 'A vote will be taken on this item.' },
  howDoYouVote: { id: 'voting.card.ask', defaultMessage: 'How do you vote?' },
  doYouApprove: { id: 'voting.card.askApproval', defaultMessage: 'Do you approve?' },
  doYouConsent: { id: 'voting.card.askConsent', defaultMessage: 'Do you consent?' },
  yourVote: { id: 'voting.card.yourVote', defaultMessage: 'Your vote' },
  approve: { id: 'voting.card.approve', defaultMessage: 'Approve' },
  notApprove: { id: 'voting.card.notApprove', defaultMessage: 'Do not approve' },
  consent: { id: 'voting.card.consent', defaultMessage: 'I consent' },
  notConsent: { id: 'voting.card.notConsent', defaultMessage: 'I do not consent' },
  secretSealed: {
    id: 'voting.card.secretSealed',
    defaultMessage: 'Secret ballot: your choice is sealed until the vote closes and is never kept with your name.',
  },
  secretDone: {
    id: 'voting.card.secretDone',
    defaultMessage: 'Your vote is recorded. It is secret, so we cannot show it again.',
  },
  resultLater: {
    id: 'voting.card.resultLater',
    defaultMessage: 'The result shows here when the secretary closes the vote.',
  },
  notYou: { id: 'voting.card.notYou', defaultMessage: 'You are not voting on this item.' },
  whyNOT_VOTING: {
    id: 'voting.card.why.notVoting',
    defaultMessage: 'You declared an interest. You stay for the discussion of this item, but you do not vote on it.',
  },
  whySTEPPED_OUT: {
    id: 'voting.card.why.steppedOut',
    defaultMessage: 'You are recorded as out of the room for this item. Tell the secretary when you are back.',
  },
  whyNOT_PRESENT: {
    id: 'voting.card.why.notPresent',
    defaultMessage: 'You are not recorded as present. Tell the secretary if you are here.',
  },
  whyNON_VOTING_SEAT: {
    id: 'voting.card.why.nonVotingSeat',
    defaultMessage: 'Your seat on the committee does not vote.',
  },
  whyNO_SEAT: {
    id: 'voting.card.why.noSeat',
    defaultMessage: 'You attend this meeting without a seat on the committee.',
  },
  whySEAT_TAKEN: {
    id: 'voting.card.why.seatTaken',
    defaultMessage: 'The member whose seat you hold is here, so they vote for their own seat.',
  },
  whyRECUSED: { id: 'voting.card.why.recused', defaultMessage: 'You declared an interest in it.' },
  castingLead: {
    id: 'voting.card.castingLead',
    defaultMessage:
      'As chair, you give a casting vote. It decides the motion and is minuted; it is not added to the counts.',
  },
  yourCasting: { id: 'voting.card.yourCasting', defaultMessage: 'Your casting vote' },
  castFor: { id: 'voting.card.castFor', defaultMessage: 'For the motion' },
  castAgainst: { id: 'voting.card.castAgainst', defaultMessage: 'Against the motion' },
  castingSubmit: { id: 'voting.card.castingSubmit', defaultMessage: 'Give the casting vote' },
  castingRefused: {
    id: 'voting.card.castingRefused',
    defaultMessage: 'The vote is no longer waiting for a casting vote. The page shows its latest state.',
  },
  castingDone: {
    id: 'voting.card.castingDone',
    defaultMessage: 'Your casting vote is recorded. The result is recorded as the decision.',
  },
  cancelled: {
    id: 'voting.card.cancelled',
    defaultMessage: 'The vote was cancelled; the secretary may open it again.',
  },
  undecided: {
    id: 'voting.card.undecided',
    defaultMessage: 'No decision was recorded. The committee may vote on another motion.',
  },
  confirmLead: { id: 'voting.card.confirmLead', defaultMessage: 'You cannot change your vote.' },
  goBack: { id: 'voting.card.goBack', defaultMessage: 'Go back' },
  readWritten: { id: 'voting.written.read', defaultMessage: 'Read the decision with its answers' },
  writtenTitle: { id: 'voting.written.title', defaultMessage: 'The decision and its answers' },
  whatGoesOn: { id: 'voting.card.whatGoesOn', defaultMessage: 'What goes beside your answer' },
  confirmSecretTitle: { id: 'voting.card.confirmSecretTitle', defaultMessage: 'Confirm your vote' },
  confirmSecretSubmit: { id: 'voting.card.confirmSecretSubmit', defaultMessage: 'Cast vote' },
  presenting: { id: 'voting.card.presenting', defaultMessage: 'Vote from your own device' },
  presentingLine: {
    id: 'voting.card.presentingLine',
    defaultMessage: 'You are presenting, so this screen may be on show to the room.',
  },
  voteHere: { id: 'voting.card.voteHere', defaultMessage: 'Vote here' },
  refusedClosed: {
    id: 'voting.card.refusedClosed',
    defaultMessage: 'The vote has closed. Your vote was not recorded.',
  },
  refusedDeadline: {
    id: 'voting.card.refusedDeadline',
    defaultMessage: 'The deadline has passed. Your vote was not recorded.',
  },
  refusedNotEligible: {
    id: 'voting.card.refusedNotEligible',
    defaultMessage: 'You may not vote on this item now. The card shows why.',
  },
  refusedVoted: { id: 'voting.card.refusedVoted', defaultMessage: 'Your vote was already recorded.' },
  recordedSecret: { id: 'voting.card.recordedSecret', defaultMessage: 'Your vote is recorded.' },
  seatVoted: { id: 'voting.card.seatVoted', defaultMessage: 'The vote for your seat is recorded.' },
  allVoted: { id: 'voting.circ.member.allVoted', defaultMessage: 'You have voted on every item you may vote on.' },
})

export const umv = defineMessages<{
  choiceAria: { choice: string; item: string }
  votedOpen: { choice: string; time: string }
  votedOpenFor: { choice: string; holder: string; time: string }
  votedSecret: { time: string }
  votedSecretFor: { holder: string; time: string }
  recordedFor: { name: string; time: string; how: string; choice: string }
  tiedHead: { for: number; against: number }
  tiedWait: { name: string; role: string }
  confirmTitle: { choice: string }
  confirmSubmit: { choice: string }
  confirmSecretChoice: { choice: string }
  confirmItem: { number: string; title: string }
  recordedChoice: { choice: string }
  recordedOnItem: { item: string }
  castingTitle: { choice: string }
  castingTieLead: { for: number; against: number }
  decisionLine: { outcome: MessageTag }
  toVote: { count: number; when: string }
}>({
  choiceAria: { id: 'voting.card.choiceAria', defaultMessage: 'Vote {choice} on {item}' },
  votedOpen: {
    id: 'voting.card.votedOpen',
    defaultMessage: 'You voted {choice} at {time}. You cannot change your vote.',
  },
  votedOpenFor: {
    id: 'voting.card.votedOpenFor',
    defaultMessage: 'You voted {choice}, for {holder}, at {time}. You cannot change your vote.',
  },
  votedSecret: { id: 'voting.card.votedSecret', defaultMessage: 'You voted at {time}.' },
  votedSecretFor: { id: 'voting.card.votedSecretFor', defaultMessage: 'You voted at {time}, for {holder}.' },
  recordedFor: {
    id: 'voting.card.recordedFor',
    defaultMessage:
      '{name} recorded your vote at {time}, {how, select, SHOW_OF_HANDS {by show of hands} PAPER {on paper} PHONE {by phone} EMAIL {by email} other {in memo}}: {choice}.',
  },
  tiedHead: { id: 'voting.card.tiedHead', defaultMessage: 'The votes are equal: {for} for, {against} against.' },
  tiedWait: {
    id: 'voting.card.tiedWait',
    defaultMessage:
      '{name, select, none {{role, select, VICE_CHAIR {The vice-chair gives} other {The chair gives}}} other {{role, select, VICE_CHAIR {{name}, the vice-chair, gives} other {{name}, the chair, gives}}}} a casting vote. The result shows here when they have.',
  },
  confirmTitle: { id: 'voting.card.confirmTitle', defaultMessage: 'You are voting {choice}' },
  confirmSubmit: { id: 'voting.card.confirmSubmit', defaultMessage: 'Vote {choice}' },
  confirmSecretChoice: { id: 'voting.card.confirmSecretChoice', defaultMessage: 'Your vote: {choice}.' },
  confirmItem: {
    id: 'voting.card.confirmItem',
    defaultMessage: '{number, select, none {{title}.} other {Item {number} — {title}.}}',
  },
  recordedChoice: { id: 'voting.card.recordedChoice', defaultMessage: 'Your vote is recorded: {choice}.' },
  recordedOnItem: { id: 'voting.card.recordedOnItem', defaultMessage: 'Your vote on {item} is recorded.' },
  castingTitle: {
    id: 'voting.card.castingTitle',
    defaultMessage: 'Your casting vote: {choice, select, FOR {for} other {against}} the motion',
  },
  castingTieLead: {
    id: 'voting.card.castingTieLead',
    defaultMessage:
      'The votes are equal, {for} for and {against} against. Your casting vote decides the motion and is minuted. You cannot change it.',
  },
  decisionLine: {
    id: 'voting.card.decisionLine',
    defaultMessage: 'Decision: <outcome></outcome>. Its resolution number is given when the meeting ends.',
  },
  toVote: {
    id: 'voting.circ.member.toVote',
    defaultMessage: 'You have {count, plural, one {# item} other {# items}} to vote on, by {when}.',
  },
})
