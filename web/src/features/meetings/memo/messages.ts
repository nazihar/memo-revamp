import { defineMessages } from 'react-intl'

/**
 * A memo on the agenda of a meeting without a committee (ADR-0086, the memo boards 3 to 6): on the meeting's page, while
 * it runs and in the agenda builder. The `openMeeting` part loads with all three.
 */
export const im = defineMessages({
  memo: { id: 'openMeeting.memo.memo', defaultMessage: 'Memo' },
  aMemo: { id: 'openMeeting.memo.aMemo', defaultMessage: 'A memo' },
  changed: { id: 'openMeeting.memo.changed', defaultMessage: 'Changed' },
  withdrawn: { id: 'openMeeting.memo.withdrawn', defaultMessage: 'Withdrawn' },
  // For someone it is not open to
  waiting: { id: 'openMeeting.memo.waiting', defaultMessage: 'Its papers open for you when its author agrees.' },
  refused: { id: 'openMeeting.memo.refused', defaultMessage: 'Its papers are not open to you.' },
  closedWithdrawn: { id: 'openMeeting.memo.closedWithdrawn', defaultMessage: 'This memo was withdrawn.' },
  // What changed
  papersBelow: { id: 'openMeeting.memo.papersBelow', defaultMessage: 'The papers below are the new ones.' },
  seeChanges: { id: 'openMeeting.memo.seeChanges', defaultMessage: 'See what changed' },
  changesTitle: { id: 'openMeeting.memo.changesTitle', defaultMessage: 'What changed in this memo' },
  newVersion: { id: 'openMeeting.memo.newVersion', defaultMessage: 'New version' },
  added: { id: 'openMeeting.memo.added', defaultMessage: 'Added' },
  same: { id: 'openMeeting.memo.same', defaultMessage: 'Not changed' },
  removedPaper: { id: 'openMeeting.memo.removedPaper', defaultMessage: 'A paper was taken off.' },
  close: { id: 'openMeeting.memo.close', defaultMessage: 'Close' },
  cancel: { id: 'openMeeting.memo.cancel', defaultMessage: 'Cancel' },
  loading: { id: 'openMeeting.memo.loading', defaultMessage: 'Loading…' },
  failed: { id: 'openMeeting.memo.failed', defaultMessage: 'The changes could not be loaded. Try again.' },
  // The organiser
  tell: { id: 'openMeeting.memo.tell', defaultMessage: 'Tell them' },
  told: { id: 'openMeeting.memo.told', defaultMessage: 'They are told.' },
  keep: { id: 'openMeeting.memo.keep', defaultMessage: 'Keep as a plain item' },
  kept: { id: 'openMeeting.memo.kept', defaultMessage: 'It is a plain item now.' },
  remove: { id: 'openMeeting.memo.remove', defaultMessage: 'Remove the item' },
  removed: { id: 'openMeeting.memo.removed', defaultMessage: 'The item is removed.' },
  removeText: {
    id: 'openMeeting.memo.removeText',
    defaultMessage: 'It leaves the agenda. The others see that once you send the changes.',
  },
  onceSent: {
    id: 'openMeeting.memo.onceSent',
    defaultMessage: 'The others can read it as soon as you send the invitation.',
  },
  reminded: { id: 'openMeeting.memo.reminded', defaultMessage: 'The reminder is sent.' },
  remindedToday: { id: 'openMeeting.memo.remindedToday', defaultMessage: 'You reminded them today.' },
  remindThem: { id: 'openMeeting.memo.remindThem', defaultMessage: 'Remind them' },
  notYours: {
    id: 'openMeeting.memo.notYours',
    defaultMessage: 'You can’t read this memo, so its name is not shown. You can take it off the agenda.',
  },
  open: { id: 'openMeeting.memo.open', defaultMessage: 'Open the memo' },
  theMemo: { id: 'openMeeting.memo.theMemo', defaultMessage: 'The memo' },
  papersFrom: { id: 'openMeeting.memo.papersFrom', defaultMessage: 'Papers from the memo' },
  onlyTicked: { id: 'openMeeting.memo.onlyTicked', defaultMessage: 'Only ticked papers go to the meeting.' },
  approvals: {
    id: 'openMeeting.memo.approvals',
    defaultMessage: 'Discussing the memo does not change its approvals.',
  },
  // What was agreed
  show: { id: 'openMeeting.memo.show', defaultMessage: 'Show this on the memo' },
  showHint: {
    id: 'openMeeting.memo.showHint',
    defaultMessage: 'Everyone who can read the memo then sees this text, with the meeting’s title and date.',
  },
  askedSomeone: {
    id: 'openMeeting.memo.askedSomeone',
    defaultMessage: 'The people who may share it have been asked.',
  },
  // Refusals
  REMINDED: { id: 'openMeeting.memo.remindedAlready', defaultMessage: 'You have already reminded them today.' },
  NOBODY_WAITS: { id: 'openMeeting.memo.nobodyWaits', defaultMessage: 'Nobody is waiting for an answer any more.' },
  ALREADY_TOLD: { id: 'openMeeting.memo.alreadyTold', defaultMessage: 'They were already told.' },
  MEMO_WITHDRAWN: { id: 'openMeeting.memo.wasWithdrawn', defaultMessage: 'This memo was withdrawn.' },
  MEMO_NOT_WITHDRAWN: {
    id: 'openMeeting.memo.notWithdrawn',
    defaultMessage: 'The memo is still there. To take it off, remove the item.',
  },
  TITLE_IS_THE_MEMOS: {
    id: 'openMeeting.memo.titleIsTheMemos',
    defaultMessage:
      'Some people here can’t read this memo, and the item still has its subject as the title. Change the title first.',
  },
  MEMO_CLOSED: { id: 'openMeeting.memo.closedToYou', defaultMessage: 'You can’t read this memo.' },
})

export const imv = defineMessages<{
  changedOn: { date: string }
  changedBy: { name: string; date: string; count: number }
  changedOld: { date: string; count: number }
  toldOn: { date: string }
  withdrawnOn: { date: string }
  withdrawnTold: { date: string }
  waitingFor: { names: string }
  cannotRead: { names: string; count: number }
  asked: { name: string }
  noAnswer: { names: string; count: number }
  uncleared: { names: string; count: number }
  remind: { name: string }
  removeTitle: { title: string }
  paperPages: { title: string; count: number }
  guest: { name: string; count: number; authors: string; authorCount: number }
}>({
  changedOn: {
    id: 'openMeeting.memo.v.changedOn',
    defaultMessage: 'This memo was changed on {date}, after the invitation went out.',
  },
  changedBy: {
    id: 'openMeeting.memo.v.changedBy',
    defaultMessage:
      'Changed by {name} on {date}. {count, plural, one {# person was} other {# people were}} invited with the old version.',
  },
  changedOld: {
    id: 'openMeeting.memo.v.changedOld',
    defaultMessage:
      'Changed on {date}. {count, plural, one {# person was} other {# people were}} invited with the old version.',
  },
  toldOn: { id: 'openMeeting.memo.v.toldOn', defaultMessage: 'You told them on {date}.' },
  withdrawnOn: {
    id: 'openMeeting.memo.v.withdrawnOn',
    defaultMessage: 'The author withdrew this memo on {date}. Its papers can no longer be opened from here.',
  },
  withdrawnTold: {
    id: 'openMeeting.memo.v.withdrawnTold',
    defaultMessage: 'The author withdrew this memo on {date}. You were told the same day.',
  },
  waitingFor: { id: 'openMeeting.memo.v.waitingFor', defaultMessage: 'Waiting for {names}' },
  cannotRead: {
    id: 'openMeeting.memo.v.cannotRead',
    defaultMessage:
      '{count, plural, one {{names} can’t read this memo yet.} other {{names} can’t read this memo yet.}}',
  },
  asked: { id: 'openMeeting.memo.v.asked', defaultMessage: '{name}, its author, has been asked.' },
  noAnswer: {
    id: 'openMeeting.memo.v.noAnswer',
    defaultMessage:
      '{count, plural, one {{names} may not read this memo: the answer was no.} other {{names} may not read this memo: the answer was no.}}',
  },
  uncleared: {
    id: 'openMeeting.memo.v.uncleared',
    defaultMessage:
      '{count, plural, one {{names} is not cleared for this memo and does not see it.} other {{names} are not cleared for this memo and do not see it.}}',
  },
  remind: { id: 'openMeeting.memo.v.remind', defaultMessage: 'Remind {name}' },
  removeTitle: { id: 'openMeeting.memo.v.removeTitle', defaultMessage: 'Remove “{title}”?' },
  paperPages: {
    id: 'openMeeting.memo.v.paperPages',
    defaultMessage: '{title}, {count, plural, one {# page} other {# pages}}',
  },
  guest: {
    id: 'openMeeting.memo.v.guest',
    defaultMessage:
      '{name} can’t read {count, plural, one {one memo} other {# memos}} on the agenda. {authorCount, plural, =0 {The people who may share it} other {{authors}}} will be asked, for {name} only.',
  },
})
