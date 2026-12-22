import { defineMessages } from 'react-intl'

/**
 * The committee type's Voting tab (Phase 5 E05 T8, board B1, ADR-0076). The ids are under `votingPolicy`, a catalogue
 * part loaded with the committee types' pages only.
 */
export const fvm = defineMessages({
  tab: { id: 'votingPolicy.tab', defaultMessage: 'Voting' },
  meeting: { id: 'votingPolicy.meeting', defaultMessage: 'In meetings' },
  meetingLead: {
    id: 'votingPolicy.meeting.lead',
    defaultMessage: 'Votes taken during a meeting, on an item the secretary opens a vote on.',
  },
  carriedBy: { id: 'votingPolicy.carriedBy', defaultMessage: 'Carried by' },
  carriedByHint: {
    id: 'votingPolicy.carriedBy.hint',
    defaultMessage: 'A fraction is between 1/10 and 1/1; a number between 1 and 100.',
  },
  threshold: { id: 'votingPolicy.threshold', defaultMessage: 'Threshold' },
  thresholdMAJORITY: { id: 'votingPolicy.threshold.majority', defaultMessage: 'More than half' },
  thresholdTWO_THIRDS: { id: 'votingPolicy.threshold.twoThirds', defaultMessage: 'Two thirds' },
  thresholdUNANIMITY: { id: 'votingPolicy.threshold.all', defaultMessage: 'All' },
  thresholdFRACTION: { id: 'votingPolicy.threshold.fraction', defaultMessage: 'A fraction' },
  thresholdCOUNT: { id: 'votingPolicy.threshold.count', defaultMessage: 'At least a number' },
  of: { id: 'votingPolicy.of', defaultMessage: 'of' },
  base: { id: 'votingPolicy.base', defaultMessage: 'Counted out of' },
  baseVOTES_CAST: { id: 'votingPolicy.base.votesCast', defaultMessage: 'the votes cast' },
  baseELIGIBLE_PRESENT: { id: 'votingPolicy.base.present', defaultMessage: 'the eligible members present' },
  baseELIGIBLE_IN_OFFICE: { id: 'votingPolicy.base.inOffice', defaultMessage: 'the eligible members in office' },
  numerator: { id: 'votingPolicy.numerator', defaultMessage: 'Numerator' },
  denominator: { id: 'votingPolicy.denominator', defaultMessage: 'Denominator' },
  count: { id: 'votingPolicy.count', defaultMessage: 'Number' },
  abstentions: { id: 'votingPolicy.abstentions', defaultMessage: 'Abstentions' },
  abstentionsCount: { id: 'votingPolicy.abstentions.count', defaultMessage: 'Count abstentions in the votes cast' },
  abstentionsHint: {
    id: 'votingPolicy.abstentions.hint',
    defaultMessage: 'Off: an abstention is neither for nor against.',
  },
  tie: { id: 'votingPolicy.tie', defaultMessage: 'On a tie' },
  tieNotCarried: { id: 'votingPolicy.tie.notCarried', defaultMessage: 'Not carried' },
  tieChair: { id: 'votingPolicy.tie.chair', defaultMessage: 'The chair has a casting vote' },
  tieHint: {
    id: 'votingPolicy.tie.hint',
    defaultMessage:
      'The casting vote goes to the chair if they may vote on the item, otherwise to the vice-chair; with neither, a tie is not carried.',
  },
  stepUp: { id: 'votingPolicy.stepUp', defaultMessage: 'Confirming it is you' },
  stepUpCheck: { id: 'votingPolicy.stepUp.check', defaultMessage: 'Voting needs a fresh second factor' },
  stepUpHint: {
    id: 'votingPolicy.stepUp.hint',
    defaultMessage:
      'Members enter their authenticator code if they have not in the last 30 minutes. A casting vote, and a vote recorded for someone else, always ask for it.',
  },
  onBehalf: { id: 'votingPolicy.onBehalf', defaultMessage: 'For someone else' },
  onBehalfCheck: {
    id: 'votingPolicy.onBehalf.check',
    defaultMessage: 'Secretaries may record a member’s vote (open ballots)',
  },
  onBehalfHint: {
    id: 'votingPolicy.onBehalf.hint',
    defaultMessage: 'For a vote given by show of hands, on paper, by phone or by email. The member is told.',
  },
  inWords: { id: 'votingPolicy.inWords', defaultMessage: 'In words' },
  between: { id: 'votingPolicy.between', defaultMessage: 'Between meetings' },
  betweenLead: {
    id: 'votingPolicy.between.lead',
    defaultMessage:
      'Circulations: members read the papers and vote by a deadline. Never a casting vote, and the base is never “present”.',
  },
  forms: { id: 'votingPolicy.forms', defaultMessage: 'Forms allowed' },
  circularResolutions: { id: 'votingPolicy.forms.circular', defaultMessage: 'Circular resolutions allowed' },
  approvals: { id: 'votingPolicy.forms.approvals', defaultMessage: 'Approvals between meetings allowed' },
  responses: { id: 'votingPolicy.responses', defaultMessage: 'Responses needed' },
  responsesOf: {
    id: 'votingPolicy.responses.of',
    defaultMessage: 'of the eligible members in office, never fewer than',
  },
  responsesMinimum: { id: 'votingPolicy.responses.minimum', defaultMessage: 'Never fewer than' },
  responsesHint: {
    id: 'votingPolicy.responses.hint',
    defaultMessage: 'Fewer responses than this and there is no decision. 1 to 100.',
  },
  deadline: { id: 'votingPolicy.deadline', defaultMessage: 'Deadline' },
  deadlineDays: { id: 'votingPolicy.deadline.days', defaultMessage: 'Days unless changed' },
  deadlineUnless: { id: 'votingPolicy.deadline.unless', defaultMessage: 'days unless changed, at most' },
  deadlineMax: { id: 'votingPolicy.deadline.max', defaultMessage: 'At most' },
  days: { id: 'votingPolicy.days', defaultMessage: 'days' },
  deadlineHint: {
    id: 'votingPolicy.deadline.hint',
    defaultMessage: '1 to 30 days; the usual deadline is not longer than the longest.',
  },
  reminder: { id: 'votingPolicy.reminder', defaultMessage: 'Reminder' },
  reminderHours: { id: 'votingPolicy.reminder.hours', defaultMessage: 'Hours before the deadline' },
  reminderBefore: { id: 'votingPolicy.reminder.before', defaultMessage: 'hours before the deadline' },
  reminderHint: {
    id: 'votingPolicy.reminder.hint',
    defaultMessage: '0 to 168; 0 sends no reminder. The secretary can also remind by hand, at most once an hour.',
  },
  consent: { id: 'votingPolicy.consent', defaultMessage: 'Written consent' },
  consentCheck: { id: 'votingPolicy.consent.check', defaultMessage: 'Written consent allowed' },
  consentFixed: { id: 'votingPolicy.consent.fixed', defaultMessage: 'This rule is fixed.' },
  secret: { id: 'votingPolicy.secret', defaultMessage: 'Secret ballot' },
  secretLead: {
    id: 'votingPolicy.secret.lead',
    defaultMessage: 'The secretary chooses it for each vote, when the type allows it.',
  },
  secretNever: { id: 'votingPolicy.secret.never', defaultMessage: 'Never' },
  secretAllowed: { id: 'votingPolicy.secret.allowed', defaultMessage: 'Allowed' },
  secretNote: {
    id: 'votingPolicy.secret.note',
    defaultMessage:
      'Only the counts are shown, during and after the vote, and the decision names nobody. Nobody can record a vote for someone else. With fewer than 3 voters the secretary is warned: the result can show how each voted.',
  },
  tryIt: { id: 'votingPolicy.try', defaultMessage: 'Try it' },
  tryLead: {
    id: 'votingPolicy.try.lead',
    defaultMessage: 'Sample numbers only; nothing is saved. The result comes from the server, as the vote will.',
  },
  tryRule: { id: 'votingPolicy.try.rule', defaultMessage: 'Rule' },
  tryMayVote: { id: 'votingPolicy.try.mayVote', defaultMessage: 'May vote' },
  tryFor: { id: 'votingPolicy.try.for', defaultMessage: 'For' },
  tryAgainst: { id: 'votingPolicy.try.against', defaultMessage: 'Against' },
  tryAbstain: { id: 'votingPolicy.try.abstain', defaultMessage: 'Abstain' },
  tryProblem: {
    id: 'votingPolicy.try.problem',
    defaultMessage: 'Fix the rule or the numbers: no more ballots than may vote.',
  },
})

/** Words with values. */
export const fvv = defineMessages<{
  tryResult: { outcome: string; for: number; needed: number; base: number; basis: string; tie: string }
  tryNoQuorum: { responses: number; needed: number }
}>({
  tryResult: {
    id: 'votingPolicy.try.result',
    defaultMessage:
      '{outcome, select, CARRIED {Carried.} other {Not carried.}} {for, number} for; {needed, number} of {base, number} {basis, select, VOTES_CAST {votes cast} ELIGIBLE_PRESENT {present} other {in office}} needed.{tie, select, yes { A tie.} other {}}',
  },
  tryNoQuorum: {
    id: 'votingPolicy.try.noQuorum',
    defaultMessage: 'No decision: {responses, number} responded; {needed, number} responses were needed.',
  },
})
