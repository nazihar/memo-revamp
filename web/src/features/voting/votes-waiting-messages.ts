import { defineMessages } from 'react-intl'

/**
 * "Votes waiting for you" (Phase 5 E05 T9, board B4), on Home and on Meetings. Under `votesWaiting`, a catalogue part
 * of its own: Home does not load the `voting` part, so the card keeps its own words (the forms' names included).
 */
export const wm = defineMessages({
  title: { id: 'votesWaiting.title', defaultMessage: 'Votes waiting for you' },
  inMeeting: { id: 'votesWaiting.form.meeting', defaultMessage: 'Vote in the meeting' },
  formCIRCULAR_RESOLUTION: { id: 'votesWaiting.form.circular', defaultMessage: 'Circular resolution' },
  formAPPROVAL: { id: 'votesWaiting.form.approval', defaultMessage: 'Approval' },
  formWRITTEN_CONSENT: { id: 'votesWaiting.form.consent', defaultMessage: 'Written consent' },
  openNow: { id: 'votesWaiting.openNow', defaultMessage: 'Open now · the meeting is in progress' },
  vote: { id: 'votesWaiting.vote', defaultMessage: 'Vote' },
  closing: { id: 'votesWaiting.closing', defaultMessage: 'Closing now' },
  // The table on Meetings (feature updates, item 6).
  colVote: { id: 'votesWaiting.col.vote', defaultMessage: 'Vote' },
  colType: { id: 'votesWaiting.col.type', defaultMessage: 'Type' },
  colMotions: { id: 'votesWaiting.col.motions', defaultMessage: 'Motions' },
  colCloses: { id: 'votesWaiting.col.closes', defaultMessage: 'Closes' },
  closingNow: { id: 'votesWaiting.closingNow', defaultMessage: 'closing now' },
})

export const wmv = defineMessages<{
  closes: { count: number; when: string; relative: string }
  closesOn: { count: number; when: string }
  closesIn: { relative: string }
  motions: { count: number }
  dot: { first: string; second: string }
  voteAria: { title: string }
  itemTitle: { number: string; title: string }
  footer: { city: string }
  count: { count: number }
}>({
  closes: {
    id: 'votesWaiting.closes',
    defaultMessage: '{count, plural, one {# motion} other {# motions}} · closes {when} ({relative})',
  },
  closesOn: {
    id: 'votesWaiting.closesOn',
    defaultMessage: '{count, plural, one {# motion} other {# motions}} · closes {when}',
  },
  closesIn: { id: 'votesWaiting.closesIn', defaultMessage: 'Closes {relative}' },
  motions: { id: 'votesWaiting.motions', defaultMessage: '{count, plural, one {# motion} other {# motions}}' },
  dot: { id: 'votesWaiting.dot', defaultMessage: '{first} · {second}' },
  voteAria: { id: 'votesWaiting.voteAria', defaultMessage: 'Vote: {title}' },
  itemTitle: { id: 'votesWaiting.itemTitle', defaultMessage: 'Item {number} — {title}' },
  footer: {
    id: 'votesWaiting.footer',
    defaultMessage: 'Most pressing first: a vote open in a meeting, then by deadline. Times are {city} time.',
  },
  count: { id: 'votesWaiting.count', defaultMessage: '{count, plural, one {# vote waiting} other {# votes waiting}}' },
})
