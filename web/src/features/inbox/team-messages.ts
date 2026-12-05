import { defineMessages } from 'react-intl'

/**
 * The Team tab (redesign E04 design §4.5; Phase 3 E05 flow I): its filters, the line above the table, the columns, the
 * due chip and Reassign. They load with `/inbox` (the `inbox` catalogue part).
 */
export const tm = defineMessages({
  noTeam: {
    id: 'inbox.team.none',
    defaultMessage: 'The team view is for unit heads and people given it. You do not oversee a unit.',
  },
  noun: { id: 'inbox.team.noun', defaultMessage: 'team tasks' },
  filterUnit: { id: 'inbox.team.filter.unit', defaultMessage: 'Unit' },
  filterAllUnits: { id: 'inbox.team.filter.allTeams', defaultMessage: 'All the units I oversee' },
  searchUnits: { id: 'inbox.team.filter.search', defaultMessage: 'Search units' },
  noUnits: { id: 'inbox.team.filter.none', defaultMessage: 'No units found.' },
  filterStatus: { id: 'inbox.team.filter.status', defaultMessage: 'Status' },
  statusPending: { id: 'inbox.team.status.pending', defaultMessage: 'Pending' },
  statusOverdue: { id: 'inbox.team.status.overdue', defaultMessage: 'Overdue' },
  filterPerson: { id: 'inbox.team.filter.person', defaultMessage: 'Person' },
  /** The Person filter's value when the address names someone whose name the page has not seen (a link, a reload). */
  personChosen: { id: 'inbox.team.filter.personChosen', defaultMessage: 'Chosen person' },
  colMemo: { id: 'inbox.team.col.memo', defaultMessage: 'Memo' },
  colHeldBy: { id: 'inbox.team.col.heldBy', defaultMessage: 'Held by' },
  colDue: { id: 'inbox.team.col.due', defaultMessage: 'Due' },
  colWaiting: { id: 'inbox.team.col.waiting', defaultMessage: 'Waiting' },
  noDue: { id: 'inbox.team.noDue', defaultMessage: 'No due time' },
  restrictedNoUnit: {
    id: 'inbox.team.restricted.noUnit',
    defaultMessage: 'You are not cleared to read it; you can still reassign the task.',
  },
  empty: { id: 'inbox.team.empty', defaultMessage: 'No task matches.' },
  emptyText: { id: 'inbox.team.empty.text', defaultMessage: 'Change the unit, status or person to see more.' },
  dueTomorrow: { id: 'inbox.team.due.tomorrow', defaultMessage: 'Due tomorrow' },
  reassign: { id: 'inbox.bulk.reassign', defaultMessage: 'Reassign…' },

  reassignTitle: { id: 'inbox.reassign.title', defaultMessage: 'Reassign the selected tasks' },
  reassignTo: { id: 'inbox.reassign.to', defaultMessage: 'New person' },
  reassignReason: { id: 'inbox.reassign.reason', defaultMessage: 'Reason' },
  reassignReasonHint: {
    id: 'inbox.reassign.reasonHint',
    defaultMessage: 'Both people are told, and the reason goes into the memo’s history.',
  },
  reassignPersonRequired: { id: 'inbox.reassign.personRequired', defaultMessage: 'Choose the new person.' },
  reassignReasonRequired: { id: 'inbox.reassign.reasonRequired', defaultMessage: 'A reason is required.' },
  reassignConfirm: { id: 'inbox.reassign.confirm', defaultMessage: 'Reassign' },
})

/** The Team tab's messages with values. */
export const tmv = defineMessages<{
  line: { total: number; overdue: number }
  holderStep: { name: string; step: string }
  referenceUnit: { reference: string; unit: string }
  restricted: { unit: string }
  waiting: { days: number }
  overdueDays: { days: number }
  overdueSince: { time: string }
  dueToday: { time: string }
  dueInDays: { days: number }
  dueOn: { date: string }
  reassignLead: { count: number }
}>({
  line: {
    id: 'inbox.team.line',
    defaultMessage:
      '{total, plural, one {# task} other {# tasks}} · {overdue, number} overdue · overdue first, then by due time',
  },
  holderStep: { id: 'inbox.team.holderStep', defaultMessage: '{name} · {step}' },
  referenceUnit: { id: 'inbox.team.referenceUnit', defaultMessage: '{reference} · {unit}' },
  restricted: {
    id: 'inbox.team.restricted',
    defaultMessage: '{unit} · you are not cleared to read it; you can still reassign the task',
  },
  waiting: {
    id: 'inbox.team.waiting',
    defaultMessage:
      '{days, plural, =0 {Waiting since today} one {Waiting # working day} other {Waiting # working days}}',
  },
  overdueDays: {
    id: 'inbox.team.due.overdueDays',
    defaultMessage: '{days, plural, one {Overdue # day} other {Overdue # days}}',
  },
  overdueSince: { id: 'inbox.team.due.overdueSince', defaultMessage: 'Overdue since {time}' },
  dueToday: { id: 'inbox.team.due.today', defaultMessage: 'Due today, {time}' },
  dueInDays: {
    id: 'inbox.team.due.inDays',
    defaultMessage: '{days, plural, one {Due in # day} other {Due in # days}}',
  },
  dueOn: { id: 'inbox.team.due.on', defaultMessage: 'Due {date}' },
  reassignLead: {
    id: 'inbox.reassign.lead',
    defaultMessage:
      '{count, plural, one {The task goes} other {The # tasks go}} to the person you choose. You confirm it is you before it is done.',
  },
})
