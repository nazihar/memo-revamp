import { defineMessages } from 'react-intl'

/** The frame's notices (redesign E03 T6, the Page states boards' words). */
export const noticeMessages = defineMessages({
  signedOutTitle: { id: 'shell.signedOut.title', defaultMessage: 'You were signed out' },
  signedOutText: {
    id: 'shell.signedOut.text',
    defaultMessage: 'Your session ended. Sign in again to carry on; you come back to this page.',
  },
  signInAgain: { id: 'shell.signedOut.signIn', defaultMessage: 'Sign in again' },
  offlineTitle: { id: 'shell.offline.title', defaultMessage: 'You are offline.' },
  offlineText: {
    id: 'shell.offline.text',
    defaultMessage:
      'You can keep reading. Nothing you send is saved until the connection is back; this page checks again by itself.',
  },
})
