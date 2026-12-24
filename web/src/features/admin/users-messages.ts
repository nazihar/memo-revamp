import { defineMessages } from 'react-intl'

/**
 * The words of the Users page and of the account actions it shares with a user's page (redesign E07 T4, design §4.2).
 * Their ids start with `users`, in the `admin` catalogue part.
 */
export const um = defineMessages({
  title: { id: 'users.title', defaultMessage: 'Users' },
  lead: { id: 'users.lead', defaultMessage: 'Everyone who can sign in to your organisation.' },
  invite: { id: 'users.invite', defaultMessage: 'Invite user' },
  tabs: { id: 'users.tabs', defaultMessage: 'Show users' },
  search: { id: 'users.search', defaultMessage: 'Search users' },
  searchPlaceholder: { id: 'users.search.placeholder', defaultMessage: 'Search name or email…' },
  filterRole: { id: 'users.filter.role', defaultMessage: 'Role' },
  all: { id: 'users.status.all', defaultMessage: 'All' },
  caption: { id: 'users.caption', defaultMessage: 'Users of the organisation' },
  colUser: { id: 'users.col.user', defaultMessage: 'User' },
  colStatus: { id: 'users.col.status', defaultMessage: 'Status' },
  colMfa: { id: 'users.col.mfa', defaultMessage: 'Two-step sign-in' },
  colLastSignIn: { id: 'users.col.lastSignIn', defaultMessage: 'Last sign-in' },
  colActions: { id: 'users.col.actions', defaultMessage: 'Actions' },
  admin: { id: 'users.admin', defaultMessage: 'Administrator' },
  mfaOn: { id: 'users.mfa.on', defaultMessage: 'On' },
  mfaOff: { id: 'users.mfa.off', defaultMessage: 'Off' },
  never: { id: 'users.never', defaultMessage: 'Never' },
  noMatch: { id: 'users.empty', defaultMessage: 'No users match.' },
  noMatchHint: { id: 'users.noMatch.hint', defaultMessage: 'Try another name, email or filter.' },
  emptyTitle: { id: 'users.none.title', defaultMessage: 'Nobody can sign in yet.' },
  emptyLead: {
    id: 'users.none.lead',
    defaultMessage: 'Invite the people of your organisation; each gets an email to set a password.',
  },
  open: { id: 'users.open', defaultMessage: 'Open profile and access' },
  selfNote: { id: 'users.selfNote', defaultMessage: 'You cannot deactivate or sign out your own account here.' },
  INVITED: { id: 'users.status.invited', defaultMessage: 'Invited' },
  ACTIVE: { id: 'users.status.active', defaultMessage: 'Active' },
  LOCKED: { id: 'users.status.locked', defaultMessage: 'Locked' },
  DEACTIVATED: { id: 'users.status.deactivated', defaultMessage: 'Deactivated' },
  deactivate: { id: 'users.action.deactivate', defaultMessage: 'Deactivate' },
  reactivate: { id: 'users.action.reactivate', defaultMessage: 'Reactivate' },
  unlock: { id: 'users.action.unlock', defaultMessage: 'Unlock' },
  mfaReset: { id: 'users.action.mfaReset', defaultMessage: 'Reset two-step sign-in' },
  revokeSessions: { id: 'users.action.revokeSessions', defaultMessage: 'Sign out everywhere' },
  resendInvitation: { id: 'users.action.resendInvitation', defaultMessage: 'Send invitation again' },
  edit: { id: 'users.action.edit', defaultMessage: 'Edit name and email' },
  explainResend: {
    id: 'users.explain.resend',
    defaultMessage: 'They get a new email with a link that works for 7 days. The earlier link stops working.',
  },
  tooManyMails: {
    id: 'users.refused.tooManyMails',
    defaultMessage: 'This person was sent several emails just now. Wait a while and try again.',
  },
  startsWith: { id: 'users.invite.startsWith', defaultMessage: 'What they start with' },
  startsWithLead: {
    id: 'users.invite.startsWith.lead',
    defaultMessage: 'Everything here can also be given later, on the person’s page.',
  },
  position: { id: 'users.invite.position', defaultMessage: 'Position' },
  noRole: { id: 'users.invite.noRole', defaultMessage: 'Only the basic user role' },
  ROLE_GONE: { id: 'users.refused.roleGone', defaultMessage: 'This role no longer exists. Choose another.' },
  NOT_SCOPABLE: { id: 'users.refused.notScopable', defaultMessage: 'This role cannot be limited to a unit.' },
  CLEARANCE_GONE: { id: 'users.refused.clearanceGone', defaultMessage: 'This level no longer exists. Choose another.' },
  POSITION_GONE: {
    id: 'users.refused.positionGone',
    defaultMessage: 'This position no longer exists. Choose another.',
  },
  OVERLAP: { id: 'users.refused.overlap', defaultMessage: 'Someone holds this position already. Choose a vacant one.' },
  more: { id: 'users.more', defaultMessage: 'More account actions' },
  explainDeactivate: {
    id: 'users.explain.deactivate',
    defaultMessage: 'They are signed out at once and cannot sign in until reactivated. Their work stays.',
  },
  explainReactivate: { id: 'users.explain.reactivate', defaultMessage: 'They can sign in again.' },
  explainUnlock: { id: 'users.explain.unlock', defaultMessage: 'They can try to sign in again right away.' },
  explainMfaReset: {
    id: 'users.explain.mfaReset',
    defaultMessage: 'They are signed out and set up an authenticator app again at the next sign-in. They get an email.',
  },
  explainRevokeSessions: { id: 'users.explain.revokeSessions', defaultMessage: 'Every device they use is signed out.' },
  cancel: { id: 'users.cancel', defaultMessage: 'Cancel' },
  done: { id: 'users.done', defaultMessage: 'Done.' },
  self: { id: 'users.refused.self', defaultMessage: 'You cannot do this to your own account.' },
  lastAdmin: {
    id: 'users.refused.lastAdmin',
    defaultMessage: 'The organisation needs at least one active administrator.',
  },
  wrongState: { id: 'users.refused.state', defaultMessage: 'Not possible in the account’s current status.' },
  changed: {
    id: 'users.refused.changed',
    defaultMessage: 'Someone changed this account meanwhile. It was reloaded: check it and try again.',
  },
  failed: { id: 'users.failed', defaultMessage: 'That did not work. Try again.' },
  inviteTitle: { id: 'users.inviteTitle', defaultMessage: 'Invite a user' },
  inviteLead: {
    id: 'users.inviteLead',
    defaultMessage: 'They get an email with a link to set their password. The link works for 7 days.',
  },
  email: { id: 'users.email', defaultMessage: 'Work email' },
  name: { id: 'users.name', defaultMessage: 'Full name' },
  makeAdmin: { id: 'users.makeAdmin', defaultMessage: 'Administrator of the organisation' },
  makeAdminHint: {
    id: 'users.makeAdmin.hint',
    defaultMessage: 'Can manage users, memo types, workflows and settings.',
  },
  send: { id: 'users.send', defaultMessage: 'Send invitation' },
})

/** The Users words with values, typed so every placeholder gets one. */
export const umv = defineMessages<{
  you: { name: string }
  sent: { email: string }
  confirmResend: { name: string }
  confirmDeactivate: { name: string }
  confirmReactivate: { name: string }
  confirmUnlock: { name: string }
  confirmMfaReset: { name: string }
  confirmRevokeSessions: { name: string }
}>({
  you: { id: 'users.you', defaultMessage: '{name} (you)' },
  sent: { id: 'users.sent', defaultMessage: 'Invitation sent to {email}.' },
  confirmResend: { id: 'users.confirm.resend', defaultMessage: 'Send {name} the invitation again?' },
  confirmDeactivate: { id: 'users.confirm.deactivate', defaultMessage: 'Deactivate {name}?' },
  confirmReactivate: { id: 'users.confirm.reactivate', defaultMessage: 'Reactivate {name}?' },
  confirmUnlock: { id: 'users.confirm.unlock', defaultMessage: 'Unlock {name}?' },
  confirmMfaReset: { id: 'users.confirm.mfaReset', defaultMessage: 'Reset two-step sign-in for {name}?' },
  confirmRevokeSessions: { id: 'users.confirm.revokeSessions', defaultMessage: 'Sign {name} out everywhere?' },
})
