import { defineMessages } from 'react-intl'

/** The My tasks tab (redesign E04 T6, design §4.3). In the `inbox` catalogue part. */
export const km = defineMessages({
  noun: { id: 'inbox.tasks.noun', defaultMessage: 'tasks' },
  colMemo: { id: 'inbox.tasks.col.memo', defaultMessage: 'Memo' },
  colAction: { id: 'inbox.tasks.col.action', defaultMessage: 'Your action' },
  colType: { id: 'inbox.tasks.col.type', defaultMessage: 'Type' },
  colFrom: { id: 'inbox.tasks.col.from', defaultMessage: 'From' },
  colReceived: { id: 'inbox.tasks.col.received', defaultMessage: 'Received' },
  colDue: { id: 'inbox.tasks.col.due', defaultMessage: 'Due' },
  actionAPPROVE: { id: 'inbox.tasks.action.approve', defaultMessage: 'Approve' },
  actionRECOMMEND: { id: 'inbox.tasks.action.recommend', defaultMessage: 'Recommend' },
  actionGIVE_OPINION: { id: 'inbox.tasks.action.opinion', defaultMessage: 'Give opinion' },
  actionANSWER: { id: 'inbox.tasks.action.answer', defaultMessage: 'Answer' },
  none: { id: 'inbox.tasks.none', defaultMessage: '—' },
  noDue: { id: 'inbox.tasks.noDue', defaultMessage: 'No due date' },
  shared: { id: 'inbox.tasks.shared', defaultMessage: 'Shared' },
  claimedByYou: { id: 'inbox.tasks.claimedByYou', defaultMessage: 'Claimed by you' },
  blocked: { id: 'inbox.tasks.blocked', defaultMessage: 'Waiting for reassignment' },

  region: { id: 'inbox.tasks.region', defaultMessage: 'Search and filter what waits for you' },
  words: { id: 'inbox.tasks.words', defaultMessage: 'Search what waits for you' },
  wordsPlaceholder: { id: 'inbox.tasks.words.placeholder', defaultMessage: 'Search subject or reference…' },
  filterAsks: { id: 'inbox.tasks.filter.asks', defaultMessage: 'Asks you to' },
  askResubmit: { id: 'inbox.tasks.filter.asks.resubmit', defaultMessage: 'Change and resubmit' },
  returnedToYou: { id: 'inbox.tasks.returnedToYou', defaultMessage: 'Returned to you' },
  filterFrom: { id: 'inbox.tasks.filter.from', defaultMessage: 'From' },
  noSenders: { id: 'inbox.tasks.filter.from.none', defaultMessage: 'Nobody has handed you a task yet.' },
  filterType: { id: 'inbox.tasks.filter.type', defaultMessage: 'Memo type' },
  noTypes: { id: 'inbox.tasks.filter.type.none', defaultMessage: 'No memo types.' },
  filterDue: { id: 'inbox.tasks.filter.due', defaultMessage: 'Due' },
  dueOverdue: { id: 'inbox.tasks.filter.due.overdue', defaultMessage: 'Overdue' },
  dueSoon: { id: 'inbox.tasks.filter.due.soon', defaultMessage: 'Due soon' },
  dueLater: { id: 'inbox.tasks.filter.due.later', defaultMessage: 'Later' },
  dueNone: { id: 'inbox.tasks.filter.due.none', defaultMessage: 'No due date' },
  sortDue: { id: 'inbox.tasks.sort.due', defaultMessage: 'Due first' },
  sortNewest: { id: 'inbox.tasks.sort.newest', defaultMessage: 'Newest first' },
  sortOldest: { id: 'inbox.tasks.sort.oldest', defaultMessage: 'Oldest first' },
  showTasks: { id: 'inbox.tasks.filters.showAll', defaultMessage: 'Show tasks' },

  claim: { id: 'inbox.tasks.claim', defaultMessage: 'Claim' },
  release: { id: 'inbox.tasks.release', defaultMessage: 'Release' },
  watch: { id: 'inbox.tasks.watch', defaultMessage: 'Watch' },
  unwatch: { id: 'inbox.tasks.unwatch', defaultMessage: 'Stop watching' },
  done: { id: 'inbox.tasks.done', defaultMessage: 'Done.' },

  empty: { id: 'inbox.tasks.empty', defaultMessage: 'Nothing is waiting for you.' },
  emptyText: {
    id: 'inbox.tasks.empty.text',
    defaultMessage: 'Memos that need your decision, opinion or answer appear here.',
  },
  noMatch: { id: 'inbox.tasks.noMatch', defaultMessage: 'Nothing matches.' },
  noMatchText: {
    id: 'inbox.tasks.noMatch.text',
    defaultMessage: 'Try other words, or clear the filters.',
  },
  dueTomorrow: { id: 'inbox.tasks.due.tomorrow', defaultMessage: 'Due tomorrow' },
})

/** The My tasks tab's messages with values. */
export const kmv = defineMessages<{
  referenceRound: { reference: string; round: number }
  claimedBy: { name: string }
  actingFor: { name: string }
  from: { name: string }
  show: { count: number }
  overdueDays: { days: number }
  overdueSince: { time: string }
  dueToday: { time: string }
  dueInDays: { days: number }
  dueOn: { date: string }
}>({
  referenceRound: { id: 'inbox.tasks.referenceRound', defaultMessage: '{reference} · Round {round, number}' },
  claimedBy: { id: 'inbox.tasks.claimedBy', defaultMessage: 'Claimed by {name}' },
  actingFor: { id: 'inbox.tasks.actingFor', defaultMessage: 'Acting for {name}' },
  from: { id: 'inbox.tasks.from', defaultMessage: 'from {name}' },
  show: { id: 'inbox.tasks.filters.show', defaultMessage: '{count, plural, one {Show # task} other {Show # tasks}}' },
  overdueDays: {
    id: 'inbox.tasks.due.overdueDays',
    defaultMessage: '{days, plural, one {Overdue # day} other {Overdue # days}}',
  },
  overdueSince: { id: 'inbox.tasks.due.overdueSince', defaultMessage: 'Overdue since {time}' },
  dueToday: { id: 'inbox.tasks.due.today', defaultMessage: 'Due today, {time}' },
  dueInDays: {
    id: 'inbox.tasks.due.inDays',
    defaultMessage: '{days, plural, one {Due in # day} other {Due in # days}}',
  },
  dueOn: { id: 'inbox.tasks.due.on', defaultMessage: 'Due {date}' },
})
