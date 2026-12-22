// The server's field paths in words, for the versioned editor's "Fix these before saving:" (redesign E09 T12, design
// §4.8, research Q5). The committee type API names a field three ways: dotted with indexes ("quorum.threshold.count",
// "memberAttributes[0].key"), slashed ("minutes/circulationWorkingDays", "actions/amberWorkingDays") and bare ("name",
// "outcomes"). Each reads as "{tab}, {field}" ("Quorum, Never fewer than"), so the reader knows which tab to open.
import type { IntlShape, MessageDescriptor } from 'react-intl'
import { tm } from '@/features/meetings/agenda/template-messages'
import type { TermValues } from '@/features/terms/terms'
import { fam } from './actions-messages'
import { fbk } from './book-policy-messages'
import { meaningLabels } from './labels'
import { ft, ftv, ftwv } from './messages'
import { fmm } from './minutes-messages'
import type { TypeSettings } from './settings'
import { fvm } from './voting-messages'

type Fields = Readonly<Partial<Record<string, MessageDescriptor>>>

/** Each part of the version: its tab, and its fields by the path's second segment. */
const PARTS: Readonly<Record<string, { tab: MessageDescriptor; fields: Fields }>> = {
  quorum: {
    tab: ft.tabQuorum,
    fields: {
      counts: ft.whoCounts,
      basis: ft.outOf,
      seats: ft.seats,
      threshold: ft.howMany,
      minimum: ft.minimum,
      required: ft.mustInclude,
      composition: ft.ofThosePresent,
    },
  },
  termPolicy: {
    tab: ft.tabTerms,
    fields: { termMonths: ft.termMonths, maxTerms: ft.maxTerms, reminderDays: ft.reminders },
  },
  submissionPolicy: {
    tab: ft.tabTerms,
    fields: { deadlineWorkingDays: ft.deadline, lateMode: ft.lateMode, triageWorkingDays: ft.triage },
  },
  agenda: { tab: tm.tab, fields: { sections: tm.standard } },
  meetings: {
    tab: ft.tabMeetings,
    fields: {
      invitationTitle: ft.meetingsTitle,
      neutralTitle: ft.meetingsNeutralTitle,
      replyDeadlineWorkingDays: ft.meetingsDeadline,
      replyReminder: ft.meetingsReplyReminder,
      meetingReminder: ft.meetingsMeetingReminder,
      quorumOverride: ft.meetingsOverride,
    },
  },
  minutes: {
    tab: fmm.tab,
    fields: {
      approval: fmm.approval,
      circulationWorkingDays: fmm.circulationDays,
      draftWorkingDays: fmm.draftDays,
      memoResumes: fmm.memoResumes,
      resolutionNumbering: fmm.numbers,
      templateFileId: fmm.template,
    },
  },
  voting: {
    tab: fvm.tab,
    fields: {
      meeting: fvm.meeting,
      circular: fvm.between,
      quorumOfVotes: fvm.responses,
      deadlineDays: fvm.deadline,
      maxDeadlineDays: fvm.deadline,
      reminderHours: fvm.reminder,
    },
  },
  book: { tab: fbk.title, fields: { members: fbk.members, idleMinutes: fbk.idle } },
  actions: {
    tab: fam.tab,
    fields: {
      amberWorkingDays: fam.amber,
      staleWorkingDays: fam.stale,
      dueChange: fam.dueChange,
      verifiedBy: fam.verifiedBy,
      evidenceRequired: fam.evidence,
      defaultDue: fam.defaultDue,
      defaultDueWorkingDays: fam.defaultDays,
      updateRequestWorkingDays: fam.updates,
      definitionKey: fam.definition,
    },
  },
}

/** The Policy tab's own fields, named bare. */
const POLICY: Fields = {
  name: ft.name,
  description: ft.description,
  defaultClassificationId: ft.classification,
  retention: ft.retention,
  memberAttributes: ft.attributes,
}

/** A path's segments: "memberAttributes[0].key" → memberAttributes, 0, key; "minutes/draftWorkingDays" → minutes, … */
export function pathSegments(field: string): string[] {
  return field.split(/[./[\]]+/).filter(Boolean)
}

/** "{tab}, {field}" for a server's field path; undefined for a path this editor does not know (the message alone). */
export function fieldLabel(
  intl: IntlShape,
  terms: TermValues,
  settings: TypeSettings,
  field: string,
): string | undefined {
  const [top, second] = pathSegments(field)
  if (!top) return undefined
  const both = (tab: MessageDescriptor, name: string) =>
    intl.formatMessage(ftwv.fieldInTab, { tab: intl.formatMessage(tab), field: name })

  const policy = POLICY[top]
  if (policy) {
    const attribute =
      top === 'memberAttributes' && second !== undefined ? settings.memberAttributes[Number(second)] : undefined
    const name = attribute
      ? intl.formatMessage(ftv.whatAttribute, { label: attribute.label || attribute.key })
      : intl.formatMessage(policy)
    return both(ft.tabPolicy, name)
  }
  if (top === 'outcomes') {
    const outcome = second === undefined ? undefined : settings.outcomes[Number(second)]
    return outcome
      ? both(ft.tabOutcomes, intl.formatMessage(meaningLabels[outcome.kind], terms))
      : intl.formatMessage(ft.tabOutcomes)
  }
  const part = PARTS[top]
  if (!part) return undefined
  const name = second === undefined ? undefined : part.fields[second]
  return name ? both(part.tab, intl.formatMessage(name)) : intl.formatMessage(part.tab)
}
