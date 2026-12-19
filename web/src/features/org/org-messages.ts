import { defineMessages, type IntlShape, type NoMessageValues } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'
import { isProblem } from '@/api/http'
import { formMessages } from '@/components/ui/form'
import { orgToday } from '@/lib/org-today'

/** Strings shared by the org screens (design E04 §13). */
export const om = defineMessages({
  title: { id: 'org.title', defaultMessage: 'Organisation' },
  unitPath: { id: 'org.unitPath', defaultMessage: 'Unit path' },
  emptyLead: { id: 'org.empty.lead', defaultMessage: 'Start with your legal entity and its top unit.' },
  filterPlaceholder: { id: 'org.filter.placeholder', defaultMessage: 'Search name or code…' },
  code: { id: 'org.code', defaultMessage: 'Code' },
  name: { id: 'org.name', defaultMessage: 'Name' },
  colPosition: { id: 'org.col.position', defaultMessage: 'Position' },
  colHolder: { id: 'org.col.holder', defaultMessage: 'Held by' },
  colSince: { id: 'org.col.since', defaultMessage: 'Since' },
  head: { id: 'org.head', defaultMessage: 'Head' },
  vacant: { id: 'org.vacant', defaultMessage: 'Vacant' },
  addEntity: { id: 'org.addEntity', defaultMessage: 'Add legal entity' },
  rename: { id: 'org.rename', defaultMessage: 'Rename' },
  move: { id: 'org.move', defaultMessage: 'Move' },
  close: { id: 'org.close', defaultMessage: 'Close' },
  edit: { id: 'org.edit', defaultMessage: 'Edit' },
  save: { id: 'org.save', defaultMessage: 'Save' },
  newTopUnit: { id: 'org.newTopUnit', defaultMessage: 'New top unit' },
  moveLead: { id: 'org.moveLead', defaultMessage: 'Its sub-units and positions move with it.' },
  newParent: { id: 'org.newParent', defaultMessage: 'New parent unit' },
  searchUnits: { id: 'org.searchUnits', defaultMessage: 'Search units' },
  noUnits: { id: 'org.noUnits', defaultMessage: 'No units found.' },
  closeLead: {
    id: 'org.closeLead',
    defaultMessage: 'It stays in the history. Give the first day it no longer exists.',
  },
  closeDate: { id: 'org.closeDate', defaultMessage: 'Closes on' },
  positionTitle: { id: 'org.positionTitle', defaultMessage: 'Title' },
  headOfUnit: { id: 'org.headOfUnit', defaultMessage: 'Head of the unit' },
  editPosition: { id: 'org.editPosition', defaultMessage: 'Edit position' },
  holders: { id: 'org.holders', defaultMessage: 'Held by, over time' },
  holdersCaption: { id: 'org.holders.caption', defaultMessage: 'Who held this position' },
  noHolders: { id: 'org.holders.none', defaultMessage: 'Nobody has held this position yet.' },
  noHoldersLead: {
    id: 'org.holders.none.lead',
    defaultMessage: 'Everyone who holds it, now and before, appears here.',
  },
  colPerson: { id: 'org.col.person', defaultMessage: 'Person' },
  colFrom: { id: 'org.col.from', defaultMessage: 'From' },
  colUntil: { id: 'org.col.until', defaultMessage: 'Until' },
  colStatus: { id: 'org.col.status', defaultMessage: 'Status' },
  colActions: { id: 'org.col.actions', defaultMessage: 'Actions' },
  ongoing: { id: 'org.ongoing', defaultMessage: 'Ongoing' },
  cancelled: { id: 'org.cancelled', defaultMessage: 'Cancelled' },
  current: { id: 'org.current', defaultMessage: 'Current' },
  past: { id: 'org.past', defaultMessage: 'Past' },
  upcoming: { id: 'org.upcoming', defaultMessage: 'Upcoming' },
  assign: { id: 'org.assign', defaultMessage: 'Assign person' },
  person: { id: 'org.person', defaultMessage: 'Person' },
  fromDate: { id: 'org.fromDate', defaultMessage: 'From' },
  end: { id: 'org.end', defaultMessage: 'End' },
  endDate: { id: 'org.endDate', defaultMessage: 'First day without the position' },
  cancelAssignment: { id: 'org.cancelAssignment', defaultMessage: 'Cancel record' },
  cancelAssignmentLead: {
    id: 'org.cancelAssignmentLead',
    defaultMessage: 'Use this for an assignment entered by mistake. It stays visible as cancelled.',
  },
  keep: { id: 'org.keep', defaultMessage: 'Keep' },
  reportsTo: { id: 'org.reportsTo', defaultMessage: 'Reports to' },
  reportsToNone: { id: 'org.reportsTo.none', defaultMessage: 'Reports to nobody' },
  changeLine: { id: 'org.changeLine', defaultMessage: 'Change reporting line' },
  linePosition: { id: 'org.linePosition', defaultMessage: 'Position' },
  history: { id: 'org.history', defaultMessage: 'Change history' },
  historyCaption: { id: 'org.history.caption', defaultMessage: 'Changes, newest first' },
  historyEmpty: { id: 'org.history.empty', defaultMessage: 'No changes recorded.' },
  historyEmptyLead: {
    id: 'org.history.empty.lead',
    defaultMessage: 'Every change appears here, with who made it and when.',
  },
  system: { id: 'org.history.system', defaultMessage: 'System' },
  colWhen: { id: 'org.col.when', defaultMessage: 'When' },
  colChange: { id: 'org.col.change', defaultMessage: 'Change' },
  colBy: { id: 'org.col.by', defaultMessage: 'By' },
  saved: { id: 'org.saved', defaultMessage: 'Saved.' },
  unit: { id: 'org.unit', defaultMessage: 'Unit' },
  failed: { id: 'org.failed', defaultMessage: 'That did not work. Try again.' },
  changed: { id: 'org.refused.changed', defaultMessage: 'Someone changed this meanwhile. It was reloaded.' },
  forbidden: { id: 'org.refused.forbidden', defaultMessage: 'You cannot change this part of the organisation.' },
  OVERLAP: { id: 'org.refused.overlap', defaultMessage: 'Someone else holds this position in that period.' },
  USER_OVERLAP: { id: 'org.refused.userOverlap', defaultMessage: 'This person holds another position in that period.' },
  USER_INACTIVE: { id: 'org.refused.userInactive', defaultMessage: 'This person’s account is not active.' },
  DATES: { id: 'org.refused.dates', defaultMessage: 'Those dates do not fit.' },
  CYCLE: { id: 'org.refused.cycle', defaultMessage: 'That would make it its own parent or manager.' },
  NOT_EMPTY: { id: 'org.refused.notEmpty', defaultMessage: 'Close or end what is still inside it first.' },
  DUPLICATE_CODE: { id: 'org.refused.duplicateCode', defaultMessage: 'Another open unit or position has this code.' },
  HEAD_TAKEN: { id: 'org.refused.headTaken', defaultMessage: 'The unit already has a head position.' },
  CLOSED: { id: 'org.refused.closed', defaultMessage: 'It is closed on that date.' },
  OTHER_ENTITY: { id: 'org.refused.otherEntity', defaultMessage: 'Units can only move within their legal entity.' },
  CANCELLED: { id: 'org.refused.cancelled', defaultMessage: 'A cancelled record cannot change.' },
  closed: { id: 'org.closed', defaultMessage: 'Closed' },
  nobody: { id: 'org.nobody', defaultMessage: 'Nobody' },
  lineLead: { id: 'org.lineLead', defaultMessage: 'The current line ends where the new one starts.' },
})

/** Strings with values, typed so every placeholder gets one. */
export const omv = defineMessages<{
  since: { date: string }
  closedOn: { date: string }
  newUnitUnder: { parent: string }
  moveTitle: { name: string }
  closeTitle: { name: string }
  newPosition: { unit: string }
  assignTitle: { position: string }
  endTitle: { name: string }
  lineTitle: { position: string }
  backToUnit: { unit: string }
  unitWithCode: { name: string; code: string }
  codeValue: { code: string }
  vacantSince: { date: string }
  cancelRecordTitle: { name: string }
  rowActions: { name: string }
}>({
  since: { id: 'org.since', defaultMessage: 'Since {date}' },
  closedOn: { id: 'org.closedOn', defaultMessage: 'Closed on {date}' },
  newUnitUnder: { id: 'org.newUnitUnder', defaultMessage: 'New unit under {parent}' },
  moveTitle: { id: 'org.moveTitle', defaultMessage: 'Move {name}' },
  closeTitle: { id: 'org.closeTitle', defaultMessage: 'Close {name}' },
  newPosition: { id: 'org.newPosition', defaultMessage: 'New position in {unit}' },
  assignTitle: { id: 'org.assignTitle', defaultMessage: 'Assign a person to {position}' },
  endTitle: { id: 'org.endTitle', defaultMessage: 'End {name}’s assignment' },
  lineTitle: { id: 'org.lineTitle', defaultMessage: 'Who does {position} report to?' },
  backToUnit: { id: 'org.backToUnit', defaultMessage: 'Back to {unit}' },
  unitWithCode: { id: 'org.unitWithCode', defaultMessage: '{name} ({code})' },
  codeValue: { id: 'org.codeValue', defaultMessage: 'Code {code}' },
  vacantSince: { id: 'org.vacantSince', defaultMessage: 'Vacant since {date}' },
  cancelRecordTitle: { id: 'org.cancelRecordTitle', defaultMessage: 'Cancel {name}’s record?' },
  rowActions: { id: 'org.rowActions', defaultMessage: 'Actions for {name}' },
})

/**
 * Labelled counts (E06-D18): the term is the label and the number its value (formatted by the caller), never "5 {positions}" (ADR-0032 forbids
 * counting with a term, whose plural the organisation chooses).
 */
export const omc = defineMessages<{
  positionsCount: TermValues
  vacantCount: { count: string }
  subUnitsCount: TermValues
}>({
  positionsCount: { id: 'org.count.positions', defaultMessage: '{Positions}: {count}' },
  vacantCount: { id: 'org.count.vacant', defaultMessage: 'Vacant: {count}' },
  subUnitsCount: {
    id: 'org.count.subUnits',
    defaultMessage: '{unitGender, select, other {Sub-{units}}}: {count}',
  },
})

/** The change history in words (E06-e): what happened to the unit, the position, its holders and its line. */
export const omh = defineMessages<{
  renamed: { old: string; new: string }
  codeChanged: { old: string; new: string }
  titleChanged: { old: string; new: string }
  madeHead: NoMessageValues
  noLongerHead: NoMessageValues
  movedFrom: { old: string; new: string }
  closedOn: { date: string }
  reopened: NoMessageValues
  assigned: { person: string; date: string }
  assignmentEnded: { person: string; date: string }
  assignmentDates: { person: string; from: string; until: string }
  assignmentCancelled: { person: string }
  lineCreated: { position: string; date: string }
  lineEnded: { position: string; date: string }
  lineDates: { position: string; from: string; until: string }
  lineCancelled: { position: string }
  someone: NoMessageValues
  anotherPosition: NoMessageValues
}>({
  renamed: { id: 'org.history.renamed', defaultMessage: 'Renamed from {old} to {new}' },
  codeChanged: { id: 'org.history.codeChanged', defaultMessage: 'Code changed from {old} to {new}' },
  titleChanged: { id: 'org.history.titleChanged', defaultMessage: 'Title changed from {old} to {new}' },
  madeHead: { id: 'org.history.madeHead', defaultMessage: 'Made the head of the unit' },
  noLongerHead: { id: 'org.history.noLongerHead', defaultMessage: 'No longer the head of the unit' },
  movedFrom: { id: 'org.history.movedFrom', defaultMessage: 'Moved from {old} to {new}' },
  closedOn: { id: 'org.history.closedOn', defaultMessage: 'Closed on {date}' },
  reopened: { id: 'org.history.reopened', defaultMessage: 'Reopened' },
  assigned: { id: 'org.history.assigned', defaultMessage: '{person} assigned from {date}' },
  assignmentEnded: { id: 'org.history.assignmentEnded', defaultMessage: '{person}’s assignment ended, until {date}' },
  assignmentDates: {
    id: 'org.history.assignmentDates',
    defaultMessage: '{person}’s dates changed: from {from}, until {until}',
  },
  assignmentCancelled: { id: 'org.history.assignmentCancelled', defaultMessage: '{person}’s record cancelled' },
  lineCreated: { id: 'org.history.lineCreated', defaultMessage: 'Reports to {position} from {date}' },
  lineEnded: { id: 'org.history.lineEnded', defaultMessage: 'Reporting line to {position} ended, until {date}' },
  lineDates: {
    id: 'org.history.lineDates',
    defaultMessage: 'Reporting line to {position} changed: from {from}, until {until}',
  },
  lineCancelled: { id: 'org.history.lineCancelled', defaultMessage: 'Reporting line to {position} cancelled' },
  someone: { id: 'org.history.someone', defaultMessage: 'Someone' },
  anotherPosition: { id: 'org.history.anotherPosition', defaultMessage: 'another position' },
})

const REASONS = [
  'OVERLAP',
  'USER_OVERLAP',
  'USER_INACTIVE',
  'DATES',
  'CYCLE',
  'NOT_EMPTY',
  'DUPLICATE_CODE',
  'HEAD_TAKEN',
  'CLOSED',
  'OTHER_ENTITY',
  'CANCELLED',
] as const

/** The message for a failed org change: a refusal reason, a lost race, missing access, or a generic failure. */
export function orgProblemMessage(intl: IntlShape, error: unknown): string {
  if (!isProblem(error)) return intl.formatMessage(om.failed)
  const reason = REASONS.find((r) => r === error.reason)
  if (reason) return intl.formatMessage(om[reason])
  if (error.status === 412) return intl.formatMessage(om.changed)
  if (error.status === 403) return intl.formatMessage(om.forbidden)
  if (error.status === 400 && error.detail) return error.detail
  return intl.formatMessage(om.failed)
}

export type OrgReason = (typeof REASONS)[number]

/**
 * A refusal for a dialog (Rules §6, E06-D21): a reason that names one of the dialog's fields goes under it
 * ([fields]: reason → field name), everything else in "Not done".
 */
export function orgRefusal(
  intl: IntlShape,
  error: unknown,
  fields: Partial<Record<OrgReason, string>> = {},
): string | { fields: Record<string, string> } {
  const message = orgProblemMessage(intl, error)
  const reason = isProblem(error) ? REASONS.find((r) => r === error.reason) : undefined
  const field = reason ? fields[reason] : undefined
  if (!field) return message
  // Under the code field a taken code is the kit's "Already in use." (owner feedback 2026-12-19: one wording).
  return { fields: { [field]: reason === 'DUPLICATE_CODE' ? intl.formatMessage(formMessages.taken) : message } }
}

/** True for a lost race (412): the page reloads what it shows before it says so. */
export function isStale(error: unknown): boolean {
  return isProblem(error) && error.status === 412
}

/** Today on the organisation's calendar, as `YYYY-MM-DD` for date fields (the server checks dates there; from the session). */
export function today(): string {
  return orgToday()
}

/**
 * Texts that name units or positions take the organisation's terms (ADR-0032, `useTerms`): `{unit}`, `{Units}`,
 * `{unitGender}` and so on. Counted phrases do not combine a number with a term. Where Arabic agrees with the term's
 * gender, the English text is wrapped in a one-branch `select` so both catalogues have the same arguments.
 */
type OrgTermMessage =
  | 'lead'
  | 'treeLabel'
  | 'filter'
  | 'noMatch'
  | 'empty'
  | 'positions'
  | 'positionsCaption'
  | 'noPositions'
  | 'noPositionsLead'
  | 'addUnit'
  | 'addRoot'
  | 'addPosition'
  | 'subUnits'
  | 'moreForUnit'
  | 'moreForPosition'

export const omt = defineMessages<Record<OrgTermMessage, TermValues>>({
  lead: { id: 'org.lead', defaultMessage: '{Units}, {positions} and who holds them.' },
  treeLabel: { id: 'org.tree', defaultMessage: '{Units}' },
  filter: { id: 'org.filter', defaultMessage: 'Search {units}' },
  noMatch: { id: 'org.filter.none', defaultMessage: '{unitGender, select, other {No {unit} matches.}}' },
  empty: { id: 'org.empty', defaultMessage: 'No {units} yet.' },
  positions: { id: 'org.positions', defaultMessage: '{Positions}' },
  positionsCaption: { id: 'org.positions.caption', defaultMessage: '{Positions} of the {unit}' },
  noPositions: {
    id: 'org.positions.none',
    defaultMessage: '{unitGender, select, other {No {positions} in this {unit}.}}',
  },
  noPositionsLead: { id: 'org.positions.none.lead', defaultMessage: '{Positions} and who holds them appear here.' },
  addUnit: { id: 'org.addUnit', defaultMessage: '{unitGender, select, other {Add sub-{unit}}}' },
  addRoot: { id: 'org.addRoot', defaultMessage: '{unitGender, select, other {Add top {unit}}}' },
  addPosition: { id: 'org.addPosition', defaultMessage: 'Add {position}' },
  subUnits: { id: 'org.subUnits', defaultMessage: '{unitGender, select, other {Sub-{units}}}' },
  moreForUnit: { id: 'org.moreForUnit', defaultMessage: '{unitGender, select, other {More for this {unit}}}' },
  moreForPosition: {
    id: 'org.moreForPosition',
    defaultMessage: '{positionGender, select, other {More for this {position}}}',
  },
})
