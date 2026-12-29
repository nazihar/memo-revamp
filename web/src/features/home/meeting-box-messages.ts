import { defineMessages } from 'react-intl'

/** The meeting box's words: in the `home` catalogue part, but their descriptors load with the box, not with every Home. */
export const mb = defineMessages({
  now: { id: 'home.box.now', defaultMessage: 'Happening now' },
  startsNow: { id: 'home.box.startsNow', defaultMessage: 'Starts now' },
  join: { id: 'home.box.join', defaultMessage: 'Join the meeting' },
  papers: { id: 'home.box.papers', defaultMessage: 'Open the papers' },
  open: { id: 'home.box.open', defaultMessage: 'Open the meeting' },
})

export const mbv = defineMessages<{
  startsIn: { minutes: number }
  dueToStart: { time: string }
  started: { time: string }
  startedItem: { time: string; number: string; title: string }
  startedTitle: { time: string; title: string }
  times: { from: string; to: string }
  timesAt: { from: string; to: string; place: string }
  action: { action: string; name: string }
}>({
  startsIn: {
    id: 'home.box.startsIn',
    defaultMessage: '{minutes, plural, one {Starts in # minute} other {Starts in # minutes}}',
  },
  dueToStart: { id: 'home.box.dueToStart', defaultMessage: 'Due to start at {time}' },
  started: { id: 'home.box.started', defaultMessage: 'Started at {time}' },
  startedItem: {
    id: 'home.box.startedItem',
    defaultMessage: 'Started at {time}. Now on item {number}: {title}',
  },
  startedTitle: { id: 'home.box.startedTitle', defaultMessage: 'Started at {time}. Now on: {title}' },
  times: { id: 'home.box.times', defaultMessage: '{from} to {to}' },
  timesAt: { id: 'home.box.timesAt', defaultMessage: '{from} to {to}, {place}' },
  action: { id: 'home.box.action', defaultMessage: '{action}: {name}' },
})
