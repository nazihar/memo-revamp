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
  title: { meeting: string; revision: number }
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
  title: { id: 'docViewer.book.title', defaultMessage: 'Board book · {meeting} · revision {revision}' },
  versionCurrent: { id: 'docViewer.book.version.current', defaultMessage: 'Revision {revision} · current' },
  versionEarlier: { id: 'docViewer.book.version.earlier', defaultMessage: 'Revision {revision} · earlier' },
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
