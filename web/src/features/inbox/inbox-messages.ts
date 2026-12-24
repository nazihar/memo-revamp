import { defineMessages } from 'react-intl'

/**
 * The inbox's Team tab, the bulk bar and its results (Phase 3 E05 flows I and J). They load with `/inbox` (the `inbox`
 * catalogue part).
 */
export const im = defineMessages({
  tabTeam: { id: 'inbox.tab.team', defaultMessage: 'Team' },
  watch: { id: 'inbox.bulk.watch', defaultMessage: 'Watch' },
  failed: { id: 'inbox.bulk.failed', defaultMessage: 'That did not work. Try again.' },
  forbiddenAll: { id: 'inbox.bulk.forbidden', defaultMessage: 'You may not do this.' },
  itemCHANGED: { id: 'inbox.bulk.item.changed', defaultMessage: 'Not changed: it was decided or moved meanwhile' },
  itemFORBIDDEN: { id: 'inbox.bulk.item.forbidden', defaultMessage: 'Not allowed' },
  itemNOT_FOUND: { id: 'inbox.bulk.item.notFound', defaultMessage: 'No longer found' },
  notDone: { id: 'inbox.bulk.notDone', defaultMessage: 'Not done' },
  dismiss: { id: 'inbox.bulk.dismiss', defaultMessage: 'Dismiss' },

  cancel: { id: 'inbox.cancel', defaultMessage: 'Cancel' },
})

/** Messages with values. */
export const imv = defineMessages<{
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
}>({
  selectItem: { id: 'inbox.select', defaultMessage: 'Select {name}' },
  doneCLAIM: { id: 'inbox.bulk.done.claim', defaultMessage: '{count, plural, one {# claimed} other {# claimed}}' },
  doneRELEASE: {
    id: 'inbox.bulk.done.release',
    defaultMessage: '{count, plural, one {# released} other {# released}}',
  },
  doneWATCH: { id: 'inbox.bulk.done.watch', defaultMessage: '{count, plural, one {# followed} other {# followed}}' },
  doneUNWATCH: {
    id: 'inbox.bulk.done.unwatch',
    defaultMessage: '{count, plural, one {# no longer watched} other {# no longer watched}}',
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
})

/** The Inbox's frame (2026-12-14): the header and the tabs. */
export const fm = defineMessages({
  title: { id: 'inbox.title', defaultMessage: 'Memos' },
  lead: {
    id: 'inbox.lead',
    defaultMessage: 'What waits for you, your drafts, and every memo you have a part in, ongoing or ended.',
  },
  tabTasks: { id: 'inbox.tab.tasks', defaultMessage: 'Waiting for you' },
  tabDrafts: { id: 'inbox.tab.drafts', defaultMessage: 'Drafts' },
  tabProgress: { id: 'inbox.tab.progress', defaultMessage: 'Ongoing' },
  tabDone: { id: 'inbox.tab.done', defaultMessage: 'Ended' },
})

/** The frame's messages with values. */
export const fmv = defineMessages<{
  tabCount: { tab: string; count: number }
}>({
  tabCount: { id: 'inbox.tab.count', defaultMessage: '{tab}, {count, number}' },
})
