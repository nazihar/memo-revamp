import { defineMessages, type IntlShape } from 'react-intl'
import type { PassRule, QuorumOfVotes } from '@/api/generated/types.gen'

/**
 * A vote's pass rule in words (Phase 5 E05 T8, design §1.3 "the plain-language echo"; boards B1–B5): "Carried when more
 * than half of the votes cast are For; abstentions are not counted. On a tie, the chair gives a casting vote." The ids
 * are under `votingRule`, a catalogue part of its own, since the vote panel, the vote card, a circulation and the
 * committee type's Voting tab all read them.
 */
const rw = defineMessages({
  tieCasting: { id: 'votingRule.tie.casting', defaultMessage: 'On a tie, the chair gives a casting vote.' },
  tieNotCarried: { id: 'votingRule.tie.notCarried', defaultMessage: 'A tie is not carried.' },
  consent: {
    id: 'votingRule.consent',
    defaultMessage:
      'Carried only when every eligible member in office consents, and they would form a quorum. Nobody abstains.',
  },
})

const rwv = defineMessages<{
  rule: {
    kind: string
    numerator: number
    denominator: number
    count: number
    base: string
    abstentions: string
  }
  quorum: { kind: string; numerator: number; denominator: number; count: number; minimum: number }
}>({
  rule: {
    id: 'votingRule.rule',
    defaultMessage:
      'Carried when {kind, select, MAJORITY {more than half} TWO_THIRDS {at least two thirds} UNANIMITY {all} FRACTION {at least {numerator}/{denominator}} other {at least {count}}} of {base, select, VOTES_CAST {the votes cast are For} ELIGIBLE_PRESENT {the eligible members present vote For} other {the eligible members in office vote For}}{abstentions, select, counted {; abstentions count among the votes cast} uncounted {; abstentions are not counted} other {}}.',
  },
  quorum: {
    id: 'votingRule.quorumOfVotes',
    defaultMessage:
      '{kind, select, MAJORITY {More than half} FRACTION {At least {numerator}/{denominator}} other {At least {count}}} of them must respond, and never fewer than {minimum}, or there is no decision.',
  },
})

/** The threshold and base of [rule] in one sentence, with what abstentions do where the votes cast are the base. */
export function ruleSentence(intl: IntlShape, rule: PassRule): string {
  return intl.formatMessage(rwv.rule, {
    kind: rule.threshold.kind,
    numerator: rule.threshold.numerator ?? 0,
    denominator: rule.threshold.denominator ?? 0,
    count: rule.threshold.count ?? 0,
    base: rule.base,
    abstentions: rule.base === 'VOTES_CAST' ? (rule.abstentionsInBase ? 'counted' : 'uncounted') : 'none',
  })
}

/** What a tie does under [rule]. */
export function tieSentence(intl: IntlShape, rule: PassRule): string {
  return intl.formatMessage(rule.tie === 'CHAIR_CASTING' ? rw.tieCasting : rw.tieNotCarried)
}

/** The rule and, in a meeting, what a tie does: the line under a motion. */
export function ruleLine(intl: IntlShape, rule: PassRule, meeting: boolean): string {
  return meeting ? `${ruleSentence(intl, rule)} ${tieSentence(intl, rule)}` : ruleSentence(intl, rule)
}

/** How many of the eligible must respond to a circulation before anything is decided. */
export function quorumOfVotesSentence(intl: IntlShape, quorum: QuorumOfVotes): string {
  return intl.formatMessage(rwv.quorum, {
    kind: quorum.threshold.kind ?? 'MAJORITY',
    numerator: quorum.threshold.numerator ?? 0,
    denominator: quorum.threshold.denominator ?? 0,
    count: quorum.threshold.count ?? 0,
    minimum: quorum.minimum,
  })
}

/** Written consent's fixed rule. */
export function consentSentence(intl: IntlShape): string {
  return intl.formatMessage(rw.consent)
}
