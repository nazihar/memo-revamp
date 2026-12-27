import { defineMessages, type MessageDescriptor } from 'react-intl'

/** The messages as plain descriptors: several take values (counts, dates, names and the organisation's terms). */
function plain<T extends Record<string, MessageDescriptor>>(
  messages: T,
): { readonly [K in keyof T]: MessageDescriptor } {
  return messages
}

/**
 * The meeting page's layout as redrawn on 2026-12-17 (the `Meeting` boards: the agenda in section cards, the right
 * column with the reader's declarations, "From this meeting" and "About this meeting"). The `meetingPage` prefix keeps
 * them in the page's own catalogue part.
 */
export const lm = plain(
  defineMessages({
    asideLabel: { id: 'meetingPage.layout.aside', defaultMessage: 'About the meeting' },
    revisionN: { id: 'meetingPage.layout.revisionN', defaultMessage: 'Revision {number, number}' },
    itemCount: {
      id: 'meetingPage.layout.itemCount',
      defaultMessage: '{count, plural, one {# item} other {# items}}',
    },
    span: { id: 'meetingPage.layout.span', defaultMessage: '{from}–{to}' },
    numbered: { id: 'meetingPage.layout.numbered', defaultMessage: '{number} {title}' },
    timeLength: { id: 'meetingPage.layout.timeLength', defaultMessage: '{time} · {length}' },
    revisionOn: { id: 'meetingPage.layout.revisionOn', defaultMessage: 'Revision {number, number}, {date}' },
    eachMarked: { id: 'meetingPage.layout.eachMarked', defaultMessage: 'Each change is marked on its item.' },
    asked: { id: 'meetingPage.layout.asked', defaultMessage: 'The {forum} is asked' },
    restricted: { id: 'meetingPage.layout.restricted', defaultMessage: 'Papers restricted' },
    restrictedHint: {
      id: 'meetingPage.layout.restrictedHint',
      defaultMessage: 'Its papers go only to the members it is cleared for.',
    },
    recused: { id: 'meetingPage.layout.recused', defaultMessage: 'You declared an interest' },
    awaiting: { id: 'meetingPage.layout.awaiting', defaultMessage: 'Waiting for the chair' },
    papersAbove: {
      id: 'meetingPage.layout.papersAbove',
      defaultMessage: '{count, plural, one {A paper above your level} other {# papers above your level}}',
    },
    pages: { id: 'meetingPage.layout.pages', defaultMessage: '{pages, plural, one {# page} other {# pages}}' },
    minutesLength: { id: 'meetingPage.layout.minutesLength', defaultMessage: '{minutes, number} min' },
    consentLead: {
      id: 'meetingPage.layout.consentLead',
      defaultMessage: 'Taken together without discussion. Ask to discuss an item before the meeting if you want to.',
    },
    // What changed on an item or a paper, as a badge
    ADDED: { id: 'meetingPage.layout.badge.added', defaultMessage: 'Added' },
    REMOVED: { id: 'meetingPage.layout.badge.removed', defaultMessage: 'Removed' },
    MOVED: { id: 'meetingPage.layout.badge.moved', defaultMessage: 'Moved' },
    movedFrom: { id: 'meetingPage.layout.badge.movedFrom', defaultMessage: 'Moved from item {number}' },
    RETITLED: { id: 'meetingPage.layout.badge.retitled', defaultMessage: 'Renamed' },
    TIME_CHANGED: { id: 'meetingPage.layout.badge.timeChanged', defaultMessage: 'Time changed' },
    PAPER_ADDED: { id: 'meetingPage.layout.badge.paperAdded', defaultMessage: 'Paper added' },
    PAPER_REPLACED: { id: 'meetingPage.layout.badge.paperReplaced', defaultMessage: 'Paper replaced' },
    PAPER_REMOVED: { id: 'meetingPage.layout.badge.paperRemoved', defaultMessage: 'Paper removed' },
    REPLACED: { id: 'meetingPage.layout.badge.replaced', defaultMessage: 'New version' },
    // The minutes of an earlier meeting and the action taken report, as rows of an item's papers
    yourCopy: { id: 'meetingPage.layout.yourCopy', defaultMessage: 'Your copy' },
    minutesNoted: {
      id: 'meetingPage.layout.minutesNoted',
      defaultMessage: 'Approved by circulation on {date}, for noting. Your copy.',
    },
    minutesDraft: { id: 'meetingPage.layout.minutesDraft', defaultMessage: 'Draft' },
    minutesApproved: { id: 'meetingPage.layout.minutesApproved', defaultMessage: 'Approved' },
    reportRow: { id: 'meetingPage.layout.reportRow', defaultMessage: 'Action taken report' },
    // About this meeting
    aboutCommittee: { id: 'meetingPage.layout.aboutCommittee', defaultMessage: '{Forum}' },
    aboutWhen: { id: 'meetingPage.layout.aboutWhen', defaultMessage: 'When' },
    aboutAgenda: { id: 'meetingPage.layout.aboutAgenda', defaultMessage: 'Agenda' },
    revisionLatest: {
      id: 'meetingPage.layout.revisionLatest',
      defaultMessage: 'Revision {number, number}, the latest',
    },
    revisionEarlier: { id: 'meetingPage.layout.revisionEarlier', defaultMessage: 'Revision {number, number}' },
    publishedOn: { id: 'meetingPage.layout.publishedOn', defaultMessage: 'Published {date}' },
    // From this meeting
    forTitle: { id: 'meetingPage.layout.forTitle', defaultMessage: 'For this meeting' },
    fromTitle: { id: 'meetingPage.layout.fromTitle', defaultMessage: 'From this meeting' },
    rowLastMinutes: { id: 'meetingPage.layout.rowLastMinutes', defaultMessage: 'Minutes of the last meeting' },
    rowMinutes: { id: 'meetingPage.layout.rowMinutes', defaultMessage: 'Minutes' },
    rowDecisions: { id: 'meetingPage.layout.rowDecisions', defaultMessage: 'Decisions' },
    rowActions: { id: 'meetingPage.layout.rowActions', defaultMessage: 'Actions' },
    rowReport: { id: 'meetingPage.layout.rowReport', defaultMessage: 'Action taken report' },
    minutesOf: { id: 'meetingPage.layout.minutesOf', defaultMessage: 'Minutes of {meeting}' },
    minutesLater: { id: 'meetingPage.layout.minutesLater', defaultMessage: 'Written once the meeting is held' },
    minutesNotShared: { id: 'meetingPage.layout.minutesNotShared', defaultMessage: 'Not shared yet' },
    minutesNotSharedHint: {
      id: 'meetingPage.layout.minutesNotSharedHint',
      defaultMessage: 'You can read them when they are sent to you for comments, and once approved.',
    },
    resolutions: {
      id: 'meetingPage.layout.resolutions',
      defaultMessage: '{count, plural, one {# resolution} other {# resolutions}}',
    },
    decisions: {
      id: 'meetingPage.layout.decisions',
      defaultMessage: '{count, plural, =0 {None recorded yet} one {# decision} other {# decisions}}',
    },
    seeDecisions: { id: 'meetingPage.layout.seeDecisions', defaultMessage: 'See every decision' },
    actionsRaised: {
      id: 'meetingPage.layout.actionsRaised',
      defaultMessage: '{count, plural, one {# action raised} other {# actions raised}}',
    },
    actionsNone: { id: 'meetingPage.layout.actionsNone', defaultMessage: 'None raised' },
    actionsDrafts: {
      id: 'meetingPage.layout.actionsDrafts',
      defaultMessage:
        '{count, plural, one {# draft, sent to its owner once the meeting is held} other {# drafts, sent to their owners once the meeting is held}}',
    },
    actionsHint: {
      id: 'meetingPage.layout.actionsHint',
      defaultMessage: 'In the {forum}’s actions, shown for this meeting',
    },
    reportFor: { id: 'meetingPage.layout.reportFor', defaultMessage: 'Action taken report for {meeting}' },
    reportPublished: {
      id: 'meetingPage.layout.reportPublished',
      defaultMessage: 'Published with the agenda on {date}',
    },
  }),
)
