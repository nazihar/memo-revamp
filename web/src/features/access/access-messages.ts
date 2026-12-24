import { defineMessages, type IntlShape } from 'react-intl'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import type { Role } from '@/api/generated/types.gen'
import type { Refusal } from '@/components/ui/form'

/** Strings of the access screens: user detail, roles, classification (design E04 §13). */
export const am = defineMessages({
  userNotFound: { id: 'access.user.notFound', defaultMessage: 'This user does not exist, or you may not see them.' },
  goToUsers: { id: 'access.user.goToUsers', defaultMessage: 'Go to Users' },
  userLead: { id: 'access.user.lead', defaultMessage: 'Positions, roles and clearance of this person.' },
  positions: { id: 'access.positions', defaultMessage: 'Positions' },
  positionsCaption: { id: 'access.positions.caption', defaultMessage: 'Positions held, newest first' },
  noPositions: { id: 'access.positions.none', defaultMessage: 'No positions.' },
  noPositionsLead: { id: 'access.positions.none.lead', defaultMessage: 'The positions this person holds appear here.' },
  roles: { id: 'access.roles', defaultMessage: 'Roles' },
  rolesCaption: { id: 'access.roles.caption', defaultMessage: 'Roles given to this person' },
  noRoles: { id: 'access.roles.none', defaultMessage: 'Only the basic user role, which everyone has.' },
  noRolesTitle: { id: 'access.roles.none.title', defaultMessage: 'No roles given.' },
  wholeOrganisation: { id: 'access.wholeOrganisation', defaultMessage: 'Whole organisation' },
  grant: { id: 'access.grant', defaultMessage: 'Give a role' },
  grantTitle: { id: 'access.grantTitle', defaultMessage: 'Give a role' },
  role: { id: 'access.role', defaultMessage: 'Role' },
  scope: { id: 'access.scope', defaultMessage: 'Where' },
  searchRoles: { id: 'access.search.roles', defaultMessage: 'Search roles' },
  noRolesFound: { id: 'access.search.roles.none', defaultMessage: 'No roles found.' },
  searchUnits: { id: 'access.search.units', defaultMessage: 'Search units' },
  noUnitsFound: { id: 'access.search.units.none', defaultMessage: 'No units found.' },
  scopeHint: {
    id: 'access.scope.hint',
    defaultMessage: 'Limit to one unit and the units below it, where the role allows.',
  },
  revoke: { id: 'access.revoke', defaultMessage: 'Revoke' },
  revokeTitle: { id: 'access.revokeTitle', defaultMessage: 'Revoke this role?' },
  revokeLead: { id: 'access.revokeLead', defaultMessage: 'The person loses what this role allowed at once.' },
  clearance: { id: 'access.clearance', defaultMessage: 'Clearance' },
  clearanceLead: {
    id: 'access.clearance.lead',
    defaultMessage: 'The most sensitive classification this person may open.',
  },
  saveClearance: { id: 'access.saveClearance', defaultMessage: 'Save clearance' },
  colRole: { id: 'access.col.role', defaultMessage: 'Role' },
  colScope: { id: 'access.col.scope', defaultMessage: 'Where' },
  colGranted: { id: 'access.col.granted', defaultMessage: 'Given on' },
  colActions: { id: 'access.col.actions', defaultMessage: 'Actions' },
  colPosition: { id: 'access.col.position', defaultMessage: 'Position' },
  colFrom: { id: 'access.col.from', defaultMessage: 'From' },
  colUntil: { id: 'access.col.until', defaultMessage: 'Until' },
  ongoing: { id: 'access.ongoing', defaultMessage: 'Ongoing' },
  rolesTitle: { id: 'access.rolesTitle', defaultMessage: 'Roles' },
  rolesLead: {
    id: 'access.rolesLead',
    defaultMessage: 'Roles are sets of permissions. Built-in roles are fixed; add your own for other combinations.',
  },
  allRolesCaption: { id: 'access.allRoles.caption', defaultMessage: 'Roles of the organisation' },
  newRole: { id: 'access.newRole', defaultMessage: 'New role' },
  backToRoles: { id: 'access.backToRoles', defaultMessage: 'Back to Roles' },
  roleNotFound: { id: 'access.role.notFound', defaultMessage: 'This role does not exist.' },
  goToRoles: { id: 'access.role.goToRoles', defaultMessage: 'Go to Roles' },
  roleAbout: { id: 'access.role.about', defaultMessage: 'About the role' },
  editUser: { id: 'access.user.editTitle', defaultMessage: 'Edit name and email' },
  editUserLead: {
    id: 'access.user.edit.lead',
    defaultMessage:
      'For a misspelt name or a changed address. Memos already approved keep the name they were approved with.',
  },
  fullName: { id: 'access.user.fullName', defaultMessage: 'Full name' },
  workEmail: { id: 'access.user.workEmail', defaultMessage: 'Work email' },
  emailActive: {
    id: 'access.user.email.active',
    defaultMessage:
      'A new address must be confirmed through a link we send to it. Until then they sign in with the one they have.',
  },
  emailInvited: {
    id: 'access.user.email.invited',
    defaultMessage: 'With a new address they get a new invitation there, and the earlier link stops working.',
  },
  withdrawEmail: { id: 'access.user.withdrawEmail', defaultMessage: 'Withdraw the new address' },
  withdrawEmailTitle: { id: 'access.user.withdrawEmail.title', defaultMessage: 'Withdraw the new address?' },
  withdrawEmailLead: {
    id: 'access.user.withdrawEmail.lead',
    defaultMessage: 'The link in the email stops working. The address they sign in with stays.',
  },
  deleteRole: { id: 'access.deleteRole', defaultMessage: 'Remove' },
  deleteRoleTitle: { id: 'access.deleteRoleTitle', defaultMessage: 'Remove this role?' },
  deleteRoleLead: { id: 'access.deleteRoleLead', defaultMessage: 'Only roles nobody holds can be removed.' },
  builtIn: { id: 'access.builtIn', defaultMessage: 'Built-in' },
  colName: { id: 'access.col.name', defaultMessage: 'Name' },
  colPermissions: { id: 'access.col.permissions', defaultMessage: 'Permissions' },
  colHolders: { id: 'access.col.holders', defaultMessage: 'Grants' },
  name: { id: 'access.name', defaultMessage: 'Name' },
  description: { id: 'access.description', defaultMessage: 'Description' },
  permissions: { id: 'access.permissions', defaultMessage: 'Permissions' },
  privileged: { id: 'access.privileged', defaultMessage: 'Administrator permission: always needs two-step sign-in.' },
  scopable: { id: 'access.scopable', defaultMessage: 'Can be limited to a unit.' },
  levelsTitle: { id: 'access.levelsTitle', defaultMessage: 'Classification' },
  levelsLead: {
    id: 'access.levelsLead',
    defaultMessage: 'Levels from least to most sensitive. People open documents up to their clearance.',
  },
  levelsCaption: { id: 'access.levels.caption', defaultMessage: 'Classification levels, least sensitive first' },
  newLevel: { id: 'access.newLevel', defaultMessage: 'Add level' },
  renameLevel: { id: 'access.renameLevel', defaultMessage: 'Rename level' },
  removeLevel: { id: 'access.removeLevel', defaultMessage: 'Remove' },
  removeLevelTitle: { id: 'access.removeLevelTitle', defaultMessage: 'Remove this level?' },
  removeLevelLead: { id: 'access.removeLevelLead', defaultMessage: 'Only levels nobody is cleared to can be removed.' },
  colRank: { id: 'access.col.rank', defaultMessage: 'Order' },
  noLevels: { id: 'access.levels.none', defaultMessage: 'No levels.' },
  save: { id: 'access.save', defaultMessage: 'Save' },
  cancel: { id: 'access.cancel', defaultMessage: 'Cancel' },
  keep: { id: 'access.keep', defaultMessage: 'Keep' },
  saved: { id: 'access.saved', defaultMessage: 'Saved.' },
  failed: { id: 'access.failed', defaultMessage: 'That did not work. Try again.' },
  changed: { id: 'access.refused.changed', defaultMessage: 'Someone changed this meanwhile. It was reloaded.' },
  BUILT_IN: { id: 'access.refused.builtIn', defaultMessage: 'Built-in roles cannot change.' },
  IN_USE: { id: 'access.refused.inUse', defaultMessage: 'It is still in use.' },
  DUPLICATE_NAME: { id: 'access.refused.duplicateName', defaultMessage: 'Another one has this name.' },
  DUPLICATE: { id: 'access.refused.duplicate', defaultMessage: 'The person already holds this role there.' },
  NOT_SCOPABLE: { id: 'access.refused.notScopable', defaultMessage: 'This role cannot be limited to a unit.' },
  LAST_ADMIN: {
    id: 'access.refused.lastAdmin',
    defaultMessage: 'The organisation needs at least one active administrator.',
  },
  LAST_LEVEL: { id: 'access.refused.lastLevel', defaultMessage: 'The organisation needs at least one level.' },
  IMPLICIT: { id: 'access.refused.implicit', defaultMessage: 'Everyone holds the user role already.' },

  // User detail (redesign E07 T4, board UserDetail).
  mfaApp: { id: 'access.user.mfaApp', defaultMessage: 'Authenticator app' },
  mfaNotSetUp: { id: 'access.user.mfaNotSetUp', defaultMessage: 'Not set up' },
  mfaAtFirstSignIn: { id: 'access.user.mfaAtFirstSignIn', defaultMessage: 'Set up at the first sign-in' },
  lastSignIn: { id: 'access.user.lastSignIn', defaultMessage: 'Last sign-in' },
  twoStep: { id: 'access.user.twoStep', defaultMessage: 'Two-step sign-in' },
  change: { id: 'access.user.change', defaultMessage: 'Change' },
  changeClearance: { id: 'access.user.changeClearance', defaultMessage: 'Change clearance' },
  current: { id: 'access.user.current', defaultMessage: 'Current' },
  openInOrganisation: { id: 'access.user.openInOrganisation', defaultMessage: 'Open in Organisation' },
  userRolesNote: {
    id: 'access.user.rolesNote',
    defaultMessage: 'Everyone also holds the User role. Changes here ask you to confirm it is you.',
  },
  grantLead: { id: 'access.grant.lead', defaultMessage: 'What they may do and where.' },
  wholeOrganisationOnly: {
    id: 'access.scope.wholeOnly',
    defaultMessage: 'This role always applies to the whole organisation.',
  },
  kindBuiltIn: { id: 'access.kind.builtIn', defaultMessage: 'Built-in' },
  kindCustom: { id: 'access.kind.custom', defaultMessage: 'Made by your organisation' },
  GONE: { id: 'access.refused.gone', defaultMessage: 'The role was already revoked.' },
  UNKNOWN_UNIT: { id: 'access.refused.unknownUnit', defaultMessage: 'That unit no longer exists.' },
  TOO_MANY: { id: 'access.refused.tooMany', defaultMessage: 'An organisation has at most 20 levels.' },
  roleInUse: {
    id: 'access.refused.roleInUse',
    defaultMessage:
      'It is still in use. People who hold this role for a unit need a permission that can be limited to a unit.',
  },
  removeRoleInUse: {
    id: 'access.refused.removeRoleInUse',
    defaultMessage: 'It is still in use. Revoke it from everyone who holds it first.',
  },
  levelInUse: {
    id: 'access.refused.levelInUse',
    defaultMessage: 'It is still in use. Some people are cleared to this level: change their clearance first.',
  },

  // Roles (board Roles).
  viewPermissions: { id: 'access.viewPermissions', defaultMessage: 'View permissions' },
  edit: { id: 'access.edit', defaultMessage: 'Edit' },
  copyRole: { id: 'access.copyRole', defaultMessage: 'Copy to a new role' },
  rolesNote: {
    id: 'access.roles.note',
    defaultMessage: 'Built-in roles cannot change. Changes here ask you to confirm it is you.',
  },
  roleLead: {
    id: 'access.role.lead',
    defaultMessage: 'A set of permissions you can give to people, for the whole organisation or one unit.',
  },
  builtInNote: {
    id: 'access.role.builtInNote',
    defaultMessage: 'Built-in roles cannot change. Copy it to make your own.',
  },
  everyone: { id: 'access.everyone', defaultMessage: 'Everyone' },
  everythingButOnPurpose: {
    id: 'access.everythingButOnPurpose',
    defaultMessage:
      'Everything, except the permissions given on purpose (reading a unit’s memos, dashboards, imports and similar)',
  },
  tagAdmin: { id: 'access.tag.admin', defaultMessage: 'Admin' },
  tagPerUnit: { id: 'access.tag.perUnit', defaultMessage: 'Per unit' },
  noRolesYet: { id: 'access.roles.empty', defaultMessage: 'No roles yet.' },
  groupOrganisation: { id: 'access.group.organisation', defaultMessage: 'Organisation' },
  groupPeople: { id: 'access.group.people', defaultMessage: 'People and access' },
  groupMemos: { id: 'access.group.memos', defaultMessage: 'Memos' },
  groupWorkflows: { id: 'access.group.workflows', defaultMessage: 'Workflows' },
  groupRecords: { id: 'access.group.records', defaultMessage: 'Records and settings' },

  // Classification (board Classifications).
  colLevel: { id: 'access.col.level', defaultMessage: 'Level' },
  colMove: { id: 'access.col.move', defaultMessage: 'Move' },
  rename: { id: 'access.rename', defaultMessage: 'Rename' },
  leastSensitive: { id: 'access.level.least', defaultMessage: 'Least sensitive' },
  mostSensitive: { id: 'access.level.most', defaultMessage: 'Most sensitive' },
  makeLessSensitive: { id: 'access.level.makeLess', defaultMessage: 'Make less sensitive' },
  makeMoreSensitive: { id: 'access.level.makeMore', defaultMessage: 'Make more sensitive' },
  levelsNote: {
    id: 'access.levels.note',
    defaultMessage:
      'Moving a level changes at once what people cleared to it can open. Changes here ask you to confirm it is you.',
  },
  addLevelLead: {
    id: 'access.level.addLead',
    defaultMessage: 'It goes in as the most sensitive level. Move it down the list afterwards if it belongs lower.',
  },
  renameLevelLead: {
    id: 'access.level.renameLead',
    defaultMessage: 'People keep their clearance; only the name and description change.',
  },
  levelDescriptionHint: {
    id: 'access.level.descriptionHint',
    defaultMessage: 'Shown to people choosing a classification for a memo.',
  },
  reorderChanged: {
    id: 'access.level.reorderChanged',
    defaultMessage: 'Someone changed the levels meanwhile. The list was reloaded: move the level again.',
  },
})

/** Strings with values, typed so every placeholder gets one. */
export const amv = defineMessages<{
  editNamed: { name: string }
  emailWaiting: { email: string }
  emailWaitingLead: { email: string }
  emailSent: { email: string }
  lessSensitiveFor: { name: string }
  moreSensitiveFor: { name: string }
  revokeFor: { role: string }
  givenOn: { where: string; date: string }
  permissionCount: { count: number }
  chosenOf: { count: number; total: number }
  andMore: { first: string; count: number }
  grantsHeld: { count: number }
  holdersNote: { count: number }
}>({
  editNamed: { id: 'access.editNamed', defaultMessage: 'Edit {name}' },
  emailWaiting: { id: 'access.user.emailWaiting', defaultMessage: 'Waiting for {email} to be confirmed' },
  emailWaitingLead: {
    id: 'access.user.emailWaiting.lead',
    defaultMessage: 'We sent a link there. Until it is opened they sign in with {email}.',
  },
  emailSent: { id: 'access.user.emailSent', defaultMessage: 'Saved. We sent a link to {email} to confirm it.' },
  lessSensitiveFor: { id: 'access.level.lessFor', defaultMessage: 'Make {name} less sensitive' },
  moreSensitiveFor: { id: 'access.level.moreFor', defaultMessage: 'Make {name} more sensitive' },
  revokeFor: { id: 'access.revokeFor', defaultMessage: 'Revoke {role}' },
  givenOn: { id: 'access.givenOn', defaultMessage: '{where} · Given on {date}' },
  permissionCount: {
    id: 'access.permissionCount',
    defaultMessage: '{count, plural, one {# permission} other {# permissions}}',
  },
  chosenOf: { id: 'access.chosenOf', defaultMessage: '{count} of {total} chosen' },
  andMore: { id: 'access.andMore', defaultMessage: '{first} and {count} more' },
  grantsHeld: {
    id: 'access.grantsHeld',
    defaultMessage: '{count, plural, =0 {Nobody holds it} one {Held: # grant} other {Held: # grants}}',
  },
  holdersNote: {
    id: 'access.holdersNote',
    defaultMessage:
      '{count, plural, one {Changes apply at once to everyone who holds this role (# grant).} other {Changes apply at once to everyone who holds this role (# grants).}}',
  },
})

/** Built-in role names and permission descriptions in the user's language (custom roles keep their own names). */
export const catalogue = defineMessages({
  tenant_admin: { id: 'access.role.tenantAdmin', defaultMessage: 'Organisation administrator' },
  org_admin: { id: 'access.role.orgAdmin', defaultMessage: 'Org directory administrator' },
  auditor: { id: 'access.role.auditor', defaultMessage: 'Auditor' },
  user: { id: 'access.role.user', defaultMessage: 'User' },
  'directory.read': { id: 'access.permission.directoryRead', defaultMessage: 'See the org directory' },
  'org.manage': { id: 'access.permission.orgManage', defaultMessage: 'Manage units, positions and assignments' },
  'org.legal_entities.manage': { id: 'access.permission.legalEntities', defaultMessage: 'Manage legal entities' },
  'identity.users.manage': { id: 'access.permission.users', defaultMessage: 'Manage users' },
  'authz.roles.manage': { id: 'access.permission.roles', defaultMessage: 'Manage roles and grants' },
  'authz.classifications.manage': {
    id: 'access.permission.classifications',
    defaultMessage: 'Manage classification and clearances',
  },
  'audit.read': { id: 'access.permission.auditRead', defaultMessage: 'Read the audit history' },
  'notification.settings.manage': {
    id: 'access.permission.notificationSettings',
    defaultMessage: 'Manage email delivery',
  },
  'memo.create': { id: 'access.permission.memoCreate', defaultMessage: 'Write and submit memos' },
  'memo.types.manage': { id: 'access.permission.memoTypes', defaultMessage: 'Manage memo types' },
  'memo.types.approve': {
    id: 'access.permission.memoTypesApprove',
    defaultMessage: 'Review and publish memo types',
  },
  'workflow.tasks.reassign': {
    id: 'access.permission.workflowTasksReassign',
    defaultMessage: 'Reassign approval tasks',
  },
  'workflow.definitions.manage': {
    id: 'access.permission.workflowDefinitionsManage',
    defaultMessage: 'Write workflow definitions and submit them for review',
  },
  'workflow.definitions.approve': {
    id: 'access.permission.workflowDefinitionsApprove',
    defaultMessage: 'Review and publish workflow definitions',
  },
  'workflow.instances.cancel': {
    id: 'access.permission.workflowInstancesCancel',
    defaultMessage: 'Cancel running workflows',
  },
  'workflow.queues.manage': {
    id: 'access.permission.workflowQueuesManage',
    defaultMessage: 'Manage workflow queues',
  },
  'workflow.doa.manage': {
    id: 'access.permission.workflowDoaManage',
    defaultMessage: 'Draft the delegation of authority and submit it for review',
  },
  'workflow.doa.approve': {
    id: 'access.permission.workflowDoaApprove',
    defaultMessage: 'Review and publish the delegation of authority',
  },
  'workflow.calendar.manage': {
    id: 'access.permission.workflowCalendarManage',
    defaultMessage: 'Set the business calendar for deadlines',
  },
  'memo.read.unit': {
    id: 'access.permission.memoReadUnit',
    defaultMessage: 'Read the memos of a unit',
  },
  'memo.share.manage': {
    id: 'access.permission.memoShareManage',
    defaultMessage: 'Revoke any share of a memo',
  },
  'memo.copy.add': {
    id: 'access.permission.memoCopyAdd',
    defaultMessage: 'Copy approved memos to more people',
  },
  'memo.distribution.manage': {
    id: 'access.permission.memoDistributionManage',
    defaultMessage: 'Manage distribution lists',
  },
  'memo.rendition.regenerate': {
    id: 'access.permission.memoRenditionRegenerate',
    defaultMessage: 'Make a new version of a final record',
  },
  'inbox.team.read': {
    id: 'access.permission.inboxTeamRead',
    defaultMessage: 'See and reassign the open tasks of a team',
  },
  'memo.dashboard.read': {
    id: 'access.permission.memoDashboardRead',
    defaultMessage: 'See the approvals dashboard of a unit',
  },
  'memo.import': {
    id: 'access.permission.memoImport',
    defaultMessage: 'Import memos from a legacy system',
  },
  'tenant.settings.manage': {
    id: 'access.permission.tenantSettings',
    defaultMessage: 'Manage organisation settings',
  },
  'forum.types.manage': {
    id: 'access.permission.forumTypesManage',
    defaultMessage: 'Write committee types and submit them for review',
  },
  'forum.types.approve': {
    id: 'access.permission.forumTypesApprove',
    defaultMessage: 'Review and publish committee types',
  },
  'forums.manage': {
    id: 'access.permission.forumsManage',
    defaultMessage: 'Manage committees and their members',
  },
  'forum.read': {
    id: 'access.permission.forumRead',
    defaultMessage: 'See every committee and its members',
  },
})

export function catalogueLabel(intl: IntlShape, key: string, fallback?: string): string {
  return key in catalogue ? intl.formatMessage(catalogue[key as keyof typeof catalogue]) : (fallback ?? key)
}

/** A role's name: a built-in one in the reader's language, the organisation's own as it was given. */
export function roleName(intl: IntlShape, role: Pick<Role, 'builtIn' | 'name'>): string {
  return role.builtIn ? catalogueLabel(intl, role.builtIn, role.name) : role.name
}

const REASONS = [
  'BUILT_IN',
  'IN_USE',
  'DUPLICATE_NAME',
  'DUPLICATE',
  'NOT_SCOPABLE',
  'LAST_ADMIN',
  'LAST_LEVEL',
  'IMPLICIT',
  'GONE',
  'UNKNOWN_UNIT',
  'TOO_MANY',
] as const
type Reason = (typeof REASONS)[number]

/**
 * A refused access change in words, for the dialog's "Not done" (Rules §9). [reasons] gives a page's own words for a
 * reason (Remove's IN_USE says what to do first). A cancelled step-up says nothing: the dialog stays as it was.
 */
export function accessRefusal(
  intl: IntlShape,
  error: unknown,
  reasons: Partial<Record<Reason, (typeof am)[keyof typeof am]>> = {},
): Refusal {
  if (problemType(error) === PROBLEM.stepUpRequired) return {}
  return accessProblemMessage(intl, error, reasons)
}

/** A refused access change as one sentence (also for an inline alert on the page). */
export function accessProblemMessage(
  intl: IntlShape,
  error: unknown,
  reasons: Partial<Record<Reason, (typeof am)[keyof typeof am]>> = {},
): string {
  if (!isProblem(error)) return intl.formatMessage(am.failed)
  const reason = REASONS.find((r) => r === error.reason)
  if (reason) return intl.formatMessage(reasons[reason] ?? am[reason])
  if (error.status === 412) return intl.formatMessage(am.changed)
  return intl.formatMessage(am.failed)
}
