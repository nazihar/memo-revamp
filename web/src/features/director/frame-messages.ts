import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * The director frame's and the band's words (Phase 5 E08 T3, boards D1). Their prefix is in no catalogue part, so they
 * are in core: the frame and the band show on every page that opts in, and the band on every other one.
 */
export const dfm = defineMessages<{
  places: NoMessageValues
  home: NoMessageValues
  books: NoMessageValues
  votes: NoMessageValues
  actions: NoMessageValues
  account: NoMessageValues
  notifications: { count: number }
  notificationsName: { count: number }
  fullApp: NoMessageValues
  fullAppNote: NoMessageValues
  signOut: NoMessageValues
  band: NoMessageValues
  backToDirector: NoMessageValues
  useDirector: NoMessageValues
  switchFailed: NoMessageValues
  openFull: NoMessageValues
  openFullNote: NoMessageValues
}>({
  places: { id: 'directorFrame.places', defaultMessage: 'Places' },
  home: { id: 'directorFrame.home', defaultMessage: 'Home' },
  books: { id: 'directorFrame.books', defaultMessage: 'Board books' },
  votes: { id: 'directorFrame.votes', defaultMessage: 'Votes and signatures' },
  actions: { id: 'directorFrame.actions', defaultMessage: 'My actions' },
  account: { id: 'directorFrame.account', defaultMessage: 'My account' },
  notifications: {
    id: 'directorFrame.notifications',
    defaultMessage: '{count, plural, =0 {Notifications} other {Notifications (#)}}',
  },
  notificationsName: {
    id: 'directorFrame.notificationsName',
    defaultMessage: '{count, plural, =0 {Notifications} one {Notifications, # unread} other {Notifications, # unread}}',
  },
  fullApp: { id: 'directorFrame.fullApp', defaultMessage: 'Use the full app' },
  fullAppNote: {
    id: 'directorFrame.fullAppNote',
    defaultMessage: 'The full app has every page of memo. You can come back to director mode from your account menu.',
  },
  signOut: { id: 'directorFrame.signOut', defaultMessage: 'Sign out' },
  band: { id: 'directorFrame.band', defaultMessage: 'This page is part of the full app.' },
  backToDirector: { id: 'directorFrame.backToDirector', defaultMessage: 'Back to director mode' },
  useDirector: { id: 'directorFrame.useDirector', defaultMessage: 'Use director mode' },
  switchFailed: {
    id: 'directorFrame.switchFailed',
    defaultMessage: 'Your choice could not be saved. Try again.',
  },
  openFull: { id: 'directorFrame.openFull', defaultMessage: 'Open in the full app' },
  openFullNote: {
    id: 'directorFrame.openFullNote',
    defaultMessage: 'The officers’ tabs and the agenda builder are in the full app.',
  },
})
