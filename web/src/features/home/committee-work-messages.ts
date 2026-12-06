import { defineMessages } from 'react-intl'
import type { CommitteeWorkCounts } from '@/api/generated/types.gen'
import type { TermValues } from '@/features/terms/terms'

/**
 * The words of "Your committee work" (web redesign E11 T7). Their ids are Home's (`home.work.*`, the `home` catalogue
 * part), but they sit here, beside the lazy card, so the descriptors load with the card and not with everyone's Home.
 *
 * A line's count is in its pill and its words follow it ("1 paper waiting for triage"), so the plurals carry no `#`.
 */
export const cw = defineMessages({
  secretary: { id: 'home.work.secretary', defaultMessage: 'You are its secretary' },
})

/** A line's words by its count's name in the answer. */
export const cwLines = defineMessages<Record<keyof CommitteeWorkCounts, { count: number }>>({
  triage: {
    id: 'home.work.triage',
    defaultMessage: '{count, plural, one {paper waiting for triage} other {papers waiting for triage}}',
  },
  unpublishedAgenda: {
    id: 'home.work.unpublishedAgenda',
    defaultMessage: '{count, plural, one {agenda to publish} other {agendas to publish}}',
  },
  suggestionsToAnswer: {
    id: 'home.work.suggestionsToAnswer',
    defaultMessage:
      '{count, plural, one {suggestion on the minutes to answer} other {suggestions on the minutes to answer}}',
  },
  invitationsUndelivered: {
    id: 'home.work.invitationsUndelivered',
    defaultMessage: '{count, plural, one {invitation not delivered} other {invitations not delivered}}',
  },
  actionsToVerify: {
    id: 'home.work.actionsToVerify',
    defaultMessage: '{count, plural, one {action to verify} other {actions to verify}}',
  },
  lateAwaitingChair: {
    id: 'home.work.lateAwaitingChair',
    defaultMessage: '{count, plural, one {late paper waiting for the chair} other {late papers waiting for the chair}}',
  },
  draftActions: {
    id: 'home.work.draftActions',
    defaultMessage: '{count, plural, one {draft action not sent} other {draft actions not sent}}',
  },
  minutesToCirculate: {
    id: 'home.work.minutesToCirculate',
    defaultMessage: '{count, plural, one {minutes ready to circulate} other {minutes ready to circulate}}',
  },
})

export const cwv = defineMessages<{
  title: TermValues
  open: TermValues
  next: { when: string }
}>({
  title: { id: 'home.work.title', defaultMessage: 'Your {forum} work' },
  open: { id: 'home.work.open', defaultMessage: 'Open the {forum}' },
  next: { id: 'home.work.next', defaultMessage: 'Next meeting: {when}' },
})
