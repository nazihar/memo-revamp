import { defineMessages, type IntlShape } from 'react-intl'

/**
 * The reader's book viewer (Phase 5 E03 T5, boards B2 and B5), in the `docViewer` catalogue part (the meeting pages):
 * the bar's versions, the panels, the policy in plain words, the newer and earlier version notices and the states.
 * Words the app already had are reused from `docViewer.*` and `meetingPage.book.*`.
 */
export const bv = defineMessages({
  versionsMenu: { id: 'docViewer.book.versions', defaultMessage: 'Versions of your book' },
  whatChanged: { id: 'docViewer.book.whatChanged', defaultMessage: 'What changed' },
  about: { id: 'docViewer.book.about', defaultMessage: 'About this copy' },
  more: { id: 'docViewer.book.more', defaultMessage: 'More' },
  bar: { id: 'docViewer.book.bar', defaultMessage: 'Reading and marking' },
  versionsRow: { id: 'docViewer.book.versionsRow', defaultMessage: 'Versions' },
  changedPages: {
    id: 'docViewer.book.changedPages',
    defaultMessage: 'Changed pages carry “New in this version” or “Changed in this version” at the top.',
  },
  firstVersion: { id: 'docViewer.book.firstVersion', defaultMessage: 'This is your first version of the book.' },
  factVersion: { id: 'docViewer.book.fact.version', defaultMessage: 'Version' },
  factPages: { id: 'docViewer.book.fact.pages', defaultMessage: 'Pages' },
  factIssued: { id: 'docViewer.book.fact.issued', defaultMessage: 'Issued' },
  factCode: { id: 'docViewer.book.fact.code', defaultMessage: 'Copy code' },
  allows: { id: 'docViewer.book.allows', defaultMessage: 'What this copy allows' },
  noStop: { id: 'docViewer.book.noStop', defaultMessage: 'No setting can stop screenshots or photos.' },
  openRecorded: { id: 'docViewer.book.openRecorded', defaultMessage: 'Opening your copy is recorded.' },
  earlierAllowed: {
    id: 'docViewer.book.earlierAllowed',
    defaultMessage: 'Earlier versions can be read and searched here, not printed or downloaded.',
  },
  noPapersMark: { id: 'docViewer.book.noPapersMark', defaultMessage: 'No papers' },
  newerKeeps: { id: 'docViewer.book.newer.keeps', defaultMessage: 'What you are reading stays until you open it.' },
  openIt: { id: 'docViewer.book.openIt', defaultMessage: 'Open it' },
  earlierNoPrint: {
    id: 'docViewer.book.earlier.noPrint',
    defaultMessage: 'Earlier versions cannot be printed or downloaded.',
  },
  preparingMore: {
    id: 'docViewer.book.preparing.more',
    defaultMessage: 'It opens by itself when it is ready, and we will tell you.',
  },
  idleCleared: {
    id: 'docViewer.book.idle.cleared',
    defaultMessage: 'It was cleared from the screen so that nobody can read it while you are away.',
  },
  openAgain: { id: 'docViewer.book.idle.openAgain', defaultMessage: 'Open it again' },
  goneMore: {
    id: 'docViewer.book.gone.more',
    defaultMessage: 'If a new copy is made for you, we will tell you when it is ready.',
  },
  signedOut: { id: 'docViewer.book.signedOut', defaultMessage: 'The book was closed because you were signed out.' },
  // The policy in plain words (design §4.4), on the card and under About this copy.
  policyReadOnly: {
    id: 'docViewer.book.policy.readOnly',
    defaultMessage: 'This book can be read here only. Your name is on every page.',
  },
  policyPrint: {
    id: 'docViewer.book.policy.print',
    defaultMessage: 'Your name is on every page. Printing is recorded.',
  },
  policyDownload: {
    id: 'docViewer.book.policy.download',
    defaultMessage: 'Your name is on every page. Printing and downloading are recorded.',
  },
  policyEarlier: {
    id: 'docViewer.book.policy.earlier',
    defaultMessage: 'Your name is on every page. Earlier versions can be read here only.',
  },
})

export const bvv = defineMessages<{
  versionCurrent: { revision: number }
  versionEarlier: { revision: number }
  versionName: { revision: number }
  issuedCurrent: { date: string }
  issuedEarlier: { date: string }
  openEarlier: { revision: number }
  openCurrent: { revision: number }
  closePanel: { panel: string }
  since: { revision: number }
  page: { page: number }
  factVersionCurrent: { revision: number }
  factVersionEarlier: { revision: number }
  idleLimit: { minutes: number }
  idleClosed: { minutes: number }
  newer: { revision: number }
  earlier: { revision: number; current: number }
  earlierAlone: { revision: number }
  noPapers: { number: string }
}>({
  versionCurrent: { id: 'docViewer.book.version.current', defaultMessage: 'Revision {revision}, current' },
  versionEarlier: { id: 'docViewer.book.version.earlier', defaultMessage: 'Revision {revision}, earlier' },
  versionName: { id: 'docViewer.book.version.name', defaultMessage: 'Revision {revision}' },
  issuedCurrent: { id: 'docViewer.book.version.issuedCurrent', defaultMessage: 'Issued {date} · your current version' },
  issuedEarlier: { id: 'docViewer.book.version.issuedEarlier', defaultMessage: 'Issued {date} · earlier' },
  openEarlier: { id: 'docViewer.book.version.openEarlier', defaultMessage: 'Open revision {revision} (earlier)' },
  openCurrent: { id: 'docViewer.book.version.openCurrent', defaultMessage: 'Open revision {revision} (current)' },
  closePanel: { id: 'docViewer.book.closePanel', defaultMessage: 'Close {panel}' },
  since: { id: 'docViewer.book.since', defaultMessage: 'Since your previous version, revision {revision}.' },
  page: { id: 'docViewer.book.page', defaultMessage: 'Page {page}' },
  factVersionCurrent: { id: 'docViewer.book.fact.versionCurrent', defaultMessage: 'Revision {revision} (current)' },
  factVersionEarlier: { id: 'docViewer.book.fact.versionEarlier', defaultMessage: 'Revision {revision} (earlier)' },
  idleLimit: {
    id: 'docViewer.book.idleLimit',
    defaultMessage: 'The book closes after {minutes, plural, one {# minute} other {# minutes}} without use.',
  },
  idleClosed: {
    id: 'docViewer.book.idle.closed',
    defaultMessage: 'The book was closed after {minutes, plural, one {# minute} other {# minutes}} without use.',
  },
  newer: { id: 'docViewer.book.newer', defaultMessage: 'A new version of your book is ready (revision {revision}).' },
  earlier: {
    id: 'docViewer.book.earlier',
    defaultMessage: 'This is revision {revision}. Your current version is revision {current}.',
  },
  earlierAlone: {
    id: 'docViewer.book.earlierAlone',
    defaultMessage: 'This is revision {revision}, an earlier version.',
  },
  noPapers: { id: 'docViewer.book.noPapers', defaultMessage: 'Item {number} has no papers in your book.' },
})

/** The policy line for a copy: what it allows, in plain words (design §4.4). */
export function policyLine(members: 'READ_ONLY' | 'PRINT' | 'PRINT_AND_DOWNLOAD', current = true) {
  if (!current) return bv.policyEarlier
  if (members === 'READ_ONLY') return bv.policyReadOnly
  return members === 'PRINT_AND_DOWNLOAD' ? bv.policyDownload : bv.policyPrint
}

/** A copy's issue date as the card and the versions menu say it: "17 Nov 2026". */
export function issuedOn(intl: IntlShape, issuedAt: string | undefined): string {
  return issuedAt ? intl.formatDate(issuedAt, { day: 'numeric', month: 'short', year: 'numeric' }) : ''
}

/** Search in the reader's book (Phase 5 E03 T6, board B3). */
export const bs = defineMessages({
  title: { id: 'docViewer.book.search', defaultMessage: 'Search' },
  label: { id: 'docViewer.book.search.label', defaultMessage: 'Search this book' },
  placeholder: { id: 'docViewer.book.search.placeholder', defaultMessage: 'Words or a number…' },
  go: { id: 'docViewer.book.search.go', defaultMessage: 'Search' },
  searching: { id: 'docViewer.book.search.searching', defaultMessage: 'Searching…' },
  narrow: { id: 'docViewer.book.search.narrow', defaultMessage: 'Add words to narrow the search.' },
  noneMore: {
    id: 'docViewer.book.search.noneMore',
    defaultMessage:
      'Search looks only at the words in your copy. Words inside pictures, such as scanned pages, may not be found.',
  },
  keys: { id: 'docViewer.book.search.keys', defaultMessage: 'F or Ctrl+F opens Search; Escape closes it.' },
  list: { id: 'docViewer.book.search.list', defaultMessage: 'Results' },
  length: { id: 'docViewer.book.search.length', defaultMessage: 'Type 2 to 100 characters.' },
  tooMany: {
    id: 'docViewer.book.search.tooMany',
    defaultMessage: 'You have searched this book many times in the last minute. Try again in a minute.',
  },
  failed: { id: 'docViewer.book.search.failed', defaultMessage: 'The search did not work. Try again.' },
})

export const bsv = defineMessages<{
  results: { count: number }
  first: { count: number }
  none: { q: string }
}>({
  results: {
    id: 'docViewer.book.search.results',
    defaultMessage: '{count, plural, one {# result} other {# results}}',
  },
  first: {
    id: 'docViewer.book.search.first',
    defaultMessage: 'Showing the first {count, plural, one {# result} other {# results}}',
  },
  none: { id: 'docViewer.book.search.none', defaultMessage: 'No results for “{q}”.' },
})

/** Print and download from the reader's book (Phase 5 E03 T6, board B4). */
export const bp = defineMessages({
  print: { id: 'docViewer.book.print', defaultMessage: 'Print' },
  title: { id: 'docViewer.book.print.title', defaultMessage: 'Print from your book' },
  what: { id: 'docViewer.book.print.what', defaultMessage: 'What to print' },
  thisItem: { id: 'docViewer.book.print.thisItem', defaultMessage: 'This item' },
  pages: { id: 'docViewer.book.print.pages', defaultMessage: 'Pages' },
  fromPage: { id: 'docViewer.book.print.fromPage', defaultMessage: 'From page' },
  toPage: { id: 'docViewer.book.print.toPage', defaultMessage: 'To page' },
  to: { id: 'docViewer.book.print.to', defaultMessage: 'to' },
  whole: { id: 'docViewer.book.print.whole', defaultMessage: 'The whole book' },
  recorded: {
    id: 'docViewer.book.print.recorded',
    defaultMessage: 'Your name is printed on every page. Printing is recorded.',
  },
  recordedMore: {
    id: 'docViewer.book.print.recordedMore',
    defaultMessage: 'The record keeps which pages you printed and when, not the paper itself.',
  },
  atMost: {
    id: 'docViewer.book.print.atMost',
    defaultMessage: 'At most 300 pages at a time. The pages are prepared here, then your browser’s print dialog opens.',
  },
  tooMany: {
    id: 'docViewer.book.print.tooMany',
    defaultMessage: 'You have printed from this book 20 times in the last hour. Try again later.',
  },
  refused: { id: 'docViewer.book.print.refused', defaultMessage: 'Printing is turned off for this book.' },
  preparingTitle: { id: 'docViewer.book.print.preparingTitle', defaultMessage: 'Preparing to print' },
  progress: { id: 'docViewer.book.print.progress', defaultMessage: 'Pages prepared' },
  preparingMore: {
    id: 'docViewer.book.print.preparingMore',
    defaultMessage:
      'Then your browser’s print dialog opens. When it closes, the prepared pages are removed from this page.',
  },
  drawFailed: {
    id: 'docViewer.book.print.drawFailed',
    defaultMessage: 'The pages could not be prepared. Your print was recorded; try again.',
  },
  notAllowedTitle: { id: 'docViewer.book.print.notAllowed.title', defaultMessage: 'This book cannot be printed' },
  notAllowedMore: {
    id: 'docViewer.book.print.notAllowed.more',
    defaultMessage: 'Your name is on every page of your copy, and opening it is recorded.',
  },
  earlierTitle: { id: 'docViewer.book.print.earlier.title', defaultMessage: 'This version cannot be printed' },
  usePrint: {
    id: 'docViewer.book.print.usePrint',
    defaultMessage: 'To print from your book, use Print in the book viewer. Each print is recorded.',
  },
  download: { id: 'docViewer.book.download', defaultMessage: 'Download' },
  // E04 T6 (board A6): print and download with the reader's notes.
  withNotes: { id: 'docViewer.book.print.withNotes', defaultMessage: 'Include my notes' },
  withNotesHint: {
    id: 'docViewer.book.print.withNotesHint',
    defaultMessage:
      'Your marks are drawn on the pages, and a last page, “My notes”, lists what your notes say. Notes shared with you are not printed.',
  },
  recordedNotes: {
    id: 'docViewer.book.print.recordedNotes',
    defaultMessage:
      'Your name is printed on every page. Printing is recorded, and so is whether your notes were included.',
  },
  downloadAsIssued: {
    id: 'docViewer.book.download.asIssued',
    defaultMessage: 'Your copy as issued, with your name on every page.',
  },
  downloadWithNotes: { id: 'docViewer.book.download.withNotes', defaultMessage: 'Download with my notes' },
  downloadWithNotesHint: {
    id: 'docViewer.book.download.withNotesHint',
    defaultMessage: 'Your copy with your notes in it, prepared for you first.',
  },
})

export const bpv = defineMessages<{
  thisItemTitled: { number: string; title: string; from: number; to: number; count: number }
  thisItemPlain: { number: string; from: number; to: number; count: number }
  pageCount: { count: number }
  range: { pages: number }
  preparing: { done: number; total: number }
  item: { number: string }
  pagesFromTo: { from: number; to: number }
  notAllowed: { committee: string }
  downloading: { file: string }
}>({
  thisItemTitled: {
    id: 'docViewer.book.print.thisItemTitled',
    defaultMessage: 'Item {number} · {title}: pages {from}–{to} ({count, plural, one {# page} other {# pages}})',
  },
  thisItemPlain: {
    id: 'docViewer.book.print.thisItemPlain',
    defaultMessage: 'Item {number}: pages {from}–{to} ({count, plural, one {# page} other {# pages}})',
  },
  pageCount: { id: 'docViewer.book.print.pageCount', defaultMessage: '{count, plural, one {# page} other {# pages}}' },
  range: {
    id: 'docViewer.book.print.range',
    defaultMessage: 'Give pages from 1 to {pages}, at most 300 at a time.',
  },
  preparing: {
    id: 'docViewer.book.print.preparing',
    defaultMessage: 'Preparing {done} of {total, plural, one {# page} other {# pages}}',
  },
  item: { id: 'docViewer.book.print.item', defaultMessage: 'Item {number}' },
  pagesFromTo: { id: 'docViewer.book.print.pagesFromTo', defaultMessage: 'Pages {from}–{to}' },
  notAllowed: { id: 'docViewer.book.print.notAllowed', defaultMessage: 'Printing is turned off for the {committee}.' },
  downloading: {
    id: 'docViewer.book.download.downloading',
    defaultMessage: 'Downloading {file}. The download is recorded.',
  },
})
