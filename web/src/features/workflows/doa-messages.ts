import { defineMessages } from 'react-intl'

/**
 * The delegation of authority (design E04 §3, §5, ux-review flow 5; redesign E07 T8, design §4.6, the Doa boards).
 * The versions' bar, review dialogs and shared refusals are the admin kit's (`VersionedEditor`).
 */
export const dm = defineMessages({
  title: { id: 'workflows.doa.title', defaultMessage: 'Delegation of authority' },
  lead: {
    id: 'workflows.doa.lead',
    defaultMessage:
      'Rules say who must approve which memos, group by group. A new version takes effect on its date once someone other than its author approves it; memos keep the version in force when they started.',
  },
  caption: { id: 'workflows.doa.caption', defaultMessage: 'Versions, newest first' },
  versionsEmpty: { id: 'workflows.doa.versions.none', defaultMessage: 'No versions yet.' },
  versionsEmptyLead: {
    id: 'workflows.doa.versions.none.lead',
    defaultMessage: 'Each version of the delegation of authority appears here once it is saved.',
  },
  colVersion: { id: 'workflows.doa.col.version', defaultMessage: 'Version' },
  colState: { id: 'workflows.doa.col.state', defaultMessage: 'State' },
  colEffective: { id: 'workflows.doa.col.effective', defaultMessage: 'Takes effect' },
  colSubmitted: { id: 'workflows.doa.col.submitted', defaultMessage: 'Submitted by' },
  colReviewed: { id: 'workflows.doa.col.reviewed', defaultMessage: 'Reviewed by' },
  colActions: { id: 'workflows.doa.col.actions', defaultMessage: 'Actions' },
  open: { id: 'workflows.doa.open', defaultMessage: 'Open' },
  showing: { id: 'workflows.doa.showing', defaultMessage: 'Showing' },
  inForceSuffix: { id: 'workflows.doa.inForceSuffix', defaultMessage: 'in force' },
  emptyTitle: { id: 'workflows.doa.emptyTitle', defaultMessage: 'No delegation of authority yet' },
  emptyLead: {
    id: 'workflows.doa.emptyLead',
    defaultMessage: 'Start a draft with its rules. Someone other than you reviews and publishes it.',
  },
  startDraft: { id: 'workflows.doa.startDraft', defaultMessage: 'Start a draft' },
  notSet: { id: 'workflows.doa.notSet', defaultMessage: 'Not set' },
  effectiveFrom: { id: 'workflows.doa.effectiveFrom', defaultMessage: 'Takes effect on' },
  effectiveHint: {
    id: 'workflows.doa.effectiveFrom.hint',
    defaultMessage: 'Today or later. Memos started before then keep the version in force at their start.',
  },
  rules: { id: 'workflows.doa.rules', defaultMessage: 'Rules' },
  rulesLead: {
    id: 'workflows.doa.rules.lead',
    defaultMessage: 'The first rule that fits a memo applies. Order them from the most specific to the most general.',
  },
  noRules: { id: 'workflows.doa.noRules', defaultMessage: 'No rules yet.' },
  addRule: { id: 'workflows.doa.addRule', defaultMessage: 'Add rule' },
  ruleName: { id: 'workflows.doa.rule.name', defaultMessage: 'Name' },
  memoType: { id: 'workflows.doa.rule.memoType', defaultMessage: 'Memo type' },
  anyMemoType: { id: 'workflows.doa.rule.anyMemoType', defaultMessage: 'Any memo type' },
  unit: { id: 'workflows.doa.rule.unit', defaultMessage: 'Initiator’s unit' },
  anyUnit: { id: 'workflows.doa.rule.anyUnit', defaultMessage: 'Any unit' },
  subtree: { id: 'workflows.doa.rule.subtree', defaultMessage: 'Include the units below it' },
  condition: { id: 'workflows.doa.rule.condition', defaultMessage: 'Condition' },
  everyMemo: { id: 'workflows.doa.rule.everyMemo', defaultMessage: 'Every memo' },
  conditionHint: {
    id: 'workflows.doa.rule.condition.hint',
    defaultMessage: 'For example item.classificationRank >= 2. Leave empty for every memo.',
  },
  groups: { id: 'workflows.doa.rule.groups', defaultMessage: 'Approval groups, in order' },
  addGroup: { id: 'workflows.doa.rule.addGroup', defaultMessage: 'Add group' },
  needed: { id: 'workflows.doa.group.needed', defaultMessage: 'Approvals needed' },
  memberKind: { id: 'workflows.doa.group.memberKind', defaultMessage: 'Add a' },
  position: { id: 'workflows.doa.group.position', defaultMessage: 'Position' },
  role: { id: 'workflows.doa.group.role', defaultMessage: 'Role' },
  roleHint: {
    id: 'workflows.doa.group.role.hint',
    defaultMessage: 'Its holders in the initiator’s unit or above.',
  },
  addMember: { id: 'workflows.doa.group.addMember', defaultMessage: 'Add member' },
  noMembers: { id: 'workflows.doa.group.noMembers', defaultMessage: 'No members yet.' },
  removeGroup: { id: 'workflows.doa.group.remove', defaultMessage: 'Remove group' },
  vacant: { id: 'workflows.doa.vacant', defaultMessage: 'Vacant' },
  change: { id: 'workflows.doa.change', defaultMessage: 'Change' },
  doneEditing: { id: 'workflows.doa.doneEditing', defaultMessage: 'Done' },
  EFFECTIVE_DATE_TAKEN: {
    id: 'workflows.doa.refused.dateTaken',
    defaultMessage: 'Another version takes effect on that date.',
  },
  failed: { id: 'workflows.doa.failed', defaultMessage: 'That did not work. Try again.' },
  simulator: { id: 'workflows.doa.simulator', defaultMessage: 'Who approves this?' },
  simulatorLead: {
    id: 'workflows.doa.simulator.lead',
    defaultMessage: 'Try a memo against a version: who would have to approve it, group by group, today.',
  },
  initiator: { id: 'workflows.doa.sim.initiator', defaultMessage: 'Initiator' },
  classificationRank: { id: 'workflows.doa.sim.rank', defaultMessage: 'Classification rank' },
  version: { id: 'workflows.doa.sim.version', defaultMessage: 'Version to test' },
  inForce: { id: 'workflows.doa.sim.inForce', defaultMessage: 'The one in force today' },
  simulate: { id: 'workflows.doa.sim.run', defaultMessage: 'Simulate' },
  noDoa: { id: 'workflows.doa.sim.noDoa', defaultMessage: 'No version is in force.' },
  noRule: { id: 'workflows.doa.sim.noRule', defaultMessage: 'No rule applies to such a memo.' },
  nobody: { id: 'workflows.doa.sim.nobody', defaultMessage: 'Nobody holds these now.' },
  rankWhole: { id: 'workflows.doa.sim.rankWhole', defaultMessage: 'Must be a whole number, 0 or more.' },
  // The search fields in the pickers' popups (redesign E02 T6b).
  searchMemoTypes: { id: 'workflows.doa.searchMemoTypes', defaultMessage: 'Search memo types' },
  noMemoTypes: { id: 'workflows.doa.noMemoTypes', defaultMessage: 'No memo types found.' },
  searchUnits: { id: 'workflows.doa.searchUnits', defaultMessage: 'Search units' },
  noUnits: { id: 'workflows.doa.noUnits', defaultMessage: 'No units found.' },
  searchRoles: { id: 'workflows.doa.searchRoles', defaultMessage: 'Search roles' },
  noRoles: { id: 'workflows.doa.noRoles', defaultMessage: 'No roles found.' },
  searchVersions: { id: 'workflows.doa.searchVersions', defaultMessage: 'Search versions' },
  noVersions: { id: 'workflows.doa.noVersions', defaultMessage: 'No versions found.' },
})

export const dmv = defineMessages<{
  version: { number: number }
  rule: { number: number }
  group: { number: number }
  removeMember: { name: string }
  result: { version: number; rule: string }
  approvals: { needed: number }
  groupNeeds: { number: number; needed: number; names: string }
  roleIn: { role: string }
  ruleTitle: { number: number; name: string }
  moveUp: { rule: string }
  moveDown: { rule: string }
  removeRule: { rule: string }
  changeRule: { rule: string }
  doneWithRule: { rule: string }
  openVersion: { number: number }
  showingVersion: { number: number }
  unitSubtree: { unit: string }
  inForceSince: { date: string }
  takesEffect: { date: string }
  wasInForce: { date: string }
  approveLead: { date: string; number: number }
  approveLeadFirst: { date: string }
  acting: { substitute: string; holder: string; date: string }
  actingOpenEnded: { substitute: string; holder: string }
  fieldInRule: { rule: number }
  fieldInGroup: { rule: number; group: number }
}>({
  ruleTitle: { id: 'workflows.doa.ruleTitle', defaultMessage: 'Rule {number} · {name}' },
  moveUp: { id: 'workflows.doa.moveUp', defaultMessage: 'Move {rule} up' },
  moveDown: { id: 'workflows.doa.moveDown', defaultMessage: 'Move {rule} down' },
  removeRule: { id: 'workflows.doa.removeRuleNamed', defaultMessage: 'Remove {rule}' },
  changeRule: { id: 'workflows.doa.changeRule', defaultMessage: 'Change {rule}' },
  doneWithRule: { id: 'workflows.doa.doneWithRule', defaultMessage: 'Done with {rule}' },
  openVersion: { id: 'workflows.doa.openVersion', defaultMessage: 'Open version {number}' },
  showingVersion: { id: 'workflows.doa.showingVersion', defaultMessage: 'Showing version {number}' },
  unitSubtree: { id: 'workflows.doa.unitSubtree', defaultMessage: '{unit}, with the units below it' },
  version: { id: 'workflows.doa.versionNumber', defaultMessage: 'Version {number}' },
  rule: { id: 'workflows.doa.ruleNumber', defaultMessage: 'Rule {number}' },
  group: { id: 'workflows.doa.groupNumber', defaultMessage: 'Group {number}' },
  removeMember: { id: 'workflows.doa.removeMember', defaultMessage: 'Remove {name}' },
  result: { id: 'workflows.doa.sim.result', defaultMessage: 'Version {version}, rule “{rule}”' },
  groupNeeds: {
    id: 'workflows.doa.sim.groupNeeds',
    defaultMessage: 'Group {number} · {needed, plural, one {# approval} other {# approvals}} from: {names}',
  },
  approvals: {
    id: 'workflows.doa.approvals',
    defaultMessage: '{needed, plural, one {# approval} other {# approvals}}',
  },
  roleIn: { id: 'workflows.doa.roleIn', defaultMessage: '{role} (initiator’s unit or above)' },
  inForceSince: { id: 'workflows.doa.inForceSince', defaultMessage: 'In force since {date}.' },
  takesEffect: { id: 'workflows.doa.takesEffect', defaultMessage: 'Takes effect on {date}.' },
  wasInForce: { id: 'workflows.doa.wasInForce', defaultMessage: 'Took effect on {date}.' },
  approveLead: {
    id: 'workflows.doa.approveLead',
    defaultMessage:
      'It takes effect on {date}. Memos started before then keep version {number}. You may be asked to confirm it is you.',
  },
  approveLeadFirst: {
    id: 'workflows.doa.approveLeadFirst',
    defaultMessage: 'It takes effect on {date}. You may be asked to confirm it is you.',
  },
  acting: {
    id: 'workflows.doa.sim.acting',
    defaultMessage: '{substitute}, acting for {holder} until {date}',
  },
  actingOpenEnded: {
    id: 'workflows.doa.sim.actingOpenEnded',
    defaultMessage: '{substitute}, acting for {holder}',
  },
  fieldInRule: { id: 'workflows.doa.fieldInRule', defaultMessage: 'Rule {rule}' },
  fieldInGroup: { id: 'workflows.doa.fieldInGroup', defaultMessage: 'Rule {rule}, group {group}' },
})
