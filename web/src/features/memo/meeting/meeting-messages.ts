import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/** "Take to a meeting" and "Send to a committee" (memos and meetings together, ADR-0086). */
export const tm = defineMessages({
  action: { id: 'memoMeeting.action', defaultMessage: 'Take to a meeting' },
  actionHint: { id: 'memoMeeting.action.hint', defaultMessage: 'Its approvals carry on' },
  // The dialog (memo board 1)
  takeTitle: { id: 'memoMeeting.take.title', defaultMessage: 'Take this memo to a meeting' },
  where: { id: 'memoMeeting.take.where', defaultMessage: 'Where should it go?' },
  mine: { id: 'memoMeeting.take.mine', defaultMessage: 'A meeting you organise' },
  mineHint: { id: 'memoMeeting.take.mine.hint', defaultMessage: 'It goes on the agenda, for discussion.' },
  mineNone: {
    id: 'memoMeeting.take.mine.none',
    defaultMessage: 'You have no meeting coming up that it could go to.',
  },
  which: { id: 'memoMeeting.take.which', defaultMessage: 'Meeting' },
  new: { id: 'memoMeeting.take.new', defaultMessage: 'A new meeting' },
  newHint: {
    id: 'memoMeeting.take.new.hint',
    defaultMessage: 'Opens “Schedule a meeting” with this memo and its people filled in.',
  },
  add: { id: 'memoMeeting.take.add', defaultMessage: 'Add to the agenda' },
  continue: { id: 'memoMeeting.take.continue', defaultMessage: 'Continue' },
  searchMeetings: { id: 'memoMeeting.take.search', defaultMessage: 'Search meetings' },
  noMeetings: { id: 'memoMeeting.take.searchEmpty', defaultMessage: 'No meetings match.' },
  ALREADY_THERE: {
    id: 'memoMeeting.take.alreadyThere',
    defaultMessage: 'This memo is already on that agenda. Choose another meeting.',
  },
  MEMO_WITHDRAWN: {
    id: 'memoMeeting.take.withdrawn',
    defaultMessage: 'This memo was withdrawn, so it cannot go to a meeting.',
  },
  FROZEN: { id: 'memoMeeting.take.over', defaultMessage: 'That meeting is over. Choose another.' },
  MEMO_NOT_SHARED: {
    id: 'memoMeeting.take.notShared',
    defaultMessage: 'Only the memo’s author, a co-author or an approver can send it there. Ask one of them.',
  },
  // "Shall they see this memo?" (memo board 3)
  shallTitle: { id: 'memoMeeting.shall.title', defaultMessage: 'Shall they see this memo?' },
  allow: { id: 'memoMeeting.shall.allow', defaultMessage: 'Allow' },
  dontAllow: { id: 'memoMeeting.shall.dontAllow', defaultMessage: 'Don’t allow' },
  allowed: { id: 'memoMeeting.shall.allowed', defaultMessage: 'They can read its papers at the meeting.' },
  notAllowed: { id: 'memoMeeting.shall.notAllowed', defaultMessage: 'It stays closed to them.' },
  alreadyAnswered: { id: 'memoMeeting.shall.answered', defaultMessage: 'Someone has already answered.' },
  // The Meetings card (memo board 6)
  meetings: { id: 'memoMeeting.card.title', defaultMessage: 'Meetings' },
  openMeeting: { id: 'memoMeeting.card.open', defaultMessage: 'Open the meeting' },
  agreed: { id: 'memoMeeting.card.agreed', defaultMessage: 'What was agreed' },
  notApproval: { id: 'memoMeeting.card.notApproval', defaultMessage: 'This is not an approval.' },
  message: { id: 'memoMeeting.committee.message', defaultMessage: 'A word to the secretary' },
  purpose: { id: 'memoMeeting.committee.purpose', defaultMessage: 'What for' },
  forDiscussion: { id: 'memoMeeting.committee.discussion', defaultMessage: 'For discussion' },
  forDiscussionHint: { id: 'memoMeeting.committee.discussion.hint', defaultMessage: 'The approvals carry on.' },
  forDecision: { id: 'memoMeeting.committee.decision', defaultMessage: 'For a decision' },
  onlyTheApprover: {
    id: 'memoMeeting.committee.decision.only',
    defaultMessage: 'Only the approver whose turn it is can ask for this.',
  },
  question: { id: 'memoMeeting.committee.question', defaultMessage: 'What should it decide?' },
  next: { id: 'memoMeeting.committee.next', defaultMessage: 'What happens next' },
  nextApproved: {
    id: 'memoMeeting.committee.next.approved',
    defaultMessage: 'Approved: the memo comes back to you, and you still approve it yourself.',
  },
  nextRejected: {
    id: 'memoMeeting.committee.next.rejected',
    defaultMessage: 'Rejected or returned: as when an approver does it.',
  },
  notYourTurn: {
    id: 'memoMeeting.committee.notYourTurn',
    defaultMessage: 'It is no longer your turn. Look at where the memo stands, then try again.',
  },
  choose: { id: 'memoMeeting.choose', defaultMessage: 'Choose…' },
  notSubmitted: {
    id: 'memoMeeting.committee.notSubmitted',
    defaultMessage: 'This memo cannot be sent now. Look at where it stands, then try again.',
  },
})

/** Texts that name the committee in the organisation's words (ADR-0032). */
export const tmt = defineMessages<{
  title: TermValues
  send: TermValues
  askTitle: TermValues
  askLead: TermValues
  ask: TermValues
  askHint: TermValues
  asked: TermValues
  forDecisionHint: TermValues
  typeDecides: TermValues
  lead: TermValues
  committee: TermValues
  hint: TermValues
  sent: TermValues
  alreadyThere: TermValues
  gone: TermValues
  loadFailed: TermValues
  search: TermValues
  searchEmpty: TermValues
  forum: TermValues
  forumHint: TermValues
}>({
  forum: { id: 'memoMeeting.take.committee', defaultMessage: 'A {forum}' },
  forumHint: {
    id: 'memoMeeting.take.committee.hint',
    defaultMessage: 'Its secretary receives the memo and puts it on an agenda.',
  },
  title: { id: 'memoMeeting.committee.title', defaultMessage: 'Send to a {forum}' },
  send: { id: 'memoMeeting.committee.send', defaultMessage: 'Send' },
  askTitle: { id: 'memoMeeting.committee.ask.title', defaultMessage: 'Ask a {forum} to decide' },
  askLead: { id: 'memoMeeting.committee.ask.lead', defaultMessage: 'The memo waits for the {forum}.' },
  ask: { id: 'memoMeeting.committee.ask', defaultMessage: 'Ask the {forum}' },
  askHint: { id: 'memoMeeting.committee.ask.hint', defaultMessage: 'You still decide after the {forum}' },
  asked: {
    id: 'memoMeeting.committee.asked',
    defaultMessage: 'Asked the {forum}. The memo comes back to you after its decision.',
  },
  forDecisionHint: {
    id: 'memoMeeting.committee.decision.hint',
    defaultMessage: 'The memo waits for the {forum}, then comes back to you.',
  },
  typeDecides: {
    id: 'memoMeeting.committee.typeDecides',
    defaultMessage: 'The memo type decides who approves this memo, so a {forum} can only discuss it.',
  },
  lead: {
    id: 'memoMeeting.committee.lead',
    defaultMessage:
      'For discussion: the secretary of the {forum} receives the memo and puts it on an agenda. The approvals carry on.',
  },
  committee: { id: 'memoMeeting.committee.field', defaultMessage: '{Forum}' },
  hint: { id: 'memoMeeting.committee.hint', defaultMessage: 'All {forums} within your level.' },
  sent: { id: 'memoMeeting.committee.sent', defaultMessage: 'Sent to the {forum}.' },
  alreadyThere: {
    id: 'memoMeeting.committee.alreadyThere',
    defaultMessage: '{forumGender, select, other {This {forum} already has the memo.}}',
  },
  gone: {
    id: 'memoMeeting.committee.gone',
    defaultMessage: '{forumGender, select, other {This {forum} cannot be chosen now. Choose another.}}',
  },
  loadFailed: { id: 'memoMeeting.committee.loadFailed', defaultMessage: 'The {forums} could not be loaded.' },
  search: { id: 'memoMeeting.committee.search', defaultMessage: 'Search {forums}' },
  searchEmpty: { id: 'memoMeeting.committee.searchEmpty', defaultMessage: 'No {forums} match.' },
})

/** Texts with values. */
export const tmv = defineMessages<{
  nameWithCode: { name: string; code: string }
  meetingOn: { name: string; date: string }
  carryOn: { count: number }
  added: { name: string }
  wants: { name: string; date: string }
  cannotRead: { count: number }
  wouldRead: { count: number }
  asItem: { date: string; number: string }
  discussedAt: { name: string }
  stillWaiting: { names: string }
  onlyTheApprover: { names: string; count: number }
}>({
  nameWithCode: { id: 'memoMeeting.committee.nameWithCode', defaultMessage: '{name} ({code})' },
  meetingOn: { id: 'memoMeeting.v.meetingOn', defaultMessage: '{name} · {date}' },
  carryOn: {
    id: 'memoMeeting.v.carryOn',
    defaultMessage:
      'The approvals carry on as they are. People at the meeting can read the memo’s {count, plural, one {paper} other {# papers}}, not its notes or history.',
  },
  added: { id: 'memoMeeting.v.added', defaultMessage: 'It is on the agenda of {name}.' },
  wants: { id: 'memoMeeting.v.wants', defaultMessage: '{name} wants to discuss it at a meeting on {date}.' },
  cannotRead: {
    id: 'memoMeeting.v.cannotRead',
    defaultMessage:
      '{count, plural, one {# person there can’t read it today:} other {# people there can’t read it today:}}',
  },
  wouldRead: {
    id: 'memoMeeting.v.wouldRead',
    defaultMessage: 'They would read its {count, plural, one {paper} other {# papers}}, not its notes or history.',
  },
  asItem: { id: 'memoMeeting.v.asItem', defaultMessage: '{date} · on the agenda as item {number}' },
  discussedAt: { id: 'memoMeeting.v.discussedAt', defaultMessage: 'Discussed at {name}' },
  stillWaiting: { id: 'memoMeeting.v.stillWaiting', defaultMessage: 'The memo is still waiting for {names}.' },
  onlyTheApprover: {
    id: 'memoMeeting.committee.decision.onlyNow',
    defaultMessage:
      'Only the approver whose turn it is can ask for this. {count, plural, one {Now that is {names}.} other {Now those are {names}.}}',
  },
})
