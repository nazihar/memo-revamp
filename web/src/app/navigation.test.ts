import { fc, test } from '@fast-check/vitest'
import { describe, expect, it } from 'vitest'
import { createIntl } from 'react-intl'
import type { MyAccess, Session } from '@/api/generated/types.gen'
import { viewerOf } from '@/features/auth/session'
import {
  adminItems,
  adminSections,
  ADMIN_PERMISSIONS,
  currentEntry,
  navigation,
  navigationGroups,
  visibleTo,
  type Viewer,
} from './navigation'

const intl = createIntl({ locale: 'en' })
const terms = { Forum: 'Committee', Forums: 'Committees', forum: 'committee', forums: 'committees' }

/** Every permission a menu entry asks for. */
const MENU_PERMISSIONS = [
  ...new Set(
    navigation.flatMap((i) =>
      [i.audience, i.menuAudience].flatMap((a) => {
        if (a === undefined || typeof a === 'string') return []
        if ('permission' in a) return [a.permission]
        if ('anyOf' in a) return a.anyOf
        return a.seatOrAnyOf
      }),
    ),
  ),
  'memo.dashboard.read',
]

const signedIn = (permissions: string[], more: Partial<Viewer> = {}): Viewer => ({
  signedIn: true,
  permissions,
  ...more,
})

const labels = (viewer: Viewer, group: 'work' | 'administration') =>
  (navigationGroups(viewer).find((g) => g.group === group)?.items ?? []).map((i) => intl.formatMessage(i.label, terms))

const entry = (viewer: Viewer, pathname: string) =>
  currentEntry(
    navigationGroups(viewer).flatMap((g) => g.items),
    pathname,
  )

describe('Administration in the menu (E03 design §4)', () => {
  const admin = signedIn(MENU_PERMISSIONS.filter((p) => p !== 'memo.dashboard.read'))

  it('shows an organisation administrator one entry per section, in the boards’ order', () => {
    expect(labels(admin, 'administration')).toEqual([
      'Overview',
      'Users',
      'Memo types',
      'Committee types',
      'Workflows',
      'Open tasks',
      'Security',
      'Audit',
    ])
  })

  it('marks the section’s entry on every page of the section', () => {
    expect(entry(admin, '/admin/roles')?.id).toBe('users')
    expect(entry(admin, '/admin/classifications')?.id).toBe('users')
    expect(entry(admin, '/admin/users/01900000-0000-7000-8000-0000000000bb')?.id).toBe('users')
    expect(entry(admin, '/admin/memo-numbering')?.id).toBe('memoTypes')
    expect(entry(admin, '/admin/distribution-lists')?.id).toBe('memoTypes')
    expect(entry(admin, '/admin/memo-types/01900000')?.id).toBe('memoTypes')
    expect(entry(admin, '/admin/committee-types/01900000')?.id).toBe('forumTypes')
    expect(entry(admin, '/admin/workflow/doa')?.id).toBe('workflows')
    expect(entry(admin, '/admin/workflow/calendar')?.id).toBe('workflows')
    expect(entry(admin, '/admin/workflows/credit-approval')?.id).toBe('workflows')
    expect(entry(admin, '/admin/workflow/tasks')?.id).toBe('workflowTasks')
    expect(entry(admin, '/admin/email')?.id).toBe('security')
    expect(entry(admin, '/admin/language')?.id).toBe('security')
    expect(entry(admin, '/admin/imports/01900000')?.id).toBe('audit')
    expect(entry(admin, '/admin')?.id).toBe('admin')
  })

  it('takes the first page of a section the viewer may see', () => {
    const roles = signedIn(['authz.roles.manage', 'workflow.doa.manage', 'notification.settings.manage', 'memo.import'])
    expect(labels(roles, 'administration')).toEqual(['Overview', 'Roles', 'Delegation of authority', 'Email', 'Import'])
    expect(entry(roles, '/admin/users')?.id).toBe('roles')
    expect(entry(roles, '/admin/audit')?.id).toBe('imports')
  })

  it('shows someone with only audit.read Overview and Audit; the overview still lists memo numbering', () => {
    const auditor = signedIn(['audit.read'])
    expect(labels(auditor, 'administration')).toEqual(['Overview', 'Audit'])
    expect(adminItems(auditor).map((i) => i.id)).toEqual(['memoNumbering', 'audit'])
    expect(entry(auditor, '/admin/memo-numbering')?.id).toBe('admin')
  })

  it('leaves the overview’s list as every page the viewer may open, in navigation’s order', () => {
    expect(adminItems(admin).map((i) => i.id)).toEqual(
      navigation.filter((i) => i.group === 'administration' && i.id !== 'admin').map((i) => i.id),
    )
  })

  it('puts every administration page in exactly one section', () => {
    const sectioned = adminSections.flatMap((s) => s.pages)
    expect(new Set(sectioned).size).toBe(sectioned.length)
    expect([...sectioned].sort()).toEqual(
      navigation
        .filter((i) => i.group === 'administration')
        .map((i) => i.id)
        .sort(),
    )
  })

  it('shows no Administration group to someone without an administration permission', () => {
    expect(labels(signedIn([]), 'administration')).toEqual([])
    expect(ADMIN_PERMISSIONS.every((p) => MENU_PERMISSIONS.includes(p))).toBe(true)
  })
})

describe('Work in the menu', () => {
  it('shows Dashboard only to someone who oversees a unit', () => {
    expect(labels(signedIn([]), 'work')).not.toContain('Dashboard')
    expect(labels(signedIn([], { unitScope: true }), 'work')).toContain('Dashboard')
    expect(visibleTo(signedIn([], { unitScope: true }), 'unitScope')).toBe(true)
    expect(visibleTo({ signedIn: false, permissions: [], unitScope: true }, 'unitScope')).toBe(false)
  })

  it('keeps Meetings after Inbox and the committee entries before Organisation, by their audiences', () => {
    // Meetings is in the menu for a seat or oversight; anyone may open it (guests, from the home page's card).
    expect(labels(signedIn([]), 'work')).toEqual(['Home', 'Inbox', 'Saved searches', 'Committees', 'Organisation'])
    expect(entry(signedIn([]), '/me/meetings')).toBeUndefined()
    expect(entry(signedIn([], { committeeSeat: true }), '/me/meetings')?.id).toBe('meetings')
    expect(labels(signedIn(['forum.read'], { unitScope: true }), 'work')).toEqual([
      'Home',
      'Inbox',
      'Meetings',
      'Saved searches',
      'Dashboard',
      'Committees',
      'Decisions',
      'Declarations of interest',
      'Committee analytics',
      'Organisation',
    ])
    expect(labels(signedIn([], { committeeSeat: true }), 'work')).toEqual([
      'Home',
      'Inbox',
      'Meetings',
      'Saved searches',
      'Committees',
      'Decisions',
      'Committee analytics',
      'Organisation',
    ])
  })

  it('marks Dashboard on its page, and nothing when the viewer has no entry for it', () => {
    expect(entry(signedIn([], { unitScope: true }), '/dashboards/approvals')?.id).toBe('dashboard')
    expect(entry(signedIn([]), '/dashboards/approvals')).toBeUndefined()
  })
})

describe('viewerOf', () => {
  const session: Session = {
    state: 'AUTHENTICATED',
    organisation: 'Bank of Example',
    user: {
      id: '01900000-0000-7000-8000-0000000000aa',
      email: 'nadia@bank.example',
      displayName: 'Nadia',
      tenantAdmin: false,
    },
  }
  const access = (...keys: string[]): MyAccess =>
    ({ permissions: keys.map((key) => ({ key, tenantWide: true, scopeUnitIds: [] })) }) as unknown as MyAccess

  it('gives unit scope from a team view or from memo.dashboard.read', () => {
    expect(viewerOf(session, access()).unitScope).toBe(false)
    expect(viewerOf(session, access(), [], true).unitScope).toBe(true)
    expect(viewerOf(session, access('memo.dashboard.read')).unitScope).toBe(true)
  })

  it('gives nothing when not signed in', () => {
    const anonymous: Session = { state: 'ANONYMOUS' } as Session
    expect(viewerOf(anonymous, access('memo.dashboard.read'), [], true)).toEqual({
      signedIn: false,
      permissions: [],
      committeeSeat: false,
      unitScope: false,
    })
  })
})

describe('the menu for any viewer (property)', () => {
  const viewers = fc.record({
    signedIn: fc.boolean(),
    permissions: fc.subarray(MENU_PERMISSIONS),
    committeeSeat: fc.boolean(),
    unitScope: fc.boolean(),
  })

  test.prop([viewers])('every entry is a page the viewer may open, and each shows once', (viewer) => {
    const entries = navigationGroups(viewer).flatMap((g) => g.items)
    for (const item of entries) expect(visibleTo(viewer, item.audience)).toBe(true)
    expect(new Set(entries.map((i) => i.id)).size).toBe(entries.length)
  })

  test.prop([viewers])('on any page the viewer may open, at most one entry is current', (viewer) => {
    const entries = navigationGroups(viewer).flatMap((g) => g.items)
    for (const page of navigation.filter((i) => i.enabled && visibleTo(viewer, i.audience))) {
      const current = currentEntry(entries, page.to)
      if (current) expect(entries).toContain(current)
      if (entries.includes(page)) expect(current).toBe(page)
    }
  })
})
