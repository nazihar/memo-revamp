import {
  Bookmark,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ChartNoAxesColumn,
  FileClock,
  Gavel,
  House,
  Inbox,
  ListChecks,
  ListTodo,
  Scale,
  ScrollText,
  UserRoundCog,
  Workflow,
  FileStack,
  FileInput,
  Hash,
  Landmark,
  Languages,
  LayoutTemplate,
  LockKeyhole,
  Mail,
  Network,
  Palette,
  Settings,
  ShieldCheck,
  Tags,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { defineMessages, type MessageDescriptor } from 'react-intl'
import { patternsEnabled } from './features'

export type NavGroup = 'work' | 'administration' | 'developer'

/**
 * Who sees a menu entry: everyone, any signed-in user, people who oversee a unit (`unitScope`), holders of a permission
 * (ADR-0027), or people with a committee seat in office and holders of a permission (`seatOrAnyOf`). The server decides.
 */
export type Audience =
  'everyone' | 'signedIn' | 'unitScope' | { permission: string } | { anyOf: string[] } | { seatOrAnyOf: string[] }

export interface NavItem {
  id: string
  to: string
  label: MessageDescriptor
  icon: LucideIcon
  group: NavGroup
  audience: Audience
  /**
   * Who gets it as a menu entry when that is narrower than [audience], who may open it (the overview and the no-access
   * check read [audience]). Memo numbering: auditors read the register from the overview, and their menu stays Overview
   * and Audit (E03 design §4).
   */
  menuAudience?: Audience
  /** Screens join the menu as their epic ships (E01 design §2). */
  enabled: boolean
}

/** What the current viewer may see. */
export interface Viewer {
  signedIn: boolean
  /** Permission keys held anywhere (`GET /me/access`). */
  permissions: string[]
  /** A secretary, chair, vice-chair or member seat in office on a committee (`GET /me/forums`). */
  committeeSeat?: boolean
  /**
   * Oversees a unit: a team view (`GET /inbox/team`, heads and `inbox.team.read`) or `memo.dashboard.read` anywhere
   * (E03 design §4, NOTES "Home and Dashboard"). It decides the Dashboard entry; the address works for anyone.
   */
  unitScope?: boolean
}

export const ANONYMOUS: Viewer = { signedIn: false, permissions: [] }

const messages = defineMessages({
  home: { id: 'nav.home', defaultMessage: 'Home' },
  inbox: { id: 'nav.inbox', defaultMessage: 'Inbox' },
  meetings: { id: 'nav.meetings', defaultMessage: 'Meetings' },
  savedSearches: { id: 'nav.savedSearches', defaultMessage: 'Saved searches' },
  dashboard: { id: 'nav.dashboard', defaultMessage: 'Dashboard' },
  analytics: { id: 'nav.analytics', defaultMessage: '{Forum} analytics' },
  workflowTasks: { id: 'nav.workflowTasks', defaultMessage: 'Open tasks' },
  memoTypes: { id: 'nav.memoTypes', defaultMessage: 'Memo types' },
  memoNumbering: { id: 'nav.memoNumbering', defaultMessage: 'Memo numbering' },
  // Takes the organisation's terms (ADR-0032): the menu, breadcrumbs and overview pass them to every label.
  forumTypes: { id: 'nav.forumTypes', defaultMessage: '{Forum} types' },
  forums: { id: 'nav.forums', defaultMessage: '{Forums}' },
  decisions: { id: 'nav.decisions', defaultMessage: 'Decisions' },
  declarations: { id: 'nav.declarations', defaultMessage: 'Declarations of interest' },
  workflows: { id: 'nav.workflows', defaultMessage: 'Workflows' },
  doa: { id: 'nav.doa', defaultMessage: 'Delegation of authority' },
  queues: { id: 'nav.queues', defaultMessage: 'Queues' },
  distributionLists: { id: 'nav.distributionLists', defaultMessage: 'Distribution lists' },
  substitutions: { id: 'nav.substitutions', defaultMessage: 'Substitutions' },
  calendar: { id: 'nav.calendar', defaultMessage: 'Business calendar' },
  users: { id: 'nav.users', defaultMessage: 'Users' },
  org: { id: 'nav.org', defaultMessage: 'Organisation' },
  roles: { id: 'nav.roles', defaultMessage: 'Roles' },
  classifications: { id: 'nav.classifications', defaultMessage: 'Classification' },
  email: { id: 'nav.email', defaultMessage: 'Email' },
  admin: { id: 'nav.admin', defaultMessage: 'Overview' },
  security: { id: 'nav.security', defaultMessage: 'Security' },
  branding: { id: 'nav.branding', defaultMessage: 'Branding' },
  language: { id: 'nav.language', defaultMessage: 'Language and terms' },
  audit: { id: 'nav.audit', defaultMessage: 'Audit' },
  imports: { id: 'nav.imports', defaultMessage: 'Import' },
  patterns: { id: 'nav.patterns', defaultMessage: 'Patterns' },
})

export const groupLabels = defineMessages({
  work: { id: 'nav.group.work', defaultMessage: 'Work' },
  administration: { id: 'nav.group.administration', defaultMessage: 'Administration' },
  developer: { id: 'nav.group.developer', defaultMessage: 'Developer' },
})

/** Any of these makes someone an administrator for the menu: they see the administration overview. */
export const ADMIN_PERMISSIONS = [
  'identity.users.manage',
  'authz.roles.manage',
  'authz.classifications.manage',
  'notification.settings.manage',
  'tenant.settings.manage',
  'audit.read',
  'memo.types.manage',
  'forum.types.manage',
  'workflow.tasks.reassign',
  'workflow.definitions.manage',
  'workflow.definitions.approve',
  'memo.import',
]

export const navigation: NavItem[] = [
  { id: 'home', to: '/', label: messages.home, icon: House, group: 'work', audience: 'signedIn', enabled: true },
  { id: 'inbox', to: '/inbox', label: messages.inbox, icon: Inbox, group: 'work', audience: 'signedIn', enabled: true },
  {
    // My meetings (flow N3; 2026-12-17 it left the account menu): in the menu for people with a seat in office and
    // oversight, as Decisions; anyone may open it, and guests reach it from the home page's My meetings card.
    id: 'meetings',
    to: '/me/meetings',
    label: messages.meetings,
    icon: CalendarDays,
    group: 'work',
    audience: 'signedIn',
    menuAudience: { seatOrAnyOf: ['forum.read', 'forums.manage'] },
    enabled: true,
  },
  {
    id: 'savedSearches',
    to: '/search/saved',
    label: messages.savedSearches,
    icon: Bookmark,
    group: 'work',
    audience: 'signedIn',
    enabled: true,
  },
  {
    id: 'dashboard',
    to: '/dashboards/approvals',
    label: messages.dashboard,
    icon: ChartColumn,
    group: 'work',
    audience: 'unitScope',
    enabled: true,
  },
  {
    id: 'forums',
    to: '/committees',
    label: messages.forums,
    icon: UsersRound,
    group: 'work',
    audience: 'signedIn',
    enabled: true,
  },
  {
    // The decision register (Phase 4 E08 T6): members and officers in office, and oversight (design E08 §1.3).
    id: 'decisions',
    to: '/decisions',
    label: messages.decisions,
    icon: Gavel,
    group: 'work',
    audience: { seatOrAnyOf: ['forum.read', 'forums.manage'] },
    enabled: true,
  },
  {
    // The register across committees (Phase 4 E04 T8): oversight access; secretaries and chairs reach it from a meeting.
    id: 'declarations',
    to: '/declarations',
    label: messages.declarations,
    icon: ScrollText,
    group: 'work',
    audience: { anyOf: ['forum.read', 'forums.manage'] },
    enabled: true,
  },
  {
    // Committee analytics (Phase 4 E08 T7): members and officers in office, and oversight (design E08 §2.3).
    id: 'analytics',
    to: '/analytics/committees',
    label: messages.analytics,
    icon: ChartNoAxesColumn,
    group: 'work',
    audience: { seatOrAnyOf: ['forum.read', 'forums.manage'] },
    enabled: true,
  },
  { id: 'org', to: '/org', label: messages.org, icon: Network, group: 'work', audience: 'signedIn', enabled: true },
  {
    id: 'admin',
    to: '/admin',
    label: messages.admin,
    icon: Settings,
    group: 'administration',
    audience: { anyOf: ADMIN_PERMISSIONS },
    enabled: true,
  },
  {
    id: 'users',
    to: '/admin/users',
    label: messages.users,
    icon: Users,
    group: 'administration',
    audience: { permission: 'identity.users.manage' },
    enabled: true,
  },
  {
    id: 'roles',
    to: '/admin/roles',
    label: messages.roles,
    icon: ShieldCheck,
    group: 'administration',
    audience: { permission: 'authz.roles.manage' },
    enabled: true,
  },
  {
    id: 'classifications',
    to: '/admin/classifications',
    label: messages.classifications,
    icon: Tags,
    group: 'administration',
    audience: { permission: 'authz.classifications.manage' },
    enabled: true,
  },
  {
    id: 'email',
    to: '/admin/email',
    label: messages.email,
    icon: Mail,
    group: 'administration',
    audience: { permission: 'notification.settings.manage' },
    enabled: true,
  },
  {
    id: 'security',
    to: '/admin/security',
    label: messages.security,
    icon: LockKeyhole,
    group: 'administration',
    audience: { permission: 'tenant.settings.manage' },
    enabled: true,
  },
  {
    id: 'branding',
    to: '/admin/branding',
    label: messages.branding,
    icon: Palette,
    group: 'administration',
    audience: { permission: 'tenant.settings.manage' },
    enabled: true,
  },
  {
    id: 'language',
    to: '/admin/language',
    label: messages.language,
    icon: Languages,
    group: 'administration',
    audience: { permission: 'tenant.settings.manage' },
    enabled: true,
  },
  {
    id: 'workflowTasks',
    to: '/admin/workflow/tasks',
    label: messages.workflowTasks,
    icon: ListChecks,
    group: 'administration',
    audience: { permission: 'workflow.tasks.reassign' },
    enabled: true,
  },
  {
    id: 'workflows',
    to: '/admin/workflows',
    label: messages.workflows,
    icon: Workflow,
    group: 'administration',
    audience: { anyOf: ['workflow.definitions.manage', 'workflow.definitions.approve'] },
    enabled: true,
  },
  {
    id: 'doa',
    to: '/admin/workflow/doa',
    label: messages.doa,
    icon: Scale,
    group: 'administration',
    audience: { anyOf: ['workflow.doa.manage', 'workflow.doa.approve'] },
    enabled: true,
  },
  {
    id: 'queues',
    to: '/admin/workflow/queues',
    label: messages.queues,
    icon: ListTodo,
    group: 'administration',
    audience: { permission: 'workflow.queues.manage' },
    enabled: true,
  },
  {
    id: 'substitutions',
    to: '/admin/workflow/substitutions',
    label: messages.substitutions,
    icon: UserRoundCog,
    group: 'administration',
    audience: { permission: 'workflow.tasks.reassign' },
    enabled: true,
  },
  {
    id: 'calendar',
    to: '/admin/workflow/calendar',
    label: messages.calendar,
    icon: CalendarClock,
    group: 'administration',
    audience: { permission: 'workflow.calendar.manage' },
    enabled: true,
  },
  {
    id: 'memoTypes',
    to: '/admin/memo-types',
    label: messages.memoTypes,
    icon: FileStack,
    group: 'administration',
    audience: { anyOf: ['memo.types.manage', 'memo.types.approve'] },
    enabled: true,
  },
  {
    id: 'forumTypes',
    to: '/admin/committee-types',
    label: messages.forumTypes,
    icon: Landmark,
    group: 'administration',
    audience: { anyOf: ['forum.types.manage', 'forum.types.approve'] },
    enabled: true,
  },
  {
    id: 'distributionLists',
    to: '/admin/distribution-lists',
    label: messages.distributionLists,
    icon: Users,
    group: 'administration',
    audience: { permission: 'memo.distribution.manage' },
    enabled: true,
  },
  {
    id: 'memoNumbering',
    to: '/admin/memo-numbering',
    label: messages.memoNumbering,
    icon: Hash,
    group: 'administration',
    audience: { anyOf: ['memo.types.manage', 'memo.types.approve', 'audit.read'] },
    menuAudience: { anyOf: ['memo.types.manage', 'memo.types.approve'] },
    enabled: true,
  },
  {
    id: 'imports',
    to: '/admin/imports',
    label: messages.imports,
    icon: FileInput,
    group: 'administration',
    audience: { permission: 'memo.import' },
    enabled: true,
  },
  {
    id: 'audit',
    to: '/admin/audit',
    label: messages.audit,
    icon: FileClock,
    group: 'administration',
    audience: { permission: 'audit.read' },
    enabled: true,
  },
  {
    id: 'patterns',
    to: '/patterns',
    label: messages.patterns,
    icon: LayoutTemplate,
    group: 'developer',
    audience: 'everyone',
    enabled: patternsEnabled,
  },
]

/** Whether [viewer] may see an entry for [audience] (the menu only; the server decides every call). */
export function visibleTo(viewer: Viewer, audience: Audience): boolean {
  if (audience === 'everyone') return true
  if (audience === 'signedIn') return viewer.signedIn
  if (audience === 'unitScope') return viewer.signedIn && viewer.unitScope === true
  if ('seatOrAnyOf' in audience) {
    return (
      viewer.signedIn &&
      (viewer.committeeSeat === true || audience.seatOrAnyOf.some((p) => viewer.permissions.includes(p)))
    )
  }
  if ('anyOf' in audience) return viewer.signedIn && audience.anyOf.some((p) => viewer.permissions.includes(p))
  return viewer.signedIn && viewer.permissions.includes(audience.permission)
}

/** The enabled administration entries the viewer may see, for the overview page. */
export function adminItems(viewer: Viewer): NavItem[] {
  return navigation.filter(
    (i) => i.enabled && i.group === 'administration' && i.id !== 'admin' && visibleTo(viewer, i.audience),
  )
}

/** The sections of Administration in the menu (E03 design §4, the Admin boards' sidebar). */
export type AdminSection =
  'overview' | 'people' | 'memos' | 'committeeTypes' | 'workflows' | 'openTasks' | 'settings' | 'records'

/**
 * Administration's sections in menu order, each with its pages (entry ids) in order. The menu shows one entry per
 * section: its first page the viewer may see, current on every page of the section. The overview (`adminItems`) still
 * lists every page in `navigation`'s order.
 */
export const adminSections: readonly { id: AdminSection; pages: readonly string[] }[] = [
  { id: 'overview', pages: ['admin'] },
  { id: 'people', pages: ['users', 'roles', 'classifications'] },
  { id: 'memos', pages: ['memoTypes', 'memoNumbering', 'distributionLists'] },
  { id: 'committeeTypes', pages: ['forumTypes'] },
  { id: 'workflows', pages: ['workflows', 'doa', 'queues', 'substitutions', 'calendar'] },
  { id: 'openTasks', pages: ['workflowTasks'] },
  { id: 'settings', pages: ['security', 'email', 'branding', 'language'] },
  { id: 'records', pages: ['audit', 'imports'] },
]

/** The section an administration page belongs to, if any. */
export function sectionOf(id: string): AdminSection | undefined {
  return adminSections.find((s) => s.pages.includes(id))?.id
}

/** One entry per section, its first page in [visible]; pages in no section keep their own entry, after them. */
function sectionEntries(visible: NavItem[]): NavItem[] {
  const byId = new Map(visible.map((i) => [i.id, i]))
  const entries = adminSections.flatMap((s) => {
    const first = s.pages.map((id) => byId.get(id)).find((i) => i !== undefined)
    return first ? [first] : []
  })
  return [...entries, ...visible.filter((i) => sectionOf(i.id) === undefined)]
}

/**
 * The menu for [viewer]: enabled items it may see, grouped in display order, Administration as one entry per section;
 * empty groups are left out.
 */
export function navigationGroups(
  viewer: Viewer = ANONYMOUS,
  items: NavItem[] = navigation,
): { group: NavGroup; items: NavItem[] }[] {
  const order: NavGroup[] = ['work', 'administration', 'developer']
  return order
    .map((group) => {
      const visible = items.filter(
        (i) => i.enabled && i.group === group && visibleTo(viewer, i.menuAudience ?? i.audience),
      )
      return { group, items: group === 'administration' ? sectionEntries(visible) : visible }
    })
    .filter((g) => g.items.length > 0)
}

const itemsById = new Map(navigation.map((i) => [i.id, i]))

/** The addresses [item] stands for: its own, then its section's other pages (whether the viewer may see them or not). */
function addressesOf(item: NavItem): { to: string; own: boolean }[] {
  const section = adminSections.find((s) => s.pages.includes(item.id))
  const others = (section?.pages ?? [])
    .filter((id) => id !== item.id)
    .flatMap((id) => {
      const page = itemsById.get(id)
      return page ? [{ to: page.to, own: false }] : []
    })
  return [{ to: item.to, own: true }, ...others]
}

/**
 * The entry of the page at [pathname] among [items]: the one with an address that is the longest prefix of it, counting
 * a section's pages for its entry (so the Users entry is current on Roles), and the entry's own address first on a tie
 * (so a memo type's editor marks Memo types when every page is listed). The overview (`/admin`) is current only on
 * itself and on pages under it that no entry claims; Home (`/`) only on itself.
 */
export function currentEntry(items: NavItem[], pathname: string): NavItem | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  let best: { item: NavItem; length: number; own: boolean } | undefined
  for (const item of items) {
    for (const { to, own } of addressesOf(item)) {
      const matches = to === '/' ? path === '/' : path === to || path.startsWith(to + '/')
      if (!matches) continue
      if (!best || to.length > best.length || (to.length === best.length && own && !best.own)) {
        best = { item, length: to.length, own }
      }
    }
  }
  return best?.item
}
