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
  menuLabel,
  navigation,
  navigationGroups,
  visibleTo,
  type NavGroup,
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

const labels = (viewer: Viewer, group: NavGroup) =>
  (navigationGroups(viewer).find((g) => g.group === group)?.items ?? []).map((i) =>
    intl.formatMessage(menuLabel(i), terms),
  )

/** The whole menu, by group. */
const menu = (viewer: Viewer) =>
  Object.fromEntries(
    navigationGroups(viewer)
      .filter((g) => g.group !== 'developer')
      .map((g) => [g.group, labels(viewer, g.group)]),
  )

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
      'People and access',
      'Memo types',
      'Committee types',
      'Workflows',
      'Settings',
      'Records',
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
    expect(entry(admin, '/admin/workflow/tasks')?.id).toBe('workflows')
    expect(entry(admin, '/admin/email')?.id).toBe('security')
    expect(entry(admin, '/admin/language')?.id).toBe('security')
    expect(entry(admin, '/admin/imports/01900000')?.id).toBe('audit')
    expect(entry(admin, '/admin')?.id).toBe('admin')
  })

  it('names an entry after its section and opens the first page of it the viewer may see', () => {
    const roles = signedIn(['authz.roles.manage', 'workflow.doa.manage', 'notification.settings.manage', 'memo.import'])
    expect(labels(roles, 'administration')).toEqual([
      'Overview',
      'People and access',
      'Workflows',
      'Settings',
      'Records',
    ])
    expect(
      navigationGroups(roles)
        .find((g) => g.group === 'administration')
        ?.items.map((i) => i.to),
    ).toEqual(['/admin', '/admin/roles', '/admin/workflow/doa', '/admin/email', '/admin/imports'])
    expect(entry(roles, '/admin/users')?.id).toBe('roles')
    expect(entry(roles, '/admin/audit')?.id).toBe('imports')
  })

  it('shows someone with only audit.read Overview and Records; the overview still lists memo numbering', () => {
    const auditor = signedIn(['audit.read'])
    expect(labels(auditor, 'administration')).toEqual(['Overview', 'Records'])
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

/** What each role sees (feature updates, item 31, and its sketch). */
describe('the menu of each role', () => {
  const author = { work: ['Home', 'Memos'], lookUp: ['Committees', 'Organisation'] }

  it('an author or approver', () => {
    expect(menu(signedIn([]))).toEqual(author)
  })

  it('a unit head has Memo reports too', () => {
    expect(menu(signedIn([], { unitScope: true }))).toEqual({ ...author, reports: ['Memo reports'] })
    expect(visibleTo({ signedIn: false, permissions: [], unitScope: true }, 'unitScope')).toBe(false)
  })

  it('a committee member, director or secretary', () => {
    expect(menu(signedIn([], { committeeSeat: true }))).toEqual({
      work: ['Home', 'Memos', 'Meetings', 'Actions'],
      lookUp: ['Committees', 'Decisions', 'Organisation'],
      reports: ['Committee reports'],
    })
  })

  it('a guest of a meeting has Meetings, and someone given an action has Actions, without a seat', () => {
    expect(menu(signedIn([], { meetings: true })).work).toEqual(['Home', 'Memos', 'Meetings'])
    expect(menu(signedIn([], { actions: true })).work).toEqual(['Home', 'Memos', 'Actions'])
  })

  it('an auditor with access to all committees', () => {
    expect(menu(signedIn(['forum.read', 'audit.read']))).toEqual({
      work: ['Home', 'Memos'],
      lookUp: ['Committees', 'Decisions', 'Declarations of interest', 'Organisation'],
      reports: ['Committee reports'],
      administration: ['Overview', 'Records'],
    })
  })

  it('an administrator without a seat has no Meetings and no Actions', () => {
    const admin = menu(signedIn(MENU_PERMISSIONS.filter((p) => p !== 'memo.dashboard.read')))
    expect(admin.work).toEqual(['Home', 'Memos'])
    expect(admin.lookUp).toEqual(['Committees', 'Decisions', 'Declarations of interest', 'Organisation'])
    expect(admin.reports).toEqual(['Committee reports'])
  })

  it('marks an entry on its pages, and nothing when the viewer has no entry for it', () => {
    expect(entry(signedIn([], { unitScope: true }), '/dashboards/approvals')?.id).toBe('dashboard')
    expect(entry(signedIn([]), '/dashboards/approvals')).toBeUndefined()
    expect(entry(signedIn([], { committeeSeat: true }), '/actions/a1')?.id).toBe('actions')
    expect(entry(signedIn([]), '/me/meetings')).toBeUndefined()
    expect(entry(signedIn([]), '/search/saved')).toBeUndefined()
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
      meetings: false,
      actions: false,
      unitScope: false,
    })
  })
})

describe('the menu for any viewer (property)', () => {
  const viewers = fc.record({
    signedIn: fc.boolean(),
    permissions: fc.subarray(MENU_PERMISSIONS),
    committeeSeat: fc.boolean(),
    meetings: fc.boolean(),
    actions: fc.boolean(),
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
