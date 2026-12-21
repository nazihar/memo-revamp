import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  AdminUser,
  ClassificationLevel,
  Grant,
  OrgUnit,
  OrgUserPosition,
  PermissionInfo,
  Role,
  UserAccess,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { groupPermissions } from './permission-groups'
import { expectFocused } from '@/test/focus'

const permissions: PermissionInfo[] = [
  { key: 'directory.read', scopable: false, privileged: false },
  { key: 'org.manage', scopable: true, privileged: true },
  { key: 'audit.read', scopable: false, privileged: true },
  { key: 'tenant.settings.manage', scopable: false, privileged: true },
  { key: 'forums.manage', scopable: false, privileged: true },
]
const roles: Role[] = [
  {
    id: 'r-admin',
    builtIn: 'tenant_admin',
    name: 'x',
    permissions: ['audit.read', 'org.manage'],
    grants: 1,
    version: 0,
  },
  {
    id: 'r-org',
    builtIn: 'org_admin',
    name: 'x',
    permissions: ['directory.read', 'org.manage'],
    grants: 0,
    version: 0,
  },
  { id: 'r-custom', name: 'Branch auditor', permissions: ['audit.read'], grants: 0, version: 2 },
]
const level: ClassificationLevel = { id: 'l0', rank: 0, name: 'Public', version: 0 }
const levels: ClassificationLevel[] = [
  level,
  { id: 'l1', rank: 1, name: 'Restricted', description: 'Memos for the units named on them.', version: 0 },
  { id: 'l2', rank: 2, name: 'Confidential', version: 0 },
]
const north: OrgUnit = {
  id: 'n',
  legalEntityId: 'e',
  code: 'N',
  name: 'North Region',
  validFrom: '2026-01-01',
  version: 0,
}

function adminBackend(classification: ClassificationLevel[] = [level]) {
  server.use(
    sessionHandler(signedInSession(true)),
    accessHandler(['identity.users.manage', 'authz.roles.manage', 'authz.classifications.manage']),
    http.get(`${API_ORIGIN}/api/v1/authz/permissions`, () => HttpResponse.json<PermissionInfo[]>(permissions)),
    http.get(`${API_ORIGIN}/api/v1/authz/roles`, () => HttpResponse.json<Role[]>(roles)),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>(classification),
    ),
    http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([north])),
  )
}

const omar: AdminUser = {
  id: 'u1',
  email: 'omar@bank.example',
  displayName: 'Omar Haddad',
  status: 'ACTIVE',
  tenantAdmin: false,
  mfaEnrolled: true,
  version: 1,
}

function userBackend(grants: Grant[], target: AdminUser = omar) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/admin/users/u1`, () => HttpResponse.json<AdminUser>(target)),
    http.get(`${API_ORIGIN}/api/v1/org/users/u1/assignments`, () => HttpResponse.json<OrgUserPosition[]>([])),
    http.get(`${API_ORIGIN}/api/v1/authz/users/u1/access`, () =>
      HttpResponse.json<UserAccess>({ grants, clearance: level }),
    ),
  )
}

describe('permission groups', () => {
  it('puts every permission in one of five groups, in order, and an unknown one last', () => {
    const groups = groupPermissions([
      { key: 'audit.read' },
      { key: 'memo.create' },
      { key: 'something.new' },
      { key: 'directory.read' },
    ])
    expect(groups.map((g) => [g.id, g.items.map((p) => p.key)])).toEqual([
      ['organisation', ['directory.read']],
      ['memos', ['memo.create']],
      ['records', ['audit.read', 'something.new']],
    ])
  })
})

describe('roles', () => {
  it('lists built-in roles in the user’s language with View permissions, and custom roles with Edit and Remove', async () => {
    const user = userEvent.setup()
    adminBackend()
    const { container } = renderRoute('/admin/roles')

    const table = await screen.findByRole('table', { name: 'Roles of the organisation' }, { timeout: 15_000 })
    expect(await within(table).findByRole('button', { name: 'Organisation administrator' })).toBeInTheDocument()
    expect(within(table).getByText(/Everything, except the permissions given on purpose/)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(table).getByRole('button', { name: 'Actions for Organisation administrator' }))
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual(['View permissions'])
    await user.keyboard('{Escape}')
    await user.click(within(table).getByRole('button', { name: 'Actions for Branch auditor' }))
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual(['Edit', 'Remove'])
  })

  it('shows a built-in role read-only with the note, and copies it into a new role', async () => {
    const user = userEvent.setup()
    adminBackend()
    renderRoute('/admin/roles')

    await user.click(await screen.findByRole('button', { name: 'Org directory administrator' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Org directory administrator' })
    expect(within(dialog).getByText('Built-in roles cannot change. Copy it to make your own.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
    // Only what the role holds, ticked and greyed, in its groups.
    const boxes = within(dialog).getAllByRole('checkbox')
    expect(boxes).toHaveLength(2)
    for (const box of boxes) {
      expect(box).toBeChecked()
      expect(box).toHaveAttribute('aria-disabled', 'true')
    }
    expect(within(dialog).getByRole('group', { name: 'Organisation' })).toBeInTheDocument()
    await expectNoA11yViolations(dialog)

    await user.click(within(dialog).getByRole('button', { name: 'Copy to a new role' }))
    const copy = await screen.findByRole('dialog', { name: 'New role' })
    expect(within(copy).getByRole('checkbox', { name: /Manage units, positions and assignments/ })).toBeChecked()
    expect(within(copy).getByRole('checkbox', { name: /Read the audit history/ })).not.toBeChecked()
    expect(within(copy).getByText('2 of 5 chosen')).toBeInTheDocument()
  })

  it('asks for at least one permission and labels the committee and settings permissions', async () => {
    const user = userEvent.setup()
    let sent = 0
    adminBackend()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/authz/roles`, () => {
        sent += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderRoute('/admin/roles')

    await user.click(await screen.findByRole('button', { name: 'New role' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New role' })
    expect(within(dialog).getByRole('checkbox', { name: /Manage organisation settings/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: /Manage committees and their members/ })).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/^Name/), 'Readers')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    await expectFocused(within(dialog).getAllByRole('checkbox')[0]!)
    expect(sent).toBe(0)
    await expectNoA11yViolations(dialog)
  })
})

describe('classification', () => {
  it('moves a level up the list with the up arrow (D3), after the step-up the server asks for', async () => {
    const user = userEvent.setup()
    let order: string[] = []
    adminBackend(levels)
    server.use(
      http.post(`${API_ORIGIN}/api/v1/authz/classification-levels/order`, async ({ request }) => {
        order = ((await request.json()) as { levelIds: string[] }).levelIds
        const byId = new Map(levels.map((l) => [l.id, l]))
        return HttpResponse.json<ClassificationLevel[]>(order.map((id, rank) => ({ ...byId.get(id)!, rank })))
      }),
    )
    const { container } = renderRoute('/admin/classifications')

    const table = await screen.findByRole(
      'table',
      { name: 'Classification levels, least sensitive first' },
      {
        timeout: 15_000,
      },
    )
    expect(await within(table).findByText('Least sensitive')).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: 'Make Public less sensitive' })).toBeDisabled()
    expect(within(table).getByRole('button', { name: 'Make Confidential more sensitive' })).toBeDisabled()
    await expectNoA11yViolations(container)

    const up = within(table).getByRole('button', { name: 'Make Restricted less sensitive' })
    // The arrow on the button that moves a level up points up.
    expect(up.querySelector('svg')).toHaveClass('lucide-arrow-up')
    await user.click(up)
    await waitFor(() => {
      expect(order).toEqual(['l1', 'l0', 'l2'])
    })
    await waitFor(() => {
      const names = within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent)
      expect(names[0]).toContain('Restricted')
    })
  })

  it('says above the list when a move is refused', async () => {
    const user = userEvent.setup()
    adminBackend(levels)
    server.use(
      http.post(`${API_ORIGIN}/api/v1/authz/classification-levels/order`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:validation', status: 400 }, { status: 400 }),
      ),
    )
    renderRoute('/admin/classifications')

    await user.click(await screen.findByRole('button', { name: 'Make Restricted more sensitive' }, { timeout: 15_000 }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('Someone changed the levels meanwhile.')
  })

  it('keeps a refused removal in its dialog with what to do first', async () => {
    const user = userEvent.setup()
    adminBackend(levels)
    server.use(
      http.delete(`${API_ORIGIN}/api/v1/authz/classification-levels/l1`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:refused', status: 409, reason: 'IN_USE' }, { status: 409 }),
      ),
    )
    renderRoute('/admin/classifications')

    await user.click(await screen.findByRole('button', { name: 'Actions for Restricted' }, { timeout: 15_000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove this level?' })
    expect(within(dialog).getByText('Memos for the units named on them.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Some people are cleared to this level: change their clearance first.',
    )
  })
})

describe('user access', () => {
  it('gives a role limited to a unit after the step-up the server asks for', async () => {
    const user = userEvent.setup()
    adminBackend()
    const grants: Grant[] = []
    let steppedUp = false
    userBackend(grants)
    server.use(
      http.post(`${API_ORIGIN}/api/v1/authz/users/u1/grants`, async ({ request }) => {
        if (!steppedUp) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          )
        }
        const body = (await request.json()) as { roleId: string; scopeUnitId?: string }
        const grant: Grant = {
          id: 'g1',
          roleId: body.roleId,
          roleName: 'x',
          builtIn: 'org_admin',
          ...(body.scopeUnitId ? { scopeUnitId: body.scopeUnitId } : {}),
          grantedAt: '2026-11-02T08:00:00Z',
        }
        grants.push(grant)
        return HttpResponse.json<Grant>(grant, { status: 201 })
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/admin/users/u1')

    await user.click(await screen.findByRole('button', { name: 'Give a role' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Give a role' })
    const where = within(dialog).getByRole('combobox', { name: 'Where' })
    expect(where).toBeDisabled()
    // Role and Where are Comboboxes (redesign E02 T6b): open the trigger, then choose the option.
    await user.click(within(dialog).getByRole('combobox', { name: /^Role/ }))
    await user.click(await screen.findByRole('option', { name: 'Org directory administrator' }))
    expect(where).toBeEnabled()
    await user.click(where)
    await user.click(await screen.findByRole('option', { name: 'North Region' }))
    await user.click(within(dialog).getByRole('button', { name: 'Give a role' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    const table = await screen.findByRole('table', { name: 'Roles given to this person' })
    expect(await within(table).findByText('North Region')).toBeInTheDocument()
    expect(grants[0]?.scopeUnitId).toBe('n')
  })

  it('puts the account actions in the header, two at most, and keeps a refused revoke in its dialog', async () => {
    const user = userEvent.setup()
    adminBackend()
    userBackend(
      [{ id: 'g1', roleId: 'r-admin', roleName: 'x', builtIn: 'tenant_admin', grantedAt: '2026-01-12T08:00:00Z' }],
      {
        ...omar,
        status: 'LOCKED',
      },
    )
    server.use(
      http.delete(`${API_ORIGIN}/api/v1/authz/grants/g1`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:refused', status: 409, reason: 'LAST_ADMIN' }, { status: 409 }),
      ),
    )
    const { container } = renderRoute('/admin/users/u1')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Omar Haddad' }, { timeout: 15_000 }),
    ).toBeInTheDocument()
    // Locked: Unlock stays a button; the other three are under ⋯, Deactivate last.
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More account actions' }))
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'Reset two-step sign-in',
      'Sign out everywhere',
      'Deactivate',
    ])
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Change clearance' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    const table = await screen.findByRole('table', { name: 'Roles given to this person' })
    await user.click(await within(table).findByRole('button', { name: 'Revoke Organisation administrator' }))
    const dialog = await screen.findByRole('dialog', { name: 'Revoke this role?' })
    expect(within(dialog).getByText('Organisation administrator')).toBeInTheDocument()
    expect(within(dialog).getByText(/Whole organisation · Given on/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Revoke' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The organisation needs at least one active administrator.',
    )
  })

  it('changes the clearance among the levels, the current one marked', async () => {
    const user = userEvent.setup()
    let sent: { levelId?: string } = {}
    adminBackend(levels)
    userBackend([])
    server.use(
      http.put(`${API_ORIGIN}/api/v1/authz/users/u1/clearance`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json<ClassificationLevel>(levels[2])
      }),
    )
    renderRoute('/admin/users/u1')

    await user.click(await screen.findByRole('button', { name: 'Change clearance' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Change clearance' })
    const current = within(dialog).getByRole('radio', { name: /Public/ })
    expect(current).toBeChecked()
    expect(within(dialog).getByText('Current')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: /Confidential/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save clearance' }))
    await screen.findByText('Saved.')
    expect(sent.levelId).toBe('l2')
  })
})
