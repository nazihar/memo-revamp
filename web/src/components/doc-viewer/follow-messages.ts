import { defineMessages } from 'react-intl'

/**
 * The book following the meeting (Phase 5 E08 T5, design §7), in the `docViewer` part with the viewer. "Now: item 6" and
 * Go to it are the live meeting's own words (E07 T6, `meetingPage.live.*`).
 */
export const fm = defineMessages({
  label: { id: 'docViewer.book.follow.label', defaultMessage: 'The meeting now' },
  notInBook: { id: 'docViewer.book.follow.notInBook', defaultMessage: 'not in your book' },
  movedOn: { id: 'docViewer.book.follow.movedOn', defaultMessage: 'The meeting moved to another item' },
})
