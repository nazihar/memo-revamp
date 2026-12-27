import { defineMessages } from 'react-intl'

/*
 * The words of the initiator's page while the memo is in review (the `Sent` board, 2026-12-13): the status line, the
 * progress timeline and the memo menu's Recall and Withdraw. The `memoPage` catalogue part, which loads under `/memos`.
 */

export const prm = defineMessages({
  whereItIs: { id: 'memoPage.progress.whereItIs', defaultMessage: 'Where it is now' },
  progress: { id: 'memoPage.progress.title', defaultMessage: 'Progress' },
  stepsLabel: { id: 'memoPage.progress.steps', defaultMessage: 'Steps of this round' },
  anyOne: { id: 'memoPage.progress.anyOne', defaultMessage: 'any one of them' },
  allOfThem: { id: 'memoPage.progress.allOfThem', defaultMessage: 'all of them' },
  newMark: { id: 'memoPage.progress.new', defaultMessage: 'New' },
  remind: { id: 'memoPage.progress.remind', defaultMessage: 'Send a reminder' },
  reminded: { id: 'memoPage.progress.remind.done', defaultMessage: 'Reminder sent.' },
  nobodyActed: { id: 'memoPage.progress.nobodyActed', defaultMessage: 'Nobody has acted yet' },
  openAgenda: { id: 'memoPage.progress.openAgenda', defaultMessage: 'Open the meeting' },
  awaitingMeeting: { id: 'memoPage.progress.awaitingMeeting', defaultMessage: 'Waiting to be placed on a meeting' },
  notOnAgenda: {
    id: 'memoPage.progress.committee.notOnAgenda',
    defaultMessage: 'It has not been put on an agenda yet.',
  },
  noHolder: { id: 'memoPage.progress.noHolder', defaultMessage: 'Waiting for the next approver' },
  recallMenuHint: {
    id: 'memoPage.progress.recall.hint',
    defaultMessage: 'Nobody has acted yet. It comes back to you to change.',
  },
  recallNotNow: {
    id: 'memoPage.progress.recall.notNow',
    defaultMessage: 'Not now: approvers have acted in this round.',
  },
  withdrawMenuHint: { id: 'memoPage.progress.withdraw.hint', defaultMessage: 'Ends the approval for good.' },
  peopleNote: {
    id: 'memoPage.progress.peopleNote',
    defaultMessage: 'Each approver can read it once it reaches them. Copies can change if it comes back to you.',
  },
})

export const prmv = defineMessages<{
  withPerson: { name: string; position: string }
  withPeople: { names: string }
  stepOf: { n: number; m: number }
  roundStep: { round: number; n: number; m: number }
  since: { time: string }
  waitingForYouSince: { time: string }
  meetingOn: { time: string }
  newSinceVisit: { count: number }
  youSubmitted: { again: 'yes' | 'no' }
  theySubmitted: { name: string; again: 'yes' | 'no' }
  roundTitle: { round: number }
  returnedBy: { name: string; date: string }
  recalledOn: { date: string }
  waitingFor: { committee: string }
  askedForDecision: { name: string; date: string }
  onAgendaOf: { date: string }
  you: { name: string }
  remindedBy: { name: string; time: string }
}>({
  withPerson: { id: 'memoPage.progress.withPerson', defaultMessage: 'With {name}, {position}' },
  withPeople: { id: 'memoPage.progress.withPeople', defaultMessage: 'With {names}' },
  stepOf: { id: 'memoPage.progress.stepOf', defaultMessage: 'Step {n} of {m}' },
  roundStep: { id: 'memoPage.progress.roundStep', defaultMessage: 'Round {round} · step {n} of {m}' },
  since: { id: 'memoPage.progress.since', defaultMessage: 'has it since {time}' },
  waitingForYouSince: { id: 'memoPage.progress.waitingForYouSince', defaultMessage: 'Waiting for you since {time}' },
  meetingOn: { id: 'memoPage.progress.meetingOn', defaultMessage: 'Meeting on {time}' },
  newSinceVisit: {
    id: 'memoPage.progress.newSinceVisit',
    defaultMessage: '{count, plural, one {# new since your last visit} other {# new since your last visit}}',
  },
  youSubmitted: {
    id: 'memoPage.progress.youSubmitted',
    defaultMessage: '{again, select, yes {You resubmitted it} other {You submitted it}}',
  },
  theySubmitted: {
    id: 'memoPage.progress.theySubmitted',
    defaultMessage: '{again, select, yes {{name} resubmitted it} other {{name} submitted it}}',
  },
  roundTitle: { id: 'memoPage.progress.round', defaultMessage: 'Round {round}' },
  returnedBy: { id: 'memoPage.progress.returnedBy', defaultMessage: 'Returned by {name} · {date}' },
  waitingFor: { id: 'memoPage.progress.committee.waitingFor', defaultMessage: 'Waiting for the {committee}' },
  askedForDecision: {
    id: 'memoPage.progress.committee.asked',
    defaultMessage: '{name} asked for its decision on {date}.',
  },
  onAgendaOf: { id: 'memoPage.progress.committee.onAgenda', defaultMessage: 'It is on the agenda of {date}.' },
  recalledOn: { id: 'memoPage.progress.recalledOn', defaultMessage: 'Recalled · {date}' },
  remindedBy: { id: 'memoPage.progress.remind.sentBy', defaultMessage: 'Reminder sent by {name} · {time}' },
  you: { id: 'memoPage.progress.you', defaultMessage: '{name} (you)' },
})
