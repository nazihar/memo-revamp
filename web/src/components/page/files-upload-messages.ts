import { defineMessages } from 'react-intl'

/** What a form says when it is sent while files are still on their way ([FilesUpload]'s `onBusy`). */
export const uploadsMessages = defineMessages({
  wait: {
    id: 'uploads.wait',
    defaultMessage: 'Some files are still being added. Wait a moment, then send this again.',
  },
})
