import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * The agenda builder's words for a meeting without a committee (memo-meeting board 3, ADR-0085): two steps, the people
 * invited instead of members, and no chair or secretary.
 */
export const bo = defineMessages({
  byYou: { id: 'agendaBuilder.open.byYou', defaultMessage: 'Organised by you' },
  items: { id: 'agendaBuilder.open.items', defaultMessage: 'Items' },
  send: { id: 'agendaBuilder.open.send', defaultMessage: 'Send invitation' },
  sendLower: { id: 'agendaBuilder.open.sendLower', defaultMessage: 'send the invitation' },
  sent: { id: 'agendaBuilder.open.sent', defaultMessage: 'Invitation sent' },
  sentLower: { id: 'agendaBuilder.open.sentLower', defaultMessage: 'invitation sent' },
  sentDone: { id: 'agendaBuilder.open.sentDone', defaultMessage: 'The invitation is on its way.' },
  sendChanges: { id: 'agendaBuilder.open.sendChanges', defaultMessage: 'Send the changes' },
  changesSent: { id: 'agendaBuilder.open.changesSent', defaultMessage: 'The changes are sent.' },
  someChanges: {
    id: 'agendaBuilder.open.someChanges',
    defaultMessage: 'The people invited don’t see your latest changes yet',
  },
  inviteFirst: {
    id: 'agendaBuilder.open.inviteFirst',
    defaultMessage: 'Invite at least one person first, on the meeting’s page.',
  },
  talkAbout: { id: 'agendaBuilder.open.talkAbout', defaultMessage: 'What to talk about' },
  uploadHint: {
    id: 'agendaBuilder.open.uploadHint',
    defaultMessage: 'PDF, Word, Excel, PowerPoint or an image, up to 50 MB. The people invited read it as a PDF.',
  },
  titleOrMemo: { id: 'agendaBuilder.open.titleOrMemo', defaultMessage: 'Type a title, or find a memo' },
  addSomeone: { id: 'agendaBuilder.open.addSomeone', defaultMessage: 'Someone at the meeting' },
  changesLead: {
    id: 'agendaBuilder.open.changesLead',
    defaultMessage: 'Until then the people invited read the agenda you sent last.',
  },
  changes: { id: 'agendaBuilder.open.changes', defaultMessage: 'What changed since you last sent it' },
  note: { id: 'agendaBuilder.open.note', defaultMessage: 'Note to the people invited' },
  notify: { id: 'agendaBuilder.open.notify', defaultMessage: 'Tell the people invited' },
})

export const bov = defineMessages<{
  noCommittee: TermValues
  unseen: { count: number }
  to: { count: number }
  sentOn: { when: string }
  memoFound: { number: string; status: string }
}>({
  noCommittee: { id: 'agendaBuilder.open.noCommittee', defaultMessage: 'No {forum}' },
  unseen: {
    id: 'agendaBuilder.open.unseen',
    defaultMessage: 'The people invited don’t see {count, plural, one {# change} other {# changes}} yet',
  },
  to: {
    id: 'agendaBuilder.open.to',
    defaultMessage: '{count, plural, one {To # person, with the agenda} other {To # people, with the agenda}}',
  },
  sentOn: {
    id: 'agendaBuilder.open.sentOn',
    defaultMessage: 'On {when}. The people invited see the agenda as it is here.',
  },
  memoFound: { id: 'agendaBuilder.open.memoFound', defaultMessage: 'Memo {number} · {status}' },
})
