import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * "To review" (Phase 5 E09 T7, board R5): the review rooms waiting for the reader, on Home and in director mode. Under
 * `roomsToReview`, a catalogue part of its own that loads with Home and director mode.
 */
export const tr = defineMessages<{
  title: NoMessageValues
  lead: NoMessageValues
  review: NoMessageValues
}>({
  title: { id: 'roomsToReview.title', defaultMessage: 'To review' },
  lead: { id: 'roomsToReview.lead', defaultMessage: 'Review rooms you are invited to, closing soonest first' },
  review: { id: 'roomsToReview.review', defaultMessage: 'Review' },
})

export const trv = defineMessages<{
  pending: { count: number; when: string; relative: string }
  reviewAria: { name: string }
  cityTime: { when: string; city: string }
}>({
  cityTime: { id: 'roomsToReview.v.cityTime', defaultMessage: '{when} {city} time' },
  pending: {
    id: 'roomsToReview.v.pending',
    defaultMessage:
      '{count, plural, =0 {Nothing waiting for your sign-off} one {# matter waiting for your sign-off} other {# matters waiting for your sign-off}} · Closes {when} ({relative})',
  },
  reviewAria: { id: 'roomsToReview.v.reviewAria', defaultMessage: 'Review {name}' },
})
