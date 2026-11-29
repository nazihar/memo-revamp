import { defineMessages, type NoMessageValues } from 'react-intl'

export const shellMessages = defineMessages<{
  appName: NoMessageValues
  navigation: NoMessageValues
  closeNavigation: NoMessageValues
  skipToContent: NoMessageValues
  toggleNavigation: NoMessageValues
  openNavigation: NoMessageValues
  title: { page: string; app: string }
  back: { page: string }
}>({
  appName: { id: 'app.name', defaultMessage: 'Memo & Meetings' },
  navigation: { id: 'shell.navigation', defaultMessage: 'Main navigation' },
  closeNavigation: { id: 'shell.closeNavigation', defaultMessage: 'Close navigation' },
  skipToContent: { id: 'shell.skipToContent', defaultMessage: 'Skip to main content' },
  toggleNavigation: { id: 'shell.toggleNavigation', defaultMessage: 'Toggle navigation' },
  openNavigation: { id: 'shell.openNavigation', defaultMessage: 'Open navigation' },
  title: { id: 'shell.title', defaultMessage: '{page} · {app}' },
  back: { id: 'shell.back', defaultMessage: 'Back to {page}' },
})

/** The id the top bar's toggle points at (`aria-controls`). */
export const SIDEBAR_ID = 'app-sidebar'
