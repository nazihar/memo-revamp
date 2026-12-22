import { defineMessages, type IntlShape } from 'react-intl'
import type { Change } from './changes'
import type { TypeSettings } from './settings'

/**
 * The voting policy's lines in the changes view (Phase 5 E05 T1, ADR-0076, design E05 §1.3). The Voting tab comes with
 * E05 T8, after the owner's board review; until then the editor carries the policy as loaded and the review lists what
 * changed. The ids are under `forumTypes.changes`, so they load with the committee-type pages.
 */
const fvc = defineMessages({
  meetingRule: { id: 'forumTypes.changes.votingMeetingRule', defaultMessage: 'Votes in meetings: carried by' },
  meetingTie: { id: 'forumTypes.changes.votingMeetingTie', defaultMessage: 'Votes in meetings: on a tie' },
  tieNotCarried: { id: 'forumTypes.changes.votingTie.notCarried', defaultMessage: 'Not carried' },
  tieChair: { id: 'forumTypes.changes.votingTie.chair', defaultMessage: 'The chair has a casting vote' },
  stepUp: { id: 'forumTypes.changes.votingStepUp', defaultMessage: 'Voting needs a fresh second factor' },
  onBehalf: {
    id: 'forumTypes.changes.votingOnBehalf',
    defaultMessage: 'Secretaries may record a member’s vote (open ballots)',
  },
  secret: { id: 'forumTypes.changes.votingSecret', defaultMessage: 'Secret ballot' },
  secretNever: { id: 'forumTypes.changes.votingSecret.never', defaultMessage: 'Never' },
  secretAllowed: { id: 'forumTypes.changes.votingSecret.allowed', defaultMessage: 'Allowed' },
  circularResolutions: {
    id: 'forumTypes.changes.votingCircularResolutions',
    defaultMessage: 'Circular resolutions allowed',
  },
  approvals: { id: 'forumTypes.changes.votingApprovals', defaultMessage: 'Approvals between meetings allowed' },
  writtenConsent: { id: 'forumTypes.changes.votingWrittenConsent', defaultMessage: 'Written consent allowed' },
  circularRule: { id: 'forumTypes.changes.votingCircularRule', defaultMessage: 'Between meetings: carried by' },
  quorumOfVotes: {
    id: 'forumTypes.changes.votingQuorumOfVotes',
    defaultMessage: 'Between meetings: responses needed',
  },
  deadline: { id: 'forumTypes.changes.votingDeadline', defaultMessage: 'Between meetings: deadline' },
  reminder: { id: 'forumTypes.changes.votingReminder', defaultMessage: 'Between meetings: reminder' },
  reminderOff: { id: 'forumTypes.changes.votingReminder.off', defaultMessage: 'Off' },
})

const fvcv = defineMessages<{
  rule: {
    kind: string
    numerator: number | string
    denominator: number | string
    count: number | string
    base: string
    abstentions: string
  }
  quorum: {
    kind: string
    numerator: number | string
    denominator: number | string
    count: number | string
    minimum: number
  }
  deadlineValue: { days: number; max: number }
  reminderValue: { hours: number }
}>({
  rule: {
    id: 'forumTypes.changes.votingRule.value',
    defaultMessage:
      '{kind, select, MAJORITY {More than half} TWO_THIRDS {Two thirds} UNANIMITY {All} FRACTION {{numerator}/{denominator}} other {At least {count}}} of {base, select, VOTES_CAST {the votes cast} ELIGIBLE_PRESENT {the eligible members present} other {the eligible members in office}}{abstentions, select, yes {, abstentions counted} other {}}',
  },
  quorum: {
    id: 'forumTypes.changes.votingQuorumOfVotes.value',
    defaultMessage:
      '{kind, select, MAJORITY {More than half} FRACTION {{numerator}/{denominator}} other {At least {count}}} of the eligible members in office, never fewer than {minimum}',
  },
  deadlineValue: {
    id: 'forumTypes.changes.votingDeadline.value',
    defaultMessage:
      '{days, plural, one {# day} other {# days}} unless changed, at most {max, plural, one {# day} other {# days}}',
  },
  reminderValue: {
    id: 'forumTypes.changes.votingReminder.value',
    defaultMessage: '{hours, plural, one {# hour} other {# hours}} before the deadline',
  },
})

type Voting = TypeSettings['voting']
type Rule = Voting['meeting']

/** The voting policy's lines (ADR-0076): the rules, the tie, the circulations and their deadlines, and the safeguards. */
export function votingChanges(
  intl: IntlShape,
  before: TypeSettings,
  after: TypeSettings,
  yesNo: (value: boolean) => string,
  changes: Change[],
) {
  const a = before.voting
  const b = after.voting
  const scalar = (id: string, what: string, x: string, y: string) => {
    if (x !== y) changes.push({ id, what, before: x, after: y })
  }
  const rule = (r: Rule) =>
    intl.formatMessage(fvcv.rule, {
      kind: r.threshold.kind,
      numerator: r.threshold.numerator ?? '?',
      denominator: r.threshold.denominator ?? '?',
      count: r.threshold.count ?? '?',
      base: r.base,
      abstentions: r.base === 'VOTES_CAST' && r.abstentionsInBase ? 'yes' : 'no',
    })
  const tie = (r: Rule) => intl.formatMessage(r.tie === 'CHAIR_CASTING' ? fvc.tieChair : fvc.tieNotCarried)
  scalar('votingMeetingRule', intl.formatMessage(fvc.meetingRule), rule(a.meeting), rule(b.meeting))
  scalar('votingMeetingTie', intl.formatMessage(fvc.meetingTie), tie(a.meeting), tie(b.meeting))
  scalar('votingStepUp', intl.formatMessage(fvc.stepUp), yesNo(a.stepUpToVote), yesNo(b.stepUpToVote))
  scalar('votingOnBehalf', intl.formatMessage(fvc.onBehalf), yesNo(a.onBehalf), yesNo(b.onBehalf))
  const secret = (v: Voting) => intl.formatMessage(v.secretBallot === 'ALLOWED' ? fvc.secretAllowed : fvc.secretNever)
  scalar('votingSecret', intl.formatMessage(fvc.secret), secret(a), secret(b))
  scalar(
    'votingCircularResolutions',
    intl.formatMessage(fvc.circularResolutions),
    yesNo(a.circularResolutions),
    yesNo(b.circularResolutions),
  )
  scalar('votingApprovals', intl.formatMessage(fvc.approvals), yesNo(a.approvals), yesNo(b.approvals))
  scalar(
    'votingWrittenConsent',
    intl.formatMessage(fvc.writtenConsent),
    yesNo(a.writtenConsent),
    yesNo(b.writtenConsent),
  )
  scalar('votingCircularRule', intl.formatMessage(fvc.circularRule), rule(a.circular), rule(b.circular))
  const quorum = (v: Voting) =>
    intl.formatMessage(fvcv.quorum, {
      kind: v.quorumOfVotes.threshold.kind ?? 'MAJORITY',
      numerator: v.quorumOfVotes.threshold.numerator ?? '?',
      denominator: v.quorumOfVotes.threshold.denominator ?? '?',
      count: v.quorumOfVotes.threshold.count ?? '?',
      minimum: v.quorumOfVotes.minimum ?? 0,
    })
  scalar('votingQuorumOfVotes', intl.formatMessage(fvc.quorumOfVotes), quorum(a), quorum(b))
  const deadline = (v: Voting) =>
    intl.formatMessage(fvcv.deadlineValue, { days: v.deadlineDays ?? 0, max: v.maxDeadlineDays ?? 0 })
  scalar('votingDeadline', intl.formatMessage(fvc.deadline), deadline(a), deadline(b))
  const reminder = (v: Voting) =>
    v.reminderHours === 0
      ? intl.formatMessage(fvc.reminderOff)
      : intl.formatMessage(fvcv.reminderValue, { hours: v.reminderHours ?? 0 })
  scalar('votingReminder', intl.formatMessage(fvc.reminder), reminder(a), reminder(b))
}
