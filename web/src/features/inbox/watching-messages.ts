import { defineMessages } from 'react-intl'

/** The Watching tab (redesign E04 T7, design §4.4). In the `inbox` catalogue part. */
export const wm = defineMessages({
  colMemo: { id: 'inbox.watching.col.memo', defaultMessage: 'Memo' },
  colStatus: { id: 'inbox.watching.col.status', defaultMessage: 'Status' },
  colReason: { id: 'inbox.watching.col.reason', defaultMessage: 'Why you watch it' },
  colSince: { id: 'inbox.watching.col.since', defaultMessage: 'Watching since' },
  reasonMANUAL: { id: 'inbox.watching.reason.manual', defaultMessage: 'You watch it' },
  reasonINITIATED: { id: 'inbox.watching.reason.initiated', defaultMessage: 'You started it' },
  reasonACTED: { id: 'inbox.watching.reason.acted', defaultMessage: 'You acted on it' },
  reasonMENTIONED: { id: 'inbox.watching.reason.mentioned', defaultMessage: 'You were mentioned' },
  noun: { id: 'inbox.watching.noun', defaultMessage: 'watched memos' },
  note: {
    id: 'inbox.watching.note',
    defaultMessage: 'Newest first · news from these memos reaches you in Notifications',
  },
  stop: { id: 'inbox.watching.stop', defaultMessage: 'Stop watching' },
  stopped: { id: 'inbox.watching.stopped', defaultMessage: 'You no longer watch this memo.' },
  empty: { id: 'inbox.watching.empty', defaultMessage: 'You watch no memos.' },
  emptyText: { id: 'inbox.watching.empty.text', defaultMessage: 'Open a memo and choose Watch to get its news here.' },
})

/** The Watching tab's messages with values. */
export const wmv = defineMessages<{ since: { date: string } }>({
  since: { id: 'inbox.watching.since', defaultMessage: 'since {date}' },
})
