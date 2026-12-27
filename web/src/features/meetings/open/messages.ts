import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Texts of the page of a meeting without a committee (ADR-0085, the memo-meeting boards 4 to 7): its organiser's steps and
 * the people invited, "Will you attend?", what was agreed, and handing the meeting over. The `openMeeting` prefix is its
 * own catalogue part, loaded on `/meetings` pages only.
 */
export const om = defineMessages({
  byYou: { id: 'openMeeting.byYou', defaultMessage: 'Organised by you' },
  back: { id: 'openMeeting.back', defaultMessage: 'Back to Meetings' },
  // The organiser's steps
  editAgenda: { id: 'openMeeting.step.editAgenda', defaultMessage: 'Edit the agenda' },
  send: { id: 'openMeeting.step.send', defaultMessage: 'Send invitation' },
  sent: { id: 'openMeeting.step.sent', defaultMessage: 'The invitation is on its way.' },
  start: { id: 'openMeeting.step.start', defaultMessage: 'Start the meeting' },
  end: { id: 'openMeeting.step.end', defaultMessage: 'End the meeting' },
  handOver: { id: 'openMeeting.step.handOver', defaultMessage: 'Hand the meeting over' },
  editAgreed: { id: 'openMeeting.step.editAgreed', defaultMessage: 'Edit what was agreed' },
  editShort: { id: 'openMeeting.step.editShort', defaultMessage: 'Edit' },
  doneEditing: { id: 'openMeeting.step.doneEditing', defaultMessage: 'Done' },
  NOBODY_INVITED: {
    id: 'openMeeting.problem.nobodyInvited',
    defaultMessage: 'Invite at least one person first, under People.',
  },
  // Where it stands
  draftTitle: { id: 'openMeeting.stands.draft', defaultMessage: 'A draft: only you see it' },
  draftLine: {
    id: 'openMeeting.stands.draftLine',
    defaultMessage: 'Invite the people and prepare the agenda, then send the invitation.',
  },
  sending: { id: 'openMeeting.stands.sending', defaultMessage: 'The invitation is being sent' },
  everyoneReplied: { id: 'openMeeting.stands.everyoneReplied', defaultMessage: 'Everyone has replied.' },
  remind: { id: 'openMeeting.remind', defaultMessage: 'Send a reminder' },
  cancelled: { id: 'openMeeting.stands.cancelled', defaultMessage: 'Cancelled' },
  onlyYou: { id: 'openMeeting.stands.onlyYou', defaultMessage: 'Only you see what you write here, for now' },
  onlyYouLine: {
    id: 'openMeeting.stands.onlyYouLine',
    defaultMessage: 'The people invited see it when you share it after the meeting.',
  },
  running: { id: 'openMeeting.stands.running', defaultMessage: 'The meeting is in progress' },
  shareTitle: { id: 'openMeeting.share.title', defaultMessage: 'Read it through, then share it' },
  share: { id: 'openMeeting.share.action', defaultMessage: 'Share what was agreed' },
  shared: { id: 'openMeeting.share.done', defaultMessage: 'What was agreed is shared.' },
  notShared: { id: 'openMeeting.share.notYet', defaultMessage: 'What was agreed has not been shared yet.' },
  youShared: { id: 'openMeeting.share.byYou', defaultMessage: 'You shared what was agreed.' },
  NOTHING_AGREED: {
    id: 'openMeeting.problem.nothingAgreed',
    defaultMessage: 'Write what was agreed on at least one item first.',
  },
  // Will you attend?
  willYouAttend: { id: 'openMeeting.reply.title', defaultMessage: 'Will you attend?' },
  moved: { id: 'openMeeting.reply.moved', defaultMessage: 'The meeting moved: will you still attend?' },
  attend: { id: 'openMeeting.reply.attend', defaultMessage: 'Attend' },
  attendInPerson: { id: 'openMeeting.reply.attendInPerson', defaultMessage: 'Attend in person' },
  attendOnline: { id: 'openMeeting.reply.attendOnline', defaultMessage: 'Attend online' },
  cannotAttend: { id: 'openMeeting.reply.cannotAttend', defaultMessage: 'Can’t attend' },
  youAttend: { id: 'openMeeting.reply.youAttend', defaultMessage: 'You are attending' },
  youAttendInPerson: { id: 'openMeeting.reply.youAttendInPerson', defaultMessage: 'You are attending in person' },
  youAttendOnline: { id: 'openMeeting.reply.youAttendOnline', defaultMessage: 'You are attending online' },
  youCannot: { id: 'openMeeting.reply.youCannot', defaultMessage: 'You said you can’t attend' },
  canChange: {
    id: 'openMeeting.reply.canChange',
    defaultMessage: 'You can change your answer until the meeting starts.',
  },
  change: { id: 'openMeeting.reply.change', defaultMessage: 'Change my answer' },
  // The agenda
  agenda: { id: 'openMeeting.agenda', defaultMessage: 'Agenda' },
  agendaDraft: {
    id: 'openMeeting.agenda.draft',
    defaultMessage: 'The agenda goes out with the invitation. Until then only you see it.',
  },
  agendaAndAgreed: { id: 'openMeeting.agenda.andAgreed', defaultMessage: 'Agenda and what was agreed' },
  // People
  invite: { id: 'openMeeting.people.invite', defaultMessage: 'Invite someone' },
  inviteSubmit: { id: 'openMeeting.people.inviteSubmit', defaultMessage: 'Invite' },
  inviteText: {
    id: 'openMeeting.people.inviteText',
    defaultMessage: 'They see this meeting, its agenda and its papers.',
  },
  inviteSends: {
    id: 'openMeeting.people.inviteSends',
    defaultMessage: 'They get the invitation at once, and see this meeting, its agenda and its papers.',
  },
  person: { id: 'openMeeting.people.person', defaultMessage: 'Person' },
  invited: { id: 'openMeeting.people.invited', defaultMessage: 'Invited.' },
  remove: { id: 'openMeeting.people.remove', defaultMessage: 'Remove' },
  removeText: {
    id: 'openMeeting.people.removeText',
    defaultMessage: 'They will no longer see this meeting. The record that they were invited is kept.',
  },
  removed: { id: 'openMeeting.people.removed', defaultMessage: 'Removed.' },
  organiser: { id: 'openMeeting.people.organiser', defaultMessage: 'Organiser' },
  attending: { id: 'openMeeting.people.attending', defaultMessage: 'Attending' },
  attendingOnline: { id: 'openMeeting.people.attendingOnline', defaultMessage: 'Attending online' },
  notAttending: { id: 'openMeeting.people.notAttending', defaultMessage: 'Can’t attend' },
  notReplied: { id: 'openMeeting.people.notReplied', defaultMessage: 'Has not replied' },
  youNotReplied: { id: 'openMeeting.people.youNotReplied', defaultMessage: 'You have not replied' },
  notInvited: { id: 'openMeeting.people.notInvited', defaultMessage: 'Invitation not sent yet' },
  // About
  whoSees: { id: 'openMeeting.about.whoSees', defaultMessage: 'Who can see it' },
  whoSeesValue: {
    id: 'openMeeting.about.whoSeesValue',
    defaultMessage: 'The organiser and the people invited',
  },
  // During the meeting
  items: { id: 'openMeeting.items', defaultMessage: 'Items' },
  written: { id: 'openMeeting.items.written', defaultMessage: 'Written' },
  noItems: { id: 'openMeeting.items.none', defaultMessage: 'Nothing is on the agenda yet.' },
  addItem: { id: 'openMeeting.items.add', defaultMessage: 'Add item' },
  addItemText: {
    id: 'openMeeting.items.addText',
    defaultMessage: 'It goes to the end of the agenda. The people invited see it.',
  },
  itemTitle: { id: 'openMeeting.items.title', defaultMessage: 'Title' },
  itemAdded: { id: 'openMeeting.items.added', defaultMessage: 'Item added.' },
  previous: { id: 'openMeeting.items.previous', defaultMessage: 'Previous' },
  next: { id: 'openMeeting.items.next', defaultMessage: 'Next item' },
  // What was agreed
  actions: { id: 'openMeeting.from.actions', defaultMessage: 'Actions' },
  agreed: { id: 'openMeeting.agreed', defaultMessage: 'What was agreed' },
  agreedShort: { id: 'openMeeting.agreed.short', defaultMessage: 'Agreed' },
  agreedHint: {
    id: 'openMeeting.agreed.hint',
    defaultMessage: 'Leave it empty if nothing was agreed. It saves by itself.',
  },
  agreedHintPhone: { id: 'openMeeting.agreed.hintPhone', defaultMessage: 'Only you see this until you share it.' },
  nothingRecorded: { id: 'openMeeting.agreed.nothing', defaultMessage: 'Nothing was recorded for this item.' },
  correct: { id: 'openMeeting.agreed.correct', defaultMessage: 'Save the correction' },
  correctHint: {
    id: 'openMeeting.agreed.correctHint',
    defaultMessage: 'The people invited see the new wording. The earlier one stays readable.',
  },
  seeEarlier: { id: 'openMeeting.agreed.seeEarlier', defaultMessage: 'See the earlier wording' },
  earlierTitle: { id: 'openMeeting.agreed.earlierTitle', defaultMessage: 'Earlier wording' },
  earlierNothing: { id: 'openMeeting.agreed.earlierNothing', defaultMessage: 'Nothing was recorded.' },
  close: { id: 'openMeeting.close', defaultMessage: 'Close' },
  saved: { id: 'openMeeting.saved', defaultMessage: 'Saved.' },
  fromMeeting: { id: 'openMeeting.from', defaultMessage: 'From this meeting' },
  // Hand over
  newOrganiser: { id: 'openMeeting.handOver.new', defaultMessage: 'New organiser' },
  newOrganiserHint: {
    id: 'openMeeting.handOver.hint',
    defaultMessage: 'Someone already invited. To choose someone else, invite them first.',
  },
  handOverSubmit: { id: 'openMeeting.handOver.submit', defaultMessage: 'Hand over' },
  handedOver: { id: 'openMeeting.handOver.done', defaultMessage: 'The meeting is handed over.' },
  handOverNobody: {
    id: 'openMeeting.handOver.nobody',
    defaultMessage: 'Nobody is invited to this meeting yet. Invite the new organiser first.',
  },
  searchPeople: { id: 'openMeeting.handOver.search', defaultMessage: 'Search the people invited' },
  noPeople: { id: 'openMeeting.handOver.none', defaultMessage: 'Nobody found.' },
  NOT_POSSIBLE: {
    id: 'openMeeting.problem.notPossible',
    defaultMessage: 'This person can’t organise this meeting. Choose someone else.',
  },
  PAPER_NOT_READABLE: {
    id: 'openMeeting.problem.paperNotReadable',
    defaultMessage:
      'The invitation can’t go out yet: a paper cannot be shown as a PDF. Save the meeting as a draft, then take that paper off its agenda.',
  },
  MEMO_WITHDRAWN: {
    id: 'openMeeting.problem.memoWithdrawn',
    defaultMessage: 'This memo was withdrawn: it cannot go on an agenda.',
  },
  NOT_INVITED: { id: 'openMeeting.problem.notInvited', defaultMessage: 'Choose someone invited to this meeting.' },
  conflict: {
    id: 'openMeeting.problem.conflict',
    defaultMessage: 'This text was changed somewhere else. Reload the page to see it before you change it.',
  },
  failed: { id: 'openMeeting.problem.failed', defaultMessage: 'That did not work. Try again.' },
})

/** Messages with values. */
export const omv = defineMessages<{
  organisedBy: { name: string }
  sentOn: { date: string }
  attending: { count: number }
  notReplied: { count: number; names: string }
  reminded: { count: number }
  reason: { reason: string }
  invitedBy: { name: string; date: string }
  invitedByOnly: { name: string }
  shareLine: { count: number }
  heldOn: { date: string }
  sharedBy: { name: string; date: string }
  people: { count: number }
  actionsFor: { name: string }
  removeTitle: { name: string }
  numbered: { number: string; title: string }
  minutes: { minutes: number }
  papers: { count: number }
  itemOf: { number: number; count: number }
  addedNote: { title: string }
  corrected: { name: string; date: string }
  agreedCount: { agreed: number; count: number }
  handOverNote: { name: string }
  meetingOn: { name: string; date: string }
  wordingBy: { name: string; date: string }
}>({
  organisedBy: { id: 'openMeeting.v.organisedBy', defaultMessage: 'Organised by {name}' },
  sentOn: { id: 'openMeeting.v.sentOn', defaultMessage: 'Invitation sent on {date}' },
  attending: {
    id: 'openMeeting.v.attending',
    defaultMessage:
      '{count, plural, =0 {Nobody has said yes yet.} one {# person is attending.} other {# people are attending.}}',
  },
  notReplied: {
    id: 'openMeeting.v.notReplied',
    defaultMessage: '{count, plural, one {{names} has not replied.} other {{names} have not replied.}}',
  },
  reminded: {
    id: 'openMeeting.v.reminded',
    defaultMessage: 'Reminder sent to {count, plural, one {# person} other {# people}}.',
  },
  reason: { id: 'openMeeting.v.reason', defaultMessage: 'Reason: {reason}' },
  invitedBy: { id: 'openMeeting.v.invitedBy', defaultMessage: '{name} invited you on {date}.' },
  invitedByOnly: { id: 'openMeeting.v.invitedByOnly', defaultMessage: '{name} invited you.' },
  shareLine: {
    id: 'openMeeting.v.shareLine',
    defaultMessage:
      '{count, plural, one {# person gets} other {# people get}} a notice with a link. The text itself is not in the email.',
  },
  heldOn: { id: 'openMeeting.v.heldOn', defaultMessage: 'Held on {date}' },
  sharedBy: { id: 'openMeeting.v.sharedBy', defaultMessage: '{name} shared what was agreed on {date}.' },
  people: { id: 'openMeeting.v.people', defaultMessage: 'People ({count, number})' },
  actionsFor: { id: 'openMeeting.v.actionsFor', defaultMessage: 'Actions for {name}' },
  removeTitle: { id: 'openMeeting.v.removeTitle', defaultMessage: 'Remove {name} from the meeting?' },
  numbered: { id: 'openMeeting.v.numbered', defaultMessage: '{number}. {title}' },
  minutes: { id: 'openMeeting.v.minutes', defaultMessage: '{minutes, number} min' },
  papers: { id: 'openMeeting.v.papers', defaultMessage: '{count, plural, one {# paper} other {# papers}}' },
  itemOf: { id: 'openMeeting.v.itemOf', defaultMessage: 'Item {number, number} of {count, number}' },
  addedNote: { id: 'openMeeting.v.addedNote', defaultMessage: 'Added at the meeting: {title}' },
  corrected: { id: 'openMeeting.v.corrected', defaultMessage: 'Corrected by {name} on {date}.' },
  agreedCount: {
    id: 'openMeeting.v.agreedCount',
    defaultMessage: '{agreed, number} of {count, plural, one {# item} other {# items}}',
  },
  handOverNote: {
    id: 'openMeeting.v.handOverNote',
    defaultMessage:
      '{name} is told, and can edit the meeting straight away. You stay invited, and you can’t take it back yourself.',
  },
  meetingOn: { id: 'openMeeting.v.meetingOn', defaultMessage: '{name} · {date}' },
  wordingBy: { id: 'openMeeting.v.wordingBy', defaultMessage: '{name}, {date}' },
})

/** With the organisation's own word for a committee. */
export const omt = defineMessages<Record<'noCommittee', TermValues>>({
  noCommittee: { id: 'openMeeting.noCommittee', defaultMessage: 'No {forum}' },
})
