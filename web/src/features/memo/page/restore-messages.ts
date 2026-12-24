import { defineMessages } from 'react-intl'

/** Discarded drafts and bringing them back (owner's update 29). */
export const rsm = defineMessages({
  restore: { id: 'memoPage.restore', defaultMessage: 'Restore the draft' },
  restored: { id: 'memoPage.restore.done', defaultMessage: 'Restored. It is in your drafts again.' },
  discarded: { id: 'memoPage.discard.done', defaultMessage: 'Draft discarded.' },
  undo: { id: 'memoPage.discard.undo', defaultMessage: 'Undo' },
})
