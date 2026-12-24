import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The words of the memo's tabs (redesign E05 T17, design §4.3, §4.5 and §12): the attachments, linked memos and history
 * tabs, the tabs' empty texts and the phone rows' summaries. In the `memoPage` catalogue part, except the link kinds,
 * which keep their earlier ids.
 */

/** How this memo relates to the one it links to. */
export const linkKinds = defineMessages({
  REFERS_TO: { id: 'memo.links.kind.refersTo', defaultMessage: 'Refers to' },
  SUPERSEDES: { id: 'memo.links.kind.supersedes', defaultMessage: 'Supersedes' },
  FOLLOWS_UP: { id: 'memo.links.kind.followsUp', defaultMessage: 'Follows up' },
})

export const tm = defineMessages<{
  // Empty tabs (§4.3).
  notesEmpty: NoMessageValues
  attachmentsEmpty: NoMessageValues
  linksEmpty: NoMessageValues
  // Linked memos.
  linkMemo: NoMessageValues
  linkedFromSummary: { reference: string }
  // Attachments.
  attachmentsHint: NoMessageValues
  restricted: NoMessageValues
  addedOn: { date: string }
  versionNumber: { version: number }
  kindPdf: NoMessageValues
  kindWord: NoMessageValues
  kindExcel: NoMessageValues
  kindPowerPoint: NoMessageValues
  kindOpenDocument: NoMessageValues
  kindImage: NoMessageValues
  kindText: NoMessageValues
  kindZip: NoMessageValues
  kindFile: NoMessageValues
  // History.
  history: NoMessageValues
  historyFailed: NoMessageValues
  historyFailedRest: NoMessageValues
  created: NoMessageValues
  reminded: { count: number }
  forName: { name: string }
  toNames: { names: string }
  documentVersion: { version: number }
  round: { round: number }
  // Phone rows (§4.5).
  notesSummary: { count: number }
  notesOverRounds: { count: number; rounds: number }
  filesSummary: { count: number }
  noLinks: NoMessageValues
  submitted: { date: string }
  submittedEnded: { submitted: string; status: string; ended: string }
  ended: { status: string; ended: string }
  returnedOn: { date: string }
}>({
  notesEmpty: { id: 'memoPage.tab.notes.empty', defaultMessage: 'Notes appear here as people work on the memo.' },
  attachmentsEmpty: { id: 'memoPage.tab.attachments.empty', defaultMessage: 'Supporting files appear here.' },
  linksEmpty: {
    id: 'memoPage.tab.links.empty',
    defaultMessage: 'Memos this one refers to, follows up or supersedes appear here, and memos that refer to it.',
  },

  linkMemo: { id: 'memoPage.links.add', defaultMessage: 'Link a memo' },
  linkedFromSummary: { id: 'memoPage.links.fromSummary', defaultMessage: 'Linked from {reference}' },

  attachmentsHint: {
    id: 'memoPage.attachments.hint',
    defaultMessage: 'PDF, images, Word, Excel, PowerPoint, OpenDocument, text or ZIP; up to 50 MB.',
  },
  restricted: { id: 'memoPage.attachments.restricted', defaultMessage: 'Restricted' },
  addedOn: { id: 'memoPage.attachments.added', defaultMessage: 'added {date}' },
  versionNumber: { id: 'memoPage.attachments.version', defaultMessage: 'version {version, number}' },
  kindPdf: { id: 'memoPage.attachments.kind.pdf', defaultMessage: 'PDF' },
  kindWord: { id: 'memoPage.attachments.kind.word', defaultMessage: 'Word' },
  kindExcel: { id: 'memoPage.attachments.kind.excel', defaultMessage: 'Excel' },
  kindPowerPoint: { id: 'memoPage.attachments.kind.powerPoint', defaultMessage: 'PowerPoint' },
  kindOpenDocument: { id: 'memoPage.attachments.kind.openDocument', defaultMessage: 'OpenDocument' },
  kindImage: { id: 'memoPage.attachments.kind.image', defaultMessage: 'Image' },
  kindText: { id: 'memoPage.attachments.kind.text', defaultMessage: 'Text' },
  kindZip: { id: 'memoPage.attachments.kind.zip', defaultMessage: 'ZIP' },
  kindFile: { id: 'memoPage.attachments.kind.file', defaultMessage: 'File' },

  history: { id: 'memoPage.history', defaultMessage: 'History' },
  historyFailed: { id: 'memoPage.history.failed', defaultMessage: 'The history could not be loaded.' },
  historyFailedRest: { id: 'memoPage.history.failed.rest', defaultMessage: 'The rest of the memo is fine.' },
  created: { id: 'memoPage.history.created', defaultMessage: 'Created the draft' },
  reminded: {
    id: 'memoPage.history.reminded',
    defaultMessage: 'Sent a reminder to {count, plural, one {the person} other {the # people}} it waited for',
  },
  forName: { id: 'memoPage.history.for', defaultMessage: 'for {name}' },
  toNames: { id: 'memoPage.history.to', defaultMessage: 'to {names}' },
  documentVersion: { id: 'memoPage.history.document', defaultMessage: 'document version {version, number}' },
  round: { id: 'memoPage.history.round', defaultMessage: 'Round {round, number}' },

  notesSummary: {
    id: 'memoPage.rows.notes',
    defaultMessage: '{count, plural, =0 {No notes yet} one {# note} other {# notes}}',
  },
  notesOverRounds: {
    id: 'memoPage.rows.notesOverRounds',
    defaultMessage:
      '{count, plural, one {# note} other {# notes}} over {rounds, plural, one {# round} other {# rounds}}',
  },
  filesSummary: {
    id: 'memoPage.rows.files',
    defaultMessage: '{count, plural, =0 {No files} one {# file} other {# files}}',
  },
  noLinks: { id: 'memoPage.rows.noLinks', defaultMessage: 'None' },
  submitted: { id: 'memoPage.rows.submitted', defaultMessage: 'Submitted {date}' },
  submittedEnded: {
    id: 'memoPage.rows.submittedEnded',
    defaultMessage:
      'Submitted {submitted} · {status, select, APPROVED {approved} CLOSED {closed} REJECTED {rejected} WITHDRAWN {withdrawn} CANCELLED {cancelled} other {ended}} {ended}',
  },
  ended: {
    id: 'memoPage.rows.ended',
    defaultMessage:
      '{status, select, APPROVED {Approved} CLOSED {Closed} REJECTED {Rejected} WITHDRAWN {Withdrawn} CANCELLED {Cancelled} DISCARDED {Discarded} other {Ended}} {ended}',
  },
  returnedOn: { id: 'memoPage.rows.returned', defaultMessage: 'Returned {date}' },
})
