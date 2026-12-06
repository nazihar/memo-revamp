import { defineMessages, type MessageDescriptor } from 'react-intl'
import type { PlatformTenant } from '@/api/generated/types.gen'

/**
 * Organisations, New organisation and an organisation's page (redesign E08 T3, design §4.2–§4.4; boards `OpTenants`,
 * `OpNewTenant`, `OpTenant`). Registry words only: no text here names what is inside an organisation. The bar's and
 * the shared words (Back to Organisations, Cancel, "That did not work", the stale sentence) stay in platform-messages.
 */
export const tm = defineMessages({
  title: { id: 'platform.tenants.title', defaultMessage: 'Organisations' },
  lead: {
    id: 'platform.tenants.lead',
    defaultMessage: 'Each organisation has its own address and data. You see its registry entry only.',
  },
  newTenant: { id: 'platform.tenants.new', defaultMessage: 'New organisation' },
  newShort: { id: 'platform.tenants.new.short', defaultMessage: 'New' },
  tabs: { id: 'platform.tenants.tabs', defaultMessage: 'Show organisations' },
  tabAll: { id: 'platform.tenants.tab.all', defaultMessage: 'All' },
  tabActive: { id: 'platform.tenants.tab.active', defaultMessage: 'Active' },
  tabSuspended: { id: 'platform.tenants.tab.suspended', defaultMessage: 'Suspended' },
  tabNoAdmin: { id: 'platform.tenants.tab.noAdmin', defaultMessage: 'No administrator' },
  search: { id: 'platform.tenants.search', defaultMessage: 'Search by name or address' },
  searchPlaceholder: { id: 'platform.tenants.search.placeholder', defaultMessage: 'Search by name or address…' },
  caption: { id: 'platform.tenants.caption', defaultMessage: 'Organisations, by address' },
  emptyTitle: { id: 'platform.tenants.empty.title', defaultMessage: 'No organisations yet.' },
  emptyLead: {
    id: 'platform.tenants.empty.lead',
    defaultMessage: 'Create the first one. Its administrator gets an invitation by email and sets everything else up.',
  },
  noMatch: { id: 'platform.tenants.noMatch', defaultMessage: 'No organisations match.' },
  noMatchLead: { id: 'platform.tenants.noMatch.lead', defaultMessage: 'Try another name or address, or show all.' },
  showAll: { id: 'platform.tenants.showAll', defaultMessage: 'Show all' },
  colName: { id: 'platform.col.name', defaultMessage: 'Name' },
  colAddress: { id: 'platform.col.slug', defaultMessage: 'Address' },
  colStatus: { id: 'platform.col.status', defaultMessage: 'Status' },
  colAdmin: { id: 'platform.col.admin', defaultMessage: 'Administrator' },
  colCreated: { id: 'platform.col.created', defaultMessage: 'Created' },

  newTitle: { id: 'platform.new.title', defaultMessage: 'New organisation' },
  newLead: {
    id: 'platform.new.lead',
    defaultMessage: 'Creates the organisation and emails its first administrator an invitation.',
  },
  groupTenant: { id: 'platform.new.group.tenant', defaultMessage: 'The organisation' },
  groupAdmin: { id: 'platform.new.group.admin', defaultMessage: 'Its first administrator' },
  name: { id: 'platform.new.name', defaultMessage: 'Name' },
  slug: { id: 'platform.new.slug', defaultMessage: 'Address' },
  slugFormat: {
    id: 'platform.new.slug.format',
    defaultMessage: 'Use 3 to 63 lower-case letters, digits and hyphens, not starting or ending with a hyphen.',
  },
  locale: { id: 'platform.new.locale', defaultMessage: 'Default language' },
  timeZone: { id: 'platform.new.timeZone', defaultMessage: 'Time zone' },
  searchTimeZones: { id: 'platform.new.timeZone.search', defaultMessage: 'Search time zones' },
  noTimeZones: { id: 'platform.new.timeZone.none', defaultMessage: 'No time zones found.' },
  adminName: { id: 'platform.new.adminName', defaultMessage: 'First administrator’s name' },
  adminEmail: { id: 'platform.new.adminEmail', defaultMessage: 'First administrator’s email' },
  create: { id: 'platform.new.create', defaultMessage: 'Create and invite' },
  created: { id: 'platform.new.created', defaultMessage: 'Organisation created.' },
  whatTitle: { id: 'platform.new.what.title', defaultMessage: 'What happens' },
  whatStepUp: {
    id: 'platform.new.what.stepUp',
    defaultMessage: 'You confirm it is you with a code from your authenticator app.',
  },
  whatInviteSomeone: {
    id: 'platform.new.what.inviteSomeone',
    defaultMessage: 'The first administrator gets an invitation to set a password.',
  },
  whatSetUp: {
    id: 'platform.new.what.setUp',
    defaultMessage: 'They set up two-step sign-in, then invite everyone else and set the organisation up.',
  },
  whatRegistry: {
    id: 'platform.new.what.registry',
    defaultMessage: 'You see only its registry entry: name, address, status, and whether it has an administrator.',
  },

  statusActive: { id: 'platform.status.active', defaultMessage: 'Active' },
  statusSuspended: { id: 'platform.status.suspended', defaultMessage: 'Suspended' },
  address: { id: 'platform.tenant.address', defaultMessage: 'Address' },
  copyAddress: { id: 'platform.tenant.address.copy', defaultMessage: 'Copy the address' },
  copied: { id: 'platform.tenant.address.copied', defaultMessage: 'Copied.' },
  copyFailed: {
    id: 'platform.tenant.address.copyFailed',
    defaultMessage: 'Could not copy. Select the text and copy it.',
  },
  admin: { id: 'platform.tenant.admin', defaultMessage: 'Administrator' },
  adminYes: { id: 'platform.tenant.admin.yes', defaultMessage: 'Yes' },
  adminNo: { id: 'platform.tenant.admin.no', defaultMessage: 'No administrator yet' },
  createdAt: { id: 'platform.tenant.createdAt', defaultMessage: 'Created' },
  statusChangedAt: { id: 'platform.tenant.statusChangedAt', defaultMessage: 'Status changed' },
  never: { id: 'platform.tenant.never', defaultMessage: 'Never' },
  notFoundHome: { id: 'platform.tenant.notFound.home', defaultMessage: 'Go to Organisations' },
  gone: { id: 'platform.tenant.gone', defaultMessage: 'This organisation was not found.' },
  rename: { id: 'platform.tenant.rename', defaultMessage: 'Rename' },
  renameLead: { id: 'platform.tenant.rename.lead', defaultMessage: 'The address stays the same.' },
  save: { id: 'platform.tenant.rename.save', defaultMessage: 'Save' },
  renamed: { id: 'platform.tenant.renamed', defaultMessage: 'Name saved.' },
  suspend: { id: 'platform.tenant.suspend', defaultMessage: 'Suspend' },
  resume: { id: 'platform.tenant.resume', defaultMessage: 'Resume' },
  suspendTitle: { id: 'platform.tenant.suspend.title', defaultMessage: 'Suspend this organisation?' },
  suspendEffects: {
    id: 'platform.tenant.suspend.effects',
    defaultMessage:
      'Nobody can sign in, everyone signed in is signed out, and its background work waits until you resume it. Its data stays as it is.',
  },
  suspended: { id: 'platform.tenant.suspended', defaultMessage: 'Organisation suspended.' },
  resumeTitle: { id: 'platform.tenant.resume.title', defaultMessage: 'Resume this organisation?' },
  resumeEffects: {
    id: 'platform.tenant.resume.effects',
    defaultMessage: 'People can sign in again, and its background work continues.',
  },
  resumed: { id: 'platform.tenant.resumed', defaultMessage: 'Organisation resumed.' },
  inviteTitle: { id: 'platform.tenant.invite.title', defaultMessage: 'Invite the first administrator' },
  inviteLead: {
    id: 'platform.tenant.invite.lead',
    defaultMessage:
      'Only possible while the organisation has no administrator. A new invitation replaces the one sent before.',
  },
  invite: { id: 'platform.tenant.invite', defaultMessage: 'Send invitation' },
  invited: { id: 'platform.tenant.invited', defaultMessage: 'Invitation sent.' },
  hasAdmin: { id: 'platform.tenant.hasAdmin', defaultMessage: 'The organisation already has an administrator.' },
})

/**
 * Texts whose values are elements (the address in its own left-to-right span, a link), as plain descriptors: the typed
 * ones defineMessages infers take only text.
 */
export const tmr: { readonly slugHint: MessageDescriptor; readonly registryNote: MessageDescriptor } = defineMessages({
  /** {host} is the address as typed, in its own left-to-right span. */
  slugHint: {
    id: 'platform.new.slug.hint',
    defaultMessage:
      '3 to 63 lower-case letters, digits and hyphens. Becomes the start of the organisation’s web address: {host}',
  },
  registryNote: {
    id: 'platform.tenant.registryNote',
    defaultMessage:
      'You see the registry entry only. What happens inside the organisation is for its own administrators; platform actions are in the <link>platform audit</link>.',
  },
})

/** Texts with values. */
export const tmv = defineMessages<{
  whatCreated: { host: string }
  whatInvite: { email: string }
  adminLine: { admin: string }
  suspendedSince: { date: string }
  typeAddress: { slug: string }
  typeExactly: { slug: string }
  actions: { name: string }
}>({
  whatCreated: {
    id: 'platform.new.what.created',
    defaultMessage: 'The organisation is created at {host}, with its own data. Nobody else can see it.',
  },
  whatInvite: { id: 'platform.new.what.invite', defaultMessage: '{email} gets an invitation to set a password.' },
  adminLine: { id: 'platform.tenants.adminLine', defaultMessage: 'Administrator: {admin}' },
  suspendedSince: {
    id: 'platform.tenant.suspendedSince',
    defaultMessage:
      'Suspended since {date}. Nobody can sign in. Its background work waits until you resume it. Its data stays as it is.',
  },
  typeAddress: { id: 'platform.tenant.suspend.type', defaultMessage: 'Type its address to confirm ({slug})' },
  typeExactly: { id: 'platform.tenant.suspend.typeExactly', defaultMessage: 'Type the address exactly: {slug}.' },
  actions: { id: 'platform.tenant.actions', defaultMessage: 'Actions for {name}' },
})

export function statusMessage(status: PlatformTenant['status']) {
  return status === 'SUSPENDED' ? tm.statusSuspended : tm.statusActive
}

/** The placeholder in an address template (T2's `PlatformSession.tenantAddress`). */
const SLUG_PLACEHOLDER = '{slug}'

/** What New organisation's hint shows while the address is empty (never a real organisation's, E08-D1). */
export const EXAMPLE_SLUG = 'your-organisation'

/** An address as people read it: the host without `https://` (E08-D6). Copy copies the whole address. */
export function hostOf(address: string): string {
  return address.replace(/^https?:\/\//, '')
}

/** The host an organisation at [slug] gets, from the install's address template; [slug] alone without one. */
export function hostFor(template: string | null | undefined, slug: string): string {
  const label = slug || EXAMPLE_SLUG
  return template ? hostOf(template.replace(SLUG_PLACEHOLDER, label)) : label
}
