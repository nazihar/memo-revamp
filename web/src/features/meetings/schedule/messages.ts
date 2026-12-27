import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Texts of "Schedule a meeting" (memo-meeting board 2): one page with or without a committee. The `scheduleMeeting` prefix
 * is its own catalogue part, loaded where the page opens.
 */
export const sm = defineMessages({
  title: { id: 'scheduleMeeting.title', defaultMessage: 'Schedule a meeting' },
  backToMeetings: { id: 'scheduleMeeting.backToMeetings', defaultMessage: 'Back to Meetings' },
  meeting: { id: 'scheduleMeeting.meeting', defaultMessage: 'The meeting' },
  people: { id: 'scheduleMeeting.people', defaultMessage: 'People' },
  whenAndWhere: { id: 'scheduleMeeting.whenAndWhere', defaultMessage: 'When and where' },
  agenda: { id: 'scheduleMeeting.agenda', defaultMessage: 'Agenda' },
  invited: { id: 'scheduleMeeting.invited', defaultMessage: 'People to invite' },
  addAnyone: { id: 'scheduleMeeting.addAnyone', defaultMessage: 'Add anyone' },
  addGuest: { id: 'scheduleMeeting.addGuest', defaultMessage: 'Add a guest' },
  invitedHint: {
    id: 'scheduleMeeting.invitedHint',
    defaultMessage: 'You are the organiser. Only you and the people you invite can see this meeting.',
  },
  memoTitle: {
    id: 'scheduleMeeting.memoTitle',
    defaultMessage:
      'This is the memo’s subject. Everyone you invite sees the title, even before they may read the memo. Change it if the subject is private.',
  },
  nobodyInvited: { id: 'scheduleMeeting.nobodyInvited', defaultMessage: 'Invite at least one person.' },
  tooManyPeople: { id: 'scheduleMeeting.tooManyPeople', defaultMessage: 'At most 100 people.' },
  organiserInvited: {
    id: 'scheduleMeeting.organiserInvited',
    defaultMessage: 'You are the organiser, so you don’t need to invite yourself.',
  },
  addedAutomatically: { id: 'scheduleMeeting.addedAutomatically', defaultMessage: 'added automatically' },
  // The first agenda items
  addItem: { id: 'scheduleMeeting.item.add', defaultMessage: 'Add an item' },
  addMemo: { id: 'scheduleMeeting.item.addMemo', defaultMessage: 'Add a memo' },
  addThis: { id: 'scheduleMeeting.item.addThis', defaultMessage: 'Add' },
  itemTitle: { id: 'scheduleMeeting.item.title', defaultMessage: 'Title of the item' },
  itemPurpose: { id: 'scheduleMeeting.item.purpose', defaultMessage: 'What it is for' },
  agendaHint: { id: 'scheduleMeeting.agendaHint', defaultMessage: 'Optional. You can add papers and times later.' },
  // The buttons
  send: { id: 'scheduleMeeting.send', defaultMessage: 'Send invitation' },
  sent: { id: 'scheduleMeeting.sent', defaultMessage: 'The invitation is on its way.' },
  // A committee's rules
  quorum: { id: 'scheduleMeeting.rules.quorum', defaultMessage: 'Quorum' },
  chairAgrees: { id: 'scheduleMeeting.rules.chairAgrees', defaultMessage: 'The chair agrees it before it goes out' },
  secretarySends: { id: 'scheduleMeeting.rules.secretarySends', defaultMessage: 'The secretary sends it out' },
  decisions: { id: 'scheduleMeeting.rules.decisions', defaultMessage: 'Decisions' },
  votes: { id: 'scheduleMeeting.rules.votes', defaultMessage: 'Votes and numbered resolutions' },
  minutes: { id: 'scheduleMeeting.rules.minutes', defaultMessage: 'Minutes' },
  confirmed: { id: 'scheduleMeeting.rules.confirmed', defaultMessage: 'Confirmed by the chair' },
})

/** With the organisation's own word for a committee. */
export const smt = defineMessages<
  Record<'committee' | 'noCommittee' | 'noCommitteeHint' | 'committeeHint' | 'search' | 'none' | 'rules', TermValues>
>({
  committee: { id: 'scheduleMeeting.committee', defaultMessage: '{Forum}' },
  noCommittee: { id: 'scheduleMeeting.noCommittee', defaultMessage: 'No {forum}' },
  noCommitteeHint: {
    id: 'scheduleMeeting.noCommitteeHint',
    defaultMessage: 'For any meeting that is not a {forum}’s.',
  },
  committeeHint: { id: 'scheduleMeeting.committeeHint', defaultMessage: 'You see the {forums} you are secretary of.' },
  search: { id: 'scheduleMeeting.searchCommittees', defaultMessage: 'Search {forums}' },
  none: { id: 'scheduleMeeting.noneFound', defaultMessage: 'No {forums} found.' },
  rules: {
    id: 'scheduleMeeting.rules',
    defaultMessage: '{forumGender, select, other {Rules of this {forum}}}',
  },
})

export const smv = defineMessages<{
  members: Record<string, string | number>
  notCleared: { names: string }
  unknownPeople: { names: string }
  removeItem: { title: string }
  addNamed: { name: string }
  quorumOf: { needed: number; basis: number; chair: string }
  quorumOfSeats: { needed: number; basis: number; chair: string }
}>({
  members: {
    id: 'scheduleMeeting.members',
    defaultMessage: '{count, plural, one {# member of the {forum}} other {# members of the {forum}}}',
  },
  notCleared: {
    id: 'scheduleMeeting.notCleared',
    defaultMessage: 'Not cleared for the meeting’s classification: {names}.',
  },
  unknownPeople: { id: 'scheduleMeeting.unknownPeople', defaultMessage: 'No longer an active user: {names}.' },
  addNamed: { id: 'scheduleMeeting.item.addNamed', defaultMessage: 'Add {name}' },
  removeItem: { id: 'scheduleMeeting.item.remove', defaultMessage: 'Remove {title}' },
  quorumOf: {
    id: 'scheduleMeeting.rules.quorumOf',
    defaultMessage:
      '{chair, select, yes {{needed} of {basis, plural, one {# member} other {# members}}, with the chair} other {{needed} of {basis, plural, one {# member} other {# members}}}}',
  },
  quorumOfSeats: {
    id: 'scheduleMeeting.rules.quorumOfSeats',
    defaultMessage:
      '{chair, select, yes {{needed} of {basis, plural, one {# seat} other {# seats}}, with the chair} other {{needed} of {basis, plural, one {# seat} other {# seats}}}}',
  },
})
