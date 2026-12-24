import { defineMessages } from 'react-intl'

/**
 * The memo's reading page (feature updates, item 2, board 5), in a catalogue part of its own (`memoReader`): what differs
 * from the board book's viewer, whose words (`docViewer`) it uses for everything else.
 */
export const rm = defineMessages({
  versions: { id: 'memoReader.versions', defaultMessage: 'Versions of this document' },
  compare: { id: 'memoReader.compare', defaultMessage: 'Compare versions' },
  download: { id: 'memoReader.download', defaultMessage: 'Download' },
  about: { id: 'memoReader.about', defaultMessage: 'About this document' },
  factVersion: { id: 'memoReader.fact.version', defaultMessage: 'Version' },
  factFile: { id: 'memoReader.fact.file', defaultMessage: 'File' },
  factSize: { id: 'memoReader.fact.size', defaultMessage: 'Size' },
  factPages: { id: 'memoReader.fact.pages', defaultMessage: 'Pages' },
  factUploaded: { id: 'memoReader.fact.uploaded', defaultMessage: 'Uploaded' },
  openCurrent: { id: 'memoReader.openCurrent', defaultMessage: 'Open the current version' },
  searchLabel: { id: 'memoReader.search.label', defaultMessage: 'Search this document' },
  searchMissed: {
    id: 'memoReader.search.missed',
    defaultMessage:
      'Search looks only at the words in this document. Words inside pictures, such as scanned pages, may not be found.',
  },
  private: {
    id: 'memoReader.notes.private',
    defaultMessage: 'Only you see these. When you decide, you choose which comments to send.',
  },
  drawings: { id: 'memoReader.notes.drawings', defaultMessage: 'Drawings always stay private.' },
  onOther: { id: 'memoReader.notes.onOther', defaultMessage: 'Your notes on other versions' },
  sent: { id: 'memoReader.notes.sent', defaultMessage: 'Sent' },
  sentLine: {
    id: 'memoReader.card.sent',
    defaultMessage: 'Sent as a comment. Only you see this mark: changing it does not change what was sent.',
  },
  unsavedMore: {
    id: 'memoReader.card.unsaved',
    defaultMessage: 'Your note is kept on this page until it is saved. If you leave the page first, it is lost.',
  },
  refused: { id: 'memoReader.card.refused', defaultMessage: 'This note could not be saved.' },
  refusedLimit: {
    id: 'memoReader.card.refused.limit',
    defaultMessage: 'This note could not be saved: your notes on this memo are at their limit. Delete some first.',
  },
  commentLine: {
    id: 'memoReader.comment.line',
    defaultMessage: 'Sent as a comment. It is part of the memo’s permanent record and cannot be changed.',
  },
  commentGone: { id: 'memoReader.comment.gone', defaultMessage: 'That comment could not be found on this memo.' },
})

/** The messages with values. */
export const rmv = defineMessages<{
  title: { subject: string; reference: string }
  versionCurrent: { number: number }
  versionEarlier: { number: number }
  versionName: { number: number }
  uploadedCurrent: { date: string }
  uploadedEarlier: { date: string }
  earlier: { number: number; current: number }
  elsewhere: { number: number; count: number }
  comment: { name: string }
}>({
  title: { id: 'memoReader.title', defaultMessage: '{subject} · {reference}' },
  versionCurrent: { id: 'memoReader.version.current', defaultMessage: 'Version {number}, current' },
  versionEarlier: { id: 'memoReader.version.earlier', defaultMessage: 'Version {number}, earlier' },
  versionName: { id: 'memoReader.version.name', defaultMessage: 'Version {number}' },
  uploadedCurrent: { id: 'memoReader.version.uploadedCurrent', defaultMessage: 'Uploaded {date} · current' },
  uploadedEarlier: { id: 'memoReader.version.uploadedEarlier', defaultMessage: 'Uploaded {date} · earlier' },
  earlier: {
    id: 'memoReader.earlier',
    defaultMessage: 'This is version {number}. The current version is version {current}.',
  },
  elsewhere: {
    id: 'memoReader.notes.elsewhere',
    defaultMessage: 'Version {number} ({count, plural, one {# note} other {# notes}})',
  },
  comment: { id: 'memoReader.comment.label', defaultMessage: '{name}’s comment' },
})
