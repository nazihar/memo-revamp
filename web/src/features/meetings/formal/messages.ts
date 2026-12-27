import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Making a meeting without a committee formal (ADR-0088, the memo-meeting board 8): the organiser's two dialogs, the
 * secretary's card on Meetings, and the links between the two meetings. A catalogue part of its own, `formalMeeting`.
 */
export const fm = defineMessages({
  whatChanges: { id: 'formalMeeting.whatChanges', defaultMessage: 'What changes' },
  guestsStay: {
    id: 'formalMeeting.guestsStay',
    defaultMessage: 'The people you invited stay as guests, if their level allows it.',
  },
  chairAgrees: { id: 'formalMeeting.chairAgrees', defaultMessage: 'The chair agrees the agenda.' },
  secretaryRuns: { id: 'formalMeeting.secretaryRuns', defaultMessage: 'The secretary runs the meeting.' },
  goesAlong: { id: 'formalMeeting.goesAlong', defaultMessage: 'What goes along' },
  closedMemo: { id: 'formalMeeting.closedMemo', defaultMessage: 'A memo' },
  closedMemoStays: {
    id: 'formalMeeting.closedMemoStays',
    defaultMessage: 'A memo you can’t open stays behind.',
  },
  secretaryDates: { id: 'formalMeeting.secretaryDates', defaultMessage: 'The secretary sets the date.' },
  word: { id: 'formalMeeting.word', defaultMessage: 'A word to the secretary' },
  optional: { id: 'formalMeeting.optional', defaultMessage: 'Optional' },
  choose: { id: 'formalMeeting.choose', defaultMessage: 'Choose…' },
  ask: { id: 'formalMeeting.ask', defaultMessage: 'Ask the secretary' },
  asked: { id: 'formalMeeting.asked', defaultMessage: 'The secretary is asked. You get a notice with the answer.' },
  takeBack: { id: 'formalMeeting.takeBack', defaultMessage: 'Take it back' },
  takenBack: { id: 'formalMeeting.takenBack', defaultMessage: 'The question is taken back.' },
  // The secretary's card
  from: { id: 'formalMeeting.card.from', defaultMessage: 'From' },
  title: { id: 'formalMeeting.card.title', defaultMessage: 'Title' },
  when: { id: 'formalMeeting.card.when', defaultMessage: 'When' },
  firstMeeting: { id: 'formalMeeting.card.firstMeeting', defaultMessage: 'First meeting' },
  agenda: { id: 'formalMeeting.card.agenda', defaultMessage: 'Agenda' },
  guests: { id: 'formalMeeting.card.guests', defaultMessage: 'Guests' },
  message: { id: 'formalMeeting.card.message', defaultMessage: 'Message' },
  youSetDate: {
    id: 'formalMeeting.card.youSetDate',
    defaultMessage: 'It has been sent out already. If you accept, you set the date of a new meeting and run it.',
  },
  accept: { id: 'formalMeeting.accept', defaultMessage: 'Accept' },
  acceptTitle: { id: 'formalMeeting.accept.title', defaultMessage: 'Set the date' },
  accepted: { id: 'formalMeeting.accepted', defaultMessage: 'Accepted. You run this meeting now.' },
  decline: { id: 'formalMeeting.decline', defaultMessage: 'Decline' },
  declineTitle: { id: 'formalMeeting.decline.title', defaultMessage: 'Decline this meeting?' },
  declineText: {
    id: 'formalMeeting.decline.text',
    defaultMessage: 'The meeting stays as it was. Its organiser reads your reason.',
  },
  reason: { id: 'formalMeeting.decline.reason', defaultMessage: 'Reason' },
  declined: { id: 'formalMeeting.declined', defaultMessage: 'Declined.' },
  // The links between the two meetings
  continuedIn: { id: 'formalMeeting.continuedIn', defaultMessage: 'Continued in' },
  continues: { id: 'formalMeeting.continues', defaultMessage: 'Continues from' },
  aMeeting: { id: 'formalMeeting.aMeeting', defaultMessage: 'A meeting' },
  // Refusals
  ALREADY_ASKED: {
    id: 'formalMeeting.problem.alreadyAsked',
    defaultMessage: 'You have asked already. Take that back first, to ask again.',
  },
  ANSWERED: {
    id: 'formalMeeting.problem.answered',
    defaultMessage: 'This was answered or taken back in the meantime.',
  },
  NOT_ASKED: {
    id: 'formalMeeting.problem.notAsked',
    defaultMessage: 'The secretary answered in the meantime.',
  },
})

/** With the organisation's own words for a committee. */
export const fmt = defineMessages<
  Record<
    | 'make'
    | 'carryOn'
    | 'committee'
    | 'hint'
    | 'loadFailed'
    | 'search'
    | 'searchEmpty'
    | 'made'
    | 'noSecretary'
    | 'limited'
    | 'gone',
    TermValues
  >
>({
  make: { id: 'formalMeeting.t.make', defaultMessage: 'Make it a {forum} meeting' },
  carryOn: { id: 'formalMeeting.t.carryOn', defaultMessage: 'Continue in a {forum} meeting' },
  committee: { id: 'formalMeeting.t.committee', defaultMessage: '{Forum}' },
  hint: { id: 'formalMeeting.t.hint', defaultMessage: 'All {forums} within your level.' },
  loadFailed: { id: 'formalMeeting.t.loadFailed', defaultMessage: 'The {forums} could not be loaded.' },
  search: { id: 'formalMeeting.t.search', defaultMessage: 'Search {forums}' },
  searchEmpty: { id: 'formalMeeting.t.searchEmpty', defaultMessage: 'No {forums} match.' },
  made: { id: 'formalMeeting.t.made', defaultMessage: 'It is a {forum} meeting now, and you run it.' },
  noSecretary: {
    id: 'formalMeeting.t.noSecretary',
    defaultMessage:
      '{forumGender, select, other {This {forum} has no secretary who could take the meeting. Choose another.}}',
  },
  limited: {
    id: 'formalMeeting.t.limited',
    defaultMessage:
      'Items for named people only are also open to the {forum}’s secretary and chair, and to those who manage {forums}.',
  },
  gone: {
    id: 'formalMeeting.t.gone',
    defaultMessage: '{forumGender, select, other {This {forum} cannot be chosen now. Choose another.}}',
  },
})

/** With values. */
export const fmv = defineMessages<{
  nameWithCode: { name: string; code: string }
  members: { count: number }
  level: { level: string }
  papers: { count: number }
  notSubmitted: { title: string }
  withdrawn: { title: string }
  notShared: { title: string }
  alreadyThere: { title: string }
  nobodyLeft: { title: string }
  cardTitle: { committee: string }
  itemsAndPapers: { items: number; papers: number }
  becomes: { label: string }
  becomesOf: { committee: string }
  waiting: { committee: string }
  declinedBy: { committee: string }
}>({
  nameWithCode: { id: 'formalMeeting.v.nameWithCode', defaultMessage: '{name} ({code})' },
  members: {
    id: 'formalMeeting.v.members',
    defaultMessage: '{count, plural, one {The one member is added.} other {The # members are added.}}',
  },
  level: { id: 'formalMeeting.v.level', defaultMessage: 'The classification becomes {level}.' },
  papers: { id: 'formalMeeting.v.papers', defaultMessage: '{count, plural, one {# paper} other {# papers}}' },
  notSubmitted: {
    id: 'formalMeeting.v.notSubmitted',
    defaultMessage: '“{title}” is a memo that was never submitted, so it stays behind. Its author can submit it first.',
  },
  withdrawn: {
    id: 'formalMeeting.v.withdrawn',
    defaultMessage: '“{title}” is a memo that was withdrawn, so it stays behind.',
  },
  notShared: {
    id: 'formalMeeting.v.notShared',
    defaultMessage:
      '“{title}” is not your memo to share, so it stays behind. Its author or an approver can send it themselves.',
  },
  alreadyThere: {
    id: 'formalMeeting.v.alreadyThere',
    defaultMessage: '“{title}” is on another agenda there already, so it stays behind.',
  },
  nobodyLeft: {
    id: 'formalMeeting.v.nobodyLeft',
    defaultMessage: '“{title}” is only for people who can’t come along, so it stays behind.',
  },
  cardTitle: { id: 'formalMeeting.v.cardTitle', defaultMessage: 'A meeting for {committee}' },
  itemsAndPapers: {
    id: 'formalMeeting.v.itemsAndPapers',
    defaultMessage: '{items, plural, one {# item} other {# items}}, {papers, plural, one {# paper} other {# papers}}',
  },
  becomes: { id: 'formalMeeting.v.becomes', defaultMessage: 'If you accept, it becomes {label} and you run it.' },
  becomesOf: {
    id: 'formalMeeting.v.becomesOf',
    defaultMessage: 'If you accept, it becomes a meeting of {committee} and you run it.',
  },
  waiting: { id: 'formalMeeting.v.waiting', defaultMessage: '{committee} is asked to hold this meeting' },
  declinedBy: { id: 'formalMeeting.v.declinedBy', defaultMessage: '{committee} declined to hold this meeting' },
})
