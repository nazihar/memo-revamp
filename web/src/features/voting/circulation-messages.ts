import { defineMessages } from 'react-intl'

/**
 * Circulations (Phase 5 E05 T8 and T9, boards B4 and B5): creating one, its page, circulating, reminding and
 * withdrawing. Under `voting.circ`, in the `voting` catalogue part.
 */
export const cm = defineMessages({
  formCIRCULAR_RESOLUTION: { id: 'voting.circ.form.circular', defaultMessage: 'Circular resolution' },
  formAPPROVAL: { id: 'voting.circ.form.approval', defaultMessage: 'Approval' },
  formWRITTEN_CONSENT: { id: 'voting.circ.form.consent', defaultMessage: 'Written consent' },
  stateDraft: { id: 'voting.circ.state.draft', defaultMessage: 'Draft' },
  stateOut: { id: 'voting.circ.state.out', defaultMessage: 'Out for votes' },
  stateEnded: { id: 'voting.circ.state.ended', defaultMessage: 'Ended' },
  stateWithdrawn: { id: 'voting.circ.state.withdrawn', defaultMessage: 'Withdrawn' },

  // Creating one (board B5's "New circular resolution")
  create: { id: 'voting.circ.create', defaultMessage: 'New circular resolution' },
  createLead: {
    id: 'voting.circ.create.lead',
    defaultMessage: 'A decision taken between meetings: members read the papers and vote by a deadline.',
  },
  form: { id: 'voting.circ.create.form', defaultMessage: 'Form' },
  formHint: {
    id: 'voting.circ.create.formHint',
    defaultMessage:
      'Circular resolution and approval: members vote For, Against or Abstain, carried by the type’s rule between meetings. Written consent: carried only if every eligible member consents. A form the committee’s type does not allow is refused.',
  },
  title: { id: 'voting.circ.create.title', defaultMessage: 'Title' },
  titleHint: {
    id: 'voting.circ.create.titleHint',
    defaultMessage: 'For example “Temporary limit increases before the year end”.',
  },
  deadline: { id: 'voting.circ.deadline', defaultMessage: 'Deadline' },
  at: { id: 'voting.circ.at', defaultMessage: 'At' },
  deadlineHint: {
    id: 'voting.circ.deadline.hint',
    defaultMessage:
      'On the organisation’s clock. From a day to the type’s longest deadline from now. You can change it again when you circulate.',
  },
  deadlineRange: {
    id: 'voting.circ.deadline.range',
    defaultMessage: 'Between a day and the type’s longest deadline from now.',
  },
  classification: { id: 'voting.circ.classification', defaultMessage: 'Classification' },
  classificationHint: {
    id: 'voting.circ.classification.hint',
    defaultMessage: 'Not lower than the committee’s level, and not higher than your own clearance.',
  },
  committeeLevel: { id: 'voting.circ.classification.committee', defaultMessage: 'The committee’s level' },
  createSubmit: { id: 'voting.circ.create.submit', defaultMessage: 'Create the draft' },
  created: {
    id: 'voting.circ.created',
    defaultMessage: 'The draft is created. Add its items, then a motion for each.',
  },
  formNotAllowed: {
    id: 'voting.circ.formNotAllowed',
    defaultMessage: 'This committee’s type does not allow this form.',
  },

  // The page
  circulate: { id: 'voting.circ.circulate', defaultMessage: 'Circulate' },
  agendaBuilder: { id: 'voting.circ.agendaBuilder', defaultMessage: 'Agenda builder' },
  discard: { id: 'voting.circ.discard', defaultMessage: 'Discard the draft' },
  remindNow: { id: 'voting.circ.remindNow', defaultMessage: 'Remind now' },
  withdraw: { id: 'voting.circ.withdraw', defaultMessage: 'Withdraw' },
  withdrawnLine: {
    id: 'voting.circ.withdrawn.line',
    defaultMessage: 'No vote on it is needed. Its votes were cancelled; the members it went to were told.',
  },
  endedLine: {
    id: 'voting.circ.ended.line',
    defaultMessage:
      'The decisions are numbered and sent to their memos, and are noted in the minutes of the next meeting.',
  },
  memberDraft: {
    id: 'voting.circ.memberDraft',
    defaultMessage: 'A draft circulation is seen only by the secretaries. Members see it once it goes out.',
  },
  finalOnce: { id: 'voting.circ.finalOnce', defaultMessage: 'Your vote is final once given. Vote on each item.' },
  beforeTitle: { id: 'voting.circ.before', defaultMessage: 'Before it goes out' },
  noItems: { id: 'voting.circ.before.noItems', defaultMessage: 'No items yet. Add them in the agenda builder.' },
  motionsOk: { id: 'voting.circ.before.motions', defaultMessage: 'Each item for decision has a motion.' },
  quorumChecked: {
    id: 'voting.circ.before.quorum',
    defaultMessage: 'Whether those who may vote would form a quorum is checked when you circulate.',
  },
  reminders: { id: 'voting.circ.reminders', defaultMessage: 'Reminders' },
  remindersAuto: {
    id: 'voting.circ.reminders.auto',
    defaultMessage: 'A reminder goes by itself before the deadline to those who have not voted.',
  },
  notReminded: {
    id: 'voting.circ.reminders.none',
    defaultMessage: 'Nobody has been reminded by hand yet. “Remind now” works at most once an hour.',
  },
  noMotion: { id: 'voting.circ.noMotion', defaultMessage: 'No motion yet.' },
  noMotionLine: {
    id: 'voting.circ.noMotion.line',
    defaultMessage: 'Each item for decision needs a motion before the circulation goes out.',
  },
  prepareMotion: { id: 'voting.circ.prepareMotion', defaultMessage: 'Prepare the motion' },
  editMotion: { id: 'voting.circ.editMotion', defaultMessage: 'Edit the motion' },

  // Circulate
  circulateOut: {
    id: 'voting.circ.circulate.out',
    defaultMessage: 'The items and papers go to the committee. Members are asked to declare any interest first.',
  },
  circulateAsk: {
    id: 'voting.circ.circulate.ask',
    defaultMessage: 'The members who may vote are asked once, by email and in memo, to vote by the deadline.',
  },
  circulateFixed: {
    id: 'voting.circ.circulate.fixed',
    defaultMessage: 'Once it is out, the items and motions cannot change. You can withdraw it.',
  },
  refusedNoMotion: {
    id: 'voting.circ.refused.noMotion',
    defaultMessage: 'An item for decision has no motion. Prepare one, or take the item off.',
  },
  refusedNoItems: { id: 'voting.circ.refused.noItems', defaultMessage: 'Put at least one item on it first.' },
  refusedNotQuorate: {
    id: 'voting.circ.refused.notQuorate',
    defaultMessage: 'Those who may vote on an item would not form a quorum, so it cannot go out.',
  },
  refusedChair: {
    id: 'voting.circ.refused.chair',
    defaultMessage: 'The chair has not agreed the items yet.',
  },
  refusedValidity: {
    id: 'voting.circ.refused.validity',
    defaultMessage: 'A motion is valid only until before the day it goes out. Change the motion.',
  },
  refusedReminded: {
    id: 'voting.circ.refused.reminded',
    defaultMessage: 'You reminded them less than an hour ago. Try again later.',
  },

  // Remind
  remindTitle: { id: 'voting.circ.remind.title', defaultMessage: 'Remind those who have not voted?' },
  remindNobody: { id: 'voting.circ.remind.nobody', defaultMessage: 'Everyone who may vote has voted.' },
  remindSubmit: { id: 'voting.circ.remind.submit', defaultMessage: 'Remind them' },

  // Withdraw
  withdrawLead: {
    id: 'voting.circ.withdraw.lead',
    defaultMessage:
      'Its votes are cancelled and its papers go back to Ready for an agenda. The members it went to are told.',
  },
  discardTitle: { id: 'voting.circ.discard.title', defaultMessage: 'Discard the draft?' },
  discardLead: {
    id: 'voting.circ.discard.lead',
    defaultMessage: 'Its motions are cancelled and its papers go back to Ready for an agenda. Nobody is told.',
  },
  reason: { id: 'voting.circ.reason', defaultMessage: 'Reason' },
  reasonHint: {
    id: 'voting.circ.reason.hint',
    defaultMessage: 'For example “The borrower withdrew the request”. At most 500 characters.',
  },
  keep: { id: 'voting.circ.keep', defaultMessage: 'Keep it' },
  discarded: { id: 'voting.circ.discarded', defaultMessage: 'The draft is discarded.' },
})

/** Words with values. */
export const cmv = defineMessages<{
  closes: { when: string }
  chairAgreed: { name: string; date: string }
  closed: { when: string }
  closesDraft: { when: string }
  withdrawnOn: { when: string; reason: string }
  withdrawnOnNoReason: { when: string }
  endedOn: { when: string }
  itemsLine: { count: number }
  motionMissing: { items: string; count: number }
  reminded: { count: number; time: string }
  mayVote: { count: number }
  actionsFor: { name: string }
  circulateTitle: { name: string }
  circulated: { name: string }
  remindLead: { count: number; names: string }
  remindDone: { count: number }
  withdrawTitle: { name: string }
  withdrawn: { name: string }
  ruleLine: { rule: string }
}>({
  chairAgreed: { id: 'voting.circ.before.chairAgreed', defaultMessage: 'The chair agreed the items: {name}, {date}.' },
  closes: { id: 'voting.circ.closes', defaultMessage: 'Closes {when}' },
  closed: { id: 'voting.circ.closed', defaultMessage: 'Closed {when}' },
  closesDraft: { id: 'voting.circ.closesDraft', defaultMessage: 'Deadline {when}, unless changed when it goes out' },
  withdrawnOn: { id: 'voting.circ.withdrawnOn', defaultMessage: 'Withdrawn on {when}: “{reason}”' },
  withdrawnOnNoReason: { id: 'voting.circ.withdrawnOn.none', defaultMessage: 'Withdrawn on {when}.' },
  endedOn: { id: 'voting.circ.endedOn', defaultMessage: 'Ended on {when}.' },
  itemsLine: {
    id: 'voting.circ.before.items',
    defaultMessage:
      '{count, plural, one {# item} other {# items}}, with their papers. Add or remove items in the agenda builder.',
  },
  motionMissing: {
    id: 'voting.circ.before.motionMissing',
    defaultMessage: '{count, plural, one {Item {items} has no motion yet.} other {Items {items} have no motion yet.}}',
  },
  reminded: {
    id: 'voting.circ.reminded',
    defaultMessage: '{count, plural, one {# person was} other {# people were}} reminded at {time}.',
  },
  mayVote: { id: 'voting.circ.mayVote', defaultMessage: '{count, plural, one {# may vote} other {# may vote}}' },
  actionsFor: { id: 'voting.circ.actionsFor', defaultMessage: 'Actions for {name}' },
  circulateTitle: { id: 'voting.circ.circulate.title', defaultMessage: 'Circulate {name}?' },
  circulated: {
    id: 'voting.circ.circulated',
    defaultMessage: '{name} is out. The members who may vote were asked to vote.',
  },
  remindLead: {
    id: 'voting.circ.remind.lead',
    defaultMessage:
      '{count, plural, one {# person has} other {# people have}} not voted on every item: {names}. Each is sent one reminder, by email and in memo.',
  },
  remindDone: {
    id: 'voting.circ.remind.done',
    defaultMessage:
      '{count, plural, =0 {Nobody needed a reminder.} one {# person was reminded.} other {# people were reminded.}}',
  },
  withdrawTitle: { id: 'voting.circ.withdraw.title', defaultMessage: 'Withdraw {name}?' },
  withdrawn: { id: 'voting.circ.withdrawn', defaultMessage: '{name} is withdrawn. The members were told.' },
  ruleLine: { id: 'voting.circ.ruleLine', defaultMessage: '{rule} A vote is final once given.' },
})
