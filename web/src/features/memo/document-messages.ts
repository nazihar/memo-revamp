import { defineMessages } from 'react-intl'

/**
 * The document page's new words (redesign E05 T9, the `Document` board), in the `memoPage` catalogue part (design §18).
 * The words it kept from before (Back to the memo, Editing {reference}, the save and its failure) stay
 * under `editor.*`.
 */
export const documentMessages = defineMessages({
  saved: { id: 'memoPage.document.saved', defaultMessage: 'All changes saved' },
  pending: { id: 'memoPage.document.pending', defaultMessage: 'Saving…' },
  done: { id: 'memoPage.document.done', defaultMessage: 'Done' },
  download: { id: 'memoPage.document.download', defaultMessage: 'Download' },
  tryAgain: { id: 'memoPage.document.tryAgain', defaultMessage: 'Try again' },
  failedHint: {
    id: 'memoPage.document.failedHint',
    defaultMessage: 'Your document is safe. Try again, or download it and upload a new version from the memo page.',
  },
})

export const documentLines = defineMessages<{
  editing: { name: string; number: number; next: number }
  note: { next: number }
}>({
  editing: {
    id: 'memoPage.document.line.editing',
    defaultMessage: '{name} · version {number} · your changes become version {next}',
  },
  note: {
    id: 'memoPage.document.note',
    defaultMessage:
      'Changes save on their own. Closing saves them as version {next}. The memo cannot be submitted while the document is open here.',
  },
})
