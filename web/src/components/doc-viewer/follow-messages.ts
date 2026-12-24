import { defineMessages } from 'react-intl'

/**
 * The book following the meeting (Phase 5 E08 T5, design §7), in the `docViewer` part with the viewer. "Now: item 6",
 * said as the meeting moves, is the live meeting's own words (E07 T6, `meetingPage.live.*`).
 */
export const fm = defineMessages({
  now: { id: 'docViewer.book.follow.now', defaultMessage: 'Now' },
  label: { id: 'docViewer.book.follow.label', defaultMessage: 'The meeting now' },
  notInBook: { id: 'docViewer.book.follow.notInBook', defaultMessage: 'not in your book' },
  movedOn: { id: 'docViewer.book.follow.movedOn', defaultMessage: 'The meeting moved to another item' },
})

export const fmv = defineMessages<{ item: { number: string }; itemTitled: { number: string; title: string } }>({
  item: { id: 'docViewer.book.follow.item', defaultMessage: 'Item {number}' },
  itemTitled: { id: 'docViewer.book.follow.itemTitled', defaultMessage: 'Item {number}: {title}' },
})
