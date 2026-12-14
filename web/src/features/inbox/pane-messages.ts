import { defineMessages } from 'react-intl'

/** My tasks' reading pane (redesign E04 T13, design §7). In the `inbox` catalogue part. */
export const pnm = defineMessages({
  toggle: { id: 'inbox.pane.toggle', defaultMessage: 'Reading pane' },
  pane: { id: 'inbox.pane.label', defaultMessage: 'Selected memo' },
  unread: { id: 'inbox.pane.unread', defaultMessage: 'Unread:' },
  overdueToday: { id: 'inbox.pane.overdueToday', defaultMessage: 'Overdue' },
  dueToday: { id: 'inbox.pane.dueToday', defaultMessage: 'Today' },
  openFull: { id: 'inbox.pane.openFull', defaultMessage: 'Open the full page' },
  clear: { id: 'inbox.pane.clear', defaultMessage: 'Nothing else waits for you.' },
  clearText: { id: 'inbox.pane.clearText', defaultMessage: 'New tasks show here as they reach you.' },
  failed: { id: 'inbox.pane.failed', defaultMessage: 'This memo could not be opened here.' },
  showMore: { id: 'inbox.pane.showMore', defaultMessage: 'Show more' },
})

/** Messages with values. */
export const pnmv = defineMessages<{
  overdueDays: { days: number }
  dueOn: { date: string }
  left: { count: number }
  position: { position: number; total: number }
  line: { reference: string; action: string }
  lineFrom: { reference: string; action: string; name: string }
}>({
  overdueDays: { id: 'inbox.pane.overdueDays', defaultMessage: 'Overdue {days, number}d' },
  dueOn: { id: 'inbox.pane.dueOn', defaultMessage: 'Due {date}' },
  left: { id: 'inbox.pane.left', defaultMessage: '{count, plural, one {# left} other {# left}} · J K to move' },
  position: { id: 'inbox.pane.position', defaultMessage: '{position, number} of {total, number}' },
  line: { id: 'inbox.pane.line', defaultMessage: '{reference} · {action}' },
  lineFrom: { id: 'inbox.pane.lineFrom', defaultMessage: '{reference} · {action} · from {name}' },
})
