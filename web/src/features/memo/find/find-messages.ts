import { defineMessages } from 'react-intl'

/** Finding a memo to link (owner's update 28), wherever a memo is linked: base catalogue, for `/memos` and `/actions`. */
export const fdm = defineMessages({
  label: { id: 'memo.find', defaultMessage: 'Find the memo' },
  hint: {
    id: 'memo.find.hint',
    defaultMessage: 'Part of its number or subject, or its author’s name. Only memos you can open are found.',
  },
  recent: { id: 'memo.find.recent', defaultMessage: 'Opened recently' },
  found: { id: 'memo.find.found', defaultMessage: 'Memos found' },
  none: { id: 'memo.find.none', defaultMessage: 'No memo you can open matches.' },
  noRecent: { id: 'memo.find.noRecent', defaultMessage: 'Type to find a memo.' },
  searching: { id: 'memo.find.searching', defaultMessage: 'Searching…' },
  failed: { id: 'memo.find.failed', defaultMessage: 'The memos could not be searched. Try again.' },
  choose: { id: 'memo.find.choose', defaultMessage: 'Choose' },
  change: { id: 'memo.find.change', defaultMessage: 'Change' },
  chosen: { id: 'memo.find.chosen', defaultMessage: 'Memo to link' },
})

export const fdmv = defineMessages<{
  chooseNamed: { name: string }
  count: { count: number }
}>({
  chooseNamed: { id: 'memo.find.choose.named', defaultMessage: 'Choose {name}' },
  count: { id: 'memo.find.count', defaultMessage: '{count, plural, one {# memo found} other {# memos found}}' },
})
