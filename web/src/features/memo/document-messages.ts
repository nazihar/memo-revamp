import { defineMessages } from 'react-intl'

/**
 * The document page's new words (redesign E05 T9, the `Document` board), in the `memoPage` catalogue part (design §18).
 * The words it kept from before (Back to the memo, Editing and Reading {reference}, the save and its failure) stay
 * under `editor.*`.
 */
export const documentMessages = defineMessages({
  saved: { id: 'memoPage.document.saved', defaultMessage: 'All changes saved' },
  pending: { id: 'memoPage.document.pending', defaultMessage: 'Saving…' },
  done: { id: 'memoPage.document.done', defaultMessage: 'Done' },
  version: { id: 'memoPage.document.version', defaultMessage: 'Version' },
  searchVersions: { id: 'memoPage.document.searchVersions', defaultMessage: 'Search versions' },
  noVersions: { id: 'memoPage.document.noVersions', defaultMessage: 'No versions found.' },
  compare: { id: 'memoPage.document.compare', defaultMessage: 'Compare versions' },
  download: { id: 'memoPage.document.download', defaultMessage: 'Download' },
  tryAgain: { id: 'memoPage.document.tryAgain', defaultMessage: 'Try again' },
  failedHint: {
    id: 'memoPage.document.failedHint',
    defaultMessage: 'Your document is safe. Try again, or download it and upload a new version from the memo page.',
  },
  phoneReadOnly: { id: 'memoPage.document.phoneReadOnly', defaultMessage: 'Editing the document needs a computer.' },
  olderPending: {
    id: 'memoPage.document.olderPending',
    defaultMessage: 'This version is still being prepared for reading. Try again in a moment, or download it.',
  },
  olderNone: {
    id: 'memoPage.document.olderNone',
    defaultMessage: 'This version cannot be shown here. Download it to open it.',
  },
})

export const documentLines = defineMessages<{
  editing: { name: string; number: number; next: number }
  reading: { name: string; number: number; count: number }
  note: { next: number }
  option: { number: number; date: string }
  current: { number: number; date: string }
}>({
  editing: {
    id: 'memoPage.document.line.editing',
    defaultMessage: '{name} · version {number} · your changes become version {next}',
  },
  reading: { id: 'memoPage.document.line.reading', defaultMessage: '{name} · version {number} of {count}' },
  note: {
    id: 'memoPage.document.note',
    defaultMessage:
      'Changes save on their own. Closing saves them as version {next}. The memo cannot be submitted while the document is open here.',
  },
  option: { id: 'memoPage.document.option', defaultMessage: '{number} · {date}' },
  current: { id: 'memoPage.document.option.current', defaultMessage: '{number} · {date} (current)' },
})
