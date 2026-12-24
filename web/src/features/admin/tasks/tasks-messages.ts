import { defineMessages } from 'react-intl'

/**
 * Open tasks and its dialogs (redesign E07 T3, design §4.1, the Tasks boards). The ids keep the `workflowTasks`
 * prefix the page had, so their translations stay; the `admin` catalogue part holds them.
 */
export const tm = defineMessages({
  title: { id: 'workflowTasks.title', defaultMessage: 'Open tasks' },
  lead: {
    id: 'workflowTasks.lead',
    defaultMessage: 'Give a task to someone else when its approver cannot act, for example after they left.',
  },
  substitutions: { id: 'workflowTasks.substitutions', defaultMessage: 'Substitutions' },
  tabs: { id: 'workflowTasks.tabs', defaultMessage: 'Show' },
  tabOpen: { id: 'workflowTasks.filter.open', defaultMessage: 'All open tasks' },
  tabBlocked: { id: 'workflowTasks.filter.blocked', defaultMessage: 'Waiting for reassignment' },
  tabOverdue: { id: 'workflowTasks.filter.overdue', defaultMessage: 'Overdue' },
  search: { id: 'workflowTasks.search', defaultMessage: 'Search open tasks' },
  searchPlaceholder: { id: 'workflowTasks.search.placeholder', defaultMessage: 'Search title or number…' },
  dueOVERDUE: { id: 'workflowTasks.due.overdue', defaultMessage: 'Overdue' },
  dueSOON: { id: 'workflowTasks.due.soon', defaultMessage: 'Due soon' },
  dueLATER: { id: 'workflowTasks.due.later', defaultMessage: 'Later' },
  dueNONE: { id: 'workflowTasks.due.none', defaultMessage: 'No due date' },
  noMatchFilters: { id: 'workflowTasks.noMatch.filters', defaultMessage: 'Try other words or filters.' },
  typeFilter: { id: 'workflowTasks.typeFilter', defaultMessage: 'Memo type' },
  approverFilter: { id: 'workflowTasks.approverFilter', defaultMessage: 'Approver' },
  caption: { id: 'workflowTasks.caption', defaultMessage: 'Open workflow tasks' },
  colMemo: { id: 'workflowTasks.col.memo', defaultMessage: 'Memo' },
  colType: { id: 'workflowTasks.col.type', defaultMessage: 'Type' },
  colAssignee: { id: 'workflowTasks.col.assignee', defaultMessage: 'Approver' },
  colSince: { id: 'workflowTasks.col.since', defaultMessage: 'Waiting since' },
  colDue: { id: 'workflowTasks.col.due', defaultMessage: 'Due' },
  colActions: { id: 'workflowTasks.col.actions', defaultMessage: 'Actions' },
  restrictedHint: { id: 'workflowTasks.restrictedHint', defaultMessage: 'You can reassign it without reading it.' },
  noDue: { id: 'workflowTasks.noDue', defaultMessage: 'No due date' },
  nobody: { id: 'workflowTasks.nobody', defaultMessage: 'Nobody yet' },
  note: {
    id: 'workflowTasks.note',
    defaultMessage: 'Tasks waiting for reassignment come first. Both approvers are told when a task moves.',
  },
  emptyTitle: { id: 'workflowTasks.emptyTitle', defaultMessage: 'No task is open.' },
  emptyLead: {
    id: 'workflowTasks.emptyLead',
    defaultMessage: 'Tasks show here while they wait for their approvers.',
  },
  noMatch: { id: 'workflowTasks.empty', defaultMessage: 'No task matches.' },
  noMatchBlocked: {
    id: 'workflowTasks.noMatch.blocked',
    defaultMessage: 'Nothing is waiting for reassignment right now.',
  },
  noMatchOverdue: { id: 'workflowTasks.noMatch.overdue', defaultMessage: 'No task is overdue.' },
  noMatchApprover: { id: 'workflowTasks.noMatch.approver', defaultMessage: 'This approver has no task here.' },
  NO_CLEARANCE: { id: 'workflowTasks.blocked.clearance', defaultMessage: 'Not cleared' },
  INACTIVE: { id: 'workflowTasks.blocked.inactive', defaultMessage: 'Cannot sign in' },
  UNRESOLVED: { id: 'workflowTasks.blocked.unresolved', defaultMessage: 'Nobody found for this step' },
  reassign: { id: 'workflowTasks.reassign', defaultMessage: 'Reassign' },
  release: { id: 'workflowTasks.release', defaultMessage: 'Release' },
  releaseHint: {
    id: 'workflowTasks.releaseHint',
    defaultMessage: 'For a step someone claimed from a queue: give it back to the queue.',
  },
  // The Reassign dialog.
  reassignLead: {
    id: 'workflowTasks.reassignLead',
    defaultMessage: 'The new approver must be active and cleared for the memo. Both approvers are told.',
  },
  factMemo: { id: 'workflowTasks.fact.memo', defaultMessage: 'Memo' },
  factNowWith: { id: 'workflowTasks.fact.nowWith', defaultMessage: 'Now with' },
  newAssignee: { id: 'workflowTasks.newAssignee', defaultMessage: 'New approver' },
  findPerson: { id: 'workflowTasks.findPerson', defaultMessage: 'Find a person' },
  typeTwo: { id: 'workflowTasks.typeTwo', defaultMessage: 'Type at least two letters of a name or title.' },
  searching: { id: 'workflowTasks.searching', defaultMessage: 'Searching…' },
  nobodyFound: { id: 'workflowTasks.nobodyFound', defaultMessage: 'Nobody found.' },
  searchFailed: { id: 'workflowTasks.searchFailed', defaultMessage: 'Search failed. Try again.' },
  checking: { id: 'workflowTasks.checking', defaultMessage: 'Checking…' },
  eligible: { id: 'workflowTasks.eligible', defaultMessage: 'Cleared · active' },
  reason: { id: 'workflowTasks.reason', defaultMessage: 'Reason' },
  reasonHint: {
    id: 'workflowTasks.reasonHint',
    defaultMessage: 'Kept with the task’s history and shown to both approvers.',
  },
  // Each candidate's eligibility (X3), said beside them.
  whySAME_ASSIGNEE: { id: 'workflowTasks.why.same', defaultMessage: 'Holds the task now' },
  whyINITIATOR_AS_APPROVER: { id: 'workflowTasks.why.initiator', defaultMessage: 'The memo’s initiator' },
  whyASSIGNEE_IN_ROUND: { id: 'workflowTasks.why.inRound', defaultMessage: 'Already on the route' },
  whyINACTIVE: { id: 'workflowTasks.why.inactive', defaultMessage: 'Inactive' },
  whyNO_CLEARANCE: { id: 'workflowTasks.why.clearance', defaultMessage: 'Not cleared for this memo' },
  // Refusals, in the dialog's "Not done".
  ASSIGNEE_NOT_ELIGIBLE: {
    id: 'workflowTasks.refused.notEligible',
    defaultMessage: 'This person is inactive or not cleared for the memo.',
  },
  ASSIGNEE_IN_ROUND: { id: 'workflowTasks.refused.inRound', defaultMessage: 'This person is already on the route.' },
  INITIATOR_AS_APPROVER: { id: 'workflowTasks.refused.initiator', defaultMessage: 'The author cannot approve.' },
  SAME_ASSIGNEE: { id: 'workflowTasks.refused.same', defaultMessage: 'This person holds the task already.' },
  TASK_NOT_OPEN: { id: 'workflowTasks.refused.notOpen', defaultMessage: 'The task has been done or moved meanwhile.' },
  WRONG_STATE: { id: 'workflowTasks.refused.wrongState', defaultMessage: 'The memo has moved on meanwhile.' },
  NOT_CLAIMED: {
    id: 'workflowTasks.refused.notClaimed',
    defaultMessage: 'Nobody has claimed this step, so there is nothing to give back.',
  },
  // The Release confirmation.
  releaseLead: {
    id: 'workflowTasks.releaseLead',
    defaultMessage:
      'The step goes back to everyone it was offered to, and any of them can claim it again. Whoever claimed it is told.',
  },
  releaseConfirm: { id: 'workflowTasks.releaseConfirm', defaultMessage: 'Give it back' },
})

export const tmv = defineMessages<{
  reassignFor: { reference: string }
  releaseFor: { reference: string }
  nowWith: { name: string; reason: string }
}>({
  reassignFor: { id: 'workflowTasks.reassignFor', defaultMessage: 'Reassign {reference}' },
  releaseFor: { id: 'workflowTasks.releaseFor', defaultMessage: 'Give {reference} back to the queue?' },
  nowWith: { id: 'workflowTasks.nowWith', defaultMessage: '{name} · {reason}' },
})
