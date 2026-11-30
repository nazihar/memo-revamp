import { defineMessages } from 'react-intl'

/**
 * The inbox's Watching and Team tabs, the bulk bar and its results (Phase 3 E05 flows I and J). They load with `/inbox`
 * (the `inbox` catalogue part).
 */
export const im = defineMessages({
  tabWatching: { id: 'inbox.tab.watching', defaultMessage: 'Watching' },
  tabTeam: { id: 'inbox.tab.team', defaultMessage: 'Team' },
  emptyWatching: {
    id: 'inbox.watching.empty',
    defaultMessage: 'You follow no memos. Open a memo and choose Follow to get its news here.',
  },
  sort: { id: 'inbox.sort', defaultMessage: 'Sort' },
  sortAssigned: { id: 'inbox.sort.assigned', defaultMessage: 'Assigned' },
  sortDue: { id: 'inbox.sort.due', defaultMessage: 'Due' },
  selectAll: { id: 'inbox.selectAll', defaultMessage: 'Select all shown' },
  bulkActions: { id: 'inbox.bulk.label', defaultMessage: 'Actions on the selected items' },
  clearSelection: { id: 'inbox.bulk.clear', defaultMessage: 'Clear selection' },
  claim: { id: 'inbox.bulk.claim', defaultMessage: 'Claim' },
  release: { id: 'inbox.bulk.release', defaultMessage: 'Release' },
  watch: { id: 'inbox.bulk.watch', defaultMessage: 'Watch' },
  unwatch: { id: 'inbox.bulk.unwatch', defaultMessage: 'Unfollow' },
  failed: { id: 'inbox.bulk.failed', defaultMessage: 'That did not work. Try again.' },
  forbiddenAll: { id: 'inbox.bulk.forbidden', defaultMessage: 'You may not do this.' },
  itemCHANGED: { id: 'inbox.bulk.item.changed', defaultMessage: 'Not changed: it was decided or moved meanwhile' },
  itemFORBIDDEN: { id: 'inbox.bulk.item.forbidden', defaultMessage: 'Not allowed' },
  itemNOT_FOUND: { id: 'inbox.bulk.item.notFound', defaultMessage: 'No longer found' },
  notDone: { id: 'inbox.bulk.notDone', defaultMessage: 'Not done' },
  dismiss: { id: 'inbox.bulk.dismiss', defaultMessage: 'Dismiss' },

  reasonMANUAL: { id: 'inbox.watching.reason.manual', defaultMessage: 'You follow this' },
  reasonINITIATED: { id: 'inbox.watching.reason.initiated', defaultMessage: 'You started it' },
  reasonACTED: { id: 'inbox.watching.reason.acted', defaultMessage: 'You acted on it' },
  reasonMENTIONED: { id: 'inbox.watching.reason.mentioned', defaultMessage: 'You were mentioned' },

  cancel: { id: 'inbox.cancel', defaultMessage: 'Cancel' },
})

/** Messages with values. */
export const imv = defineMessages<{
  selected: { count: number }
  selectItem: { name: string }
  doneCLAIM: { count: number }
  doneRELEASE: { count: number }
  doneWATCH: { count: number }
  doneUNWATCH: { count: number }
  doneREASSIGN: { count: number }
  countCHANGED: { count: number }
  countFORBIDDEN: { count: number }
  countNOT_FOUND: { count: number }
  itemResult: { name: string; result: string }
  since: { time: string }
}>({
  selected: { id: 'inbox.bulk.selected', defaultMessage: '{count, plural, one {# selected} other {# selected}}' },
  selectItem: { id: 'inbox.select', defaultMessage: 'Select {name}' },
  doneCLAIM: { id: 'inbox.bulk.done.claim', defaultMessage: '{count, plural, one {# claimed} other {# claimed}}' },
  doneRELEASE: {
    id: 'inbox.bulk.done.release',
    defaultMessage: '{count, plural, one {# released} other {# released}}',
  },
  doneWATCH: { id: 'inbox.bulk.done.watch', defaultMessage: '{count, plural, one {# followed} other {# followed}}' },
  doneUNWATCH: {
    id: 'inbox.bulk.done.unwatch',
    defaultMessage: '{count, plural, one {# unfollowed} other {# unfollowed}}',
  },
  doneREASSIGN: {
    id: 'inbox.bulk.done.reassign',
    defaultMessage: '{count, plural, one {# reassigned} other {# reassigned}}',
  },
  countCHANGED: {
    id: 'inbox.bulk.count.changed',
    defaultMessage: '{count, plural, one {# not changed} other {# not changed}}: it was decided or moved meanwhile',
  },
  countFORBIDDEN: {
    id: 'inbox.bulk.count.forbidden',
    defaultMessage: '{count, plural, one {# not allowed} other {# not allowed}}',
  },
  countNOT_FOUND: {
    id: 'inbox.bulk.count.notFound',
    defaultMessage: '{count, plural, one {# no longer found} other {# no longer found}}',
  },
  itemResult: { id: 'inbox.bulk.itemResult', defaultMessage: '{name}: {result}' },
  since: { id: 'inbox.watching.since', defaultMessage: 'Following since {time}' },
})

/** The Inbox's frame (redesign E04 T5, design §4.1): the header, the tabs and the Drafts, Sent and Closed tables. */
export const fm = defineMessages({
  title: { id: 'inbox.title', defaultMessage: 'Inbox' },
  lead: { id: 'inbox.lead', defaultMessage: 'Memos waiting for you, and the memos you write.' },
  tabTasks: { id: 'inbox.tab.tasks', defaultMessage: 'My tasks' },
  tabDrafts: { id: 'inbox.tab.drafts', defaultMessage: 'Drafts' },
  tabSent: { id: 'inbox.tab.sent', defaultMessage: 'Sent' },
  tabClosed: { id: 'inbox.tab.closed', defaultMessage: 'Closed' },
  colMemo: { id: 'inbox.box.col.memo', defaultMessage: 'Memo' },
  colStatus: { id: 'inbox.box.col.status', defaultMessage: 'Status' },
  colWith: { id: 'inbox.box.col.with', defaultMessage: 'With' },
  colUpdated: { id: 'inbox.box.col.updated', defaultMessage: 'Updated' },
  nobody: { id: 'inbox.box.nobody', defaultMessage: '—' },
  emptyDrafts: { id: 'inbox.box.empty.drafts', defaultMessage: 'You have no drafts.' },
  emptyDraftsText: {
    id: 'inbox.box.empty.drafts.text',
    defaultMessage: 'Memos you start but have not submitted yet appear here.',
  },
  emptySent: { id: 'inbox.box.empty.sent', defaultMessage: 'None of your memos is in review.' },
  emptySentText: {
    id: 'inbox.box.empty.sent.text',
    defaultMessage: 'Memos you submitted appear here while they move through approval.',
  },
  emptyClosed: { id: 'inbox.box.empty.closed', defaultMessage: 'No closed memos yet.' },
  emptyClosedText: {
    id: 'inbox.box.empty.closed.text',
    defaultMessage: 'Approved, rejected and withdrawn memos you wrote end up here.',
  },
})

/** The frame's messages with values. */
export const fmv = defineMessages<{
  tabCount: { tab: string; count: number }
  withForum: { committee: string }
}>({
  tabCount: { id: 'inbox.tab.count', defaultMessage: '{tab}, {count, number}' },
  withForum: { id: 'inbox.box.withForum', defaultMessage: 'With the {committee}' },
})
