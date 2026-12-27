import { defineMessages, type MessageDescriptor } from 'react-intl'

/** Plain descriptors: some take values, which the typed descriptors would refuse without a type for each. */
function plain<T extends Record<string, MessageDescriptor>>(
  messages: T,
): { readonly [K in keyof T]: MessageDescriptor } {
  return messages
}

/** Actions without a committee (ADR-0087; boards `memo-meeting/actions`): their own part, `openActions`. */
export const om = plain(
  defineMessages({
    // The form.
    newTitle: { id: 'openActions.form.title', defaultMessage: 'New action' },
    fromMemo: { id: 'openActions.form.fromMemo', defaultMessage: 'From memo {memo}' },
    fromMeetingItem: {
      id: 'openActions.form.fromMeetingItem',
      defaultMessage: 'From {meeting}, item {number}, {item}',
    },
    fromMeetingTitle: { id: 'openActions.form.fromMeeting', defaultMessage: 'From {meeting}, {item}' },
    toldHint: {
      id: 'openActions.form.toldHint',
      defaultMessage: 'The owner sees this text, not the papers or the discussion.',
    },
    more: { id: 'openActions.form.more', defaultMessage: 'More: details, people involved, priority, level' },
    levelSource: { id: 'openActions.form.levelSource', defaultMessage: 'The same as where it comes from' },
    send: { id: 'openActions.form.send', defaultMessage: 'Send to the owner' },
    sent: { id: 'openActions.form.sent', defaultMessage: 'Sent to {owner} as action {reference}.' },
    refusedParty: {
      id: 'openActions.form.refusedParty',
      defaultMessage: 'Only the memo’s author, co-authors and approvers can add an action to it.',
    },
    refusedDraft: {
      id: 'openActions.form.refusedDraft',
      defaultMessage: 'Actions can be added once the memo has been submitted.',
    },
    refusedNotStarted: {
      id: 'openActions.form.refusedNotStarted',
      defaultMessage: 'Actions can be added once the meeting has started.',
    },
    refusedInvolved: {
      id: 'openActions.form.refusedInvolved',
      defaultMessage: 'You give this action, so you are already part of it. Take yourself off this list.',
    },

    // The memo page's card.
    cardTitle: { id: 'openActions.card.title', defaultMessage: 'Actions' },
    cardTitleCount: { id: 'openActions.card.titleCount', defaultMessage: 'Actions ({count, number})' },
    add: { id: 'openActions.card.add', defaultMessage: 'Add an action' },
    cardLine: { id: 'openActions.card.line', defaultMessage: '{owner} · due {date}' },
    cardLineFrom: { id: 'openActions.card.lineFrom', defaultMessage: '{owner} · due {date} · from {from}' },

    // The meeting page's count, "1 action, open".
    countOpen: {
      id: 'openActions.count.open',
      defaultMessage: '{count, plural, one {# action, open} other {# actions, all open}}',
    },
    countClosed: {
      id: 'openActions.count.closed',
      defaultMessage: '{count, plural, one {# action, closed} other {# actions, all closed}}',
    },
    countSome: { id: 'openActions.count.some', defaultMessage: '{count, number} actions, {open, number} open' },

    // Where an action comes from.
    whereFrom: { id: 'openActions.from.label', defaultMessage: 'Where from' },
    aMemo: { id: 'openActions.from.memo', defaultMessage: 'A memo' },
    aMeeting: { id: 'openActions.from.meeting', defaultMessage: 'A meeting' },
    memoNamed: { id: 'openActions.from.memoNamed', defaultMessage: 'Memo {reference}' },
    anyMemo: { id: 'openActions.filter.memo', defaultMessage: 'Memos' },
    anyMeeting: { id: 'openActions.filter.meeting', defaultMessage: 'Meetings without a {forum}' },
    givenBy: { id: 'openActions.about.givenBy', defaultMessage: 'Given by' },
    givenVerifies: { id: 'openActions.about.verifies', defaultMessage: 'Verifies it when it is done' },
    givenYourself: { id: 'openActions.about.yourself', defaultMessage: 'Nobody else verifies it' },

    // Where it stands, and the two answers.
    whenDone: { id: 'openActions.stand.whenDone', defaultMessage: 'When you mark it as done, {name} verifies it.' },
    whenDoneOwn: {
      id: 'openActions.stand.whenDoneOwn',
      defaultMessage: 'You gave this action to yourself, so it closes when you mark it as done.',
    },
    markedDone: { id: 'openActions.stand.markedDone', defaultMessage: '{name} marked it as done on {date}' },
    answerNow: {
      id: 'openActions.stand.answerNow',
      defaultMessage: 'Read what was done, then close the action or send it back.',
    },
    waitsFor: { id: 'openActions.stand.waitsFor', defaultMessage: '{name} verifies it.' },
    waitsForHear: {
      id: 'openActions.stand.waitsForHear',
      defaultMessage: '{name} verifies it. You will be told when it is closed.',
    },
    answers: { id: 'openActions.answers.label', defaultMessage: 'Your answer' },
    closeIt: { id: 'openActions.answers.close', defaultMessage: 'Close the action' },
    sendBack: { id: 'openActions.answers.sendBack', defaultMessage: 'Send it back' },
    whatIsMissing: { id: 'openActions.answers.missing', defaultMessage: 'What is missing' },

    // Marking one's own action as done.
    doneAndClose: { id: 'openActions.done.close', defaultMessage: 'Mark as done and close' },
    doneOwnNote: {
      id: 'openActions.done.ownNote',
      defaultMessage: 'You gave this action yourself, so it closes straight away.',
    },
    doneOwnSaid: { id: 'openActions.done.ownSaid', defaultMessage: 'The action is done and closed.' },
    doneSaid: {
      id: 'openActions.done.said',
      defaultMessage: 'Sent to {name} to verify. You will be told when it is closed.',
    },
    entryClosedOwn: {
      id: 'openActions.entry.closedOwn',
      defaultMessage: 'Closed by {name}, who gave the action and owns it. Nobody else checked it.',
    },
  }),
)
