import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { AdminUser, InviteUserRequest, Role } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { userActionsFor } from './user-action-rules'
import type { UserCounts } from './user-counts'

const ME = signedInSession(true).user?.id ?? ''

const person = (over: Partial<AdminUser> & Pick<AdminUser, 'id' | 'displayName'>): AdminUser => ({
  email: `${over.id}@bank.example`,
  status: 'ACTIVE',
  tenantAdmin: false,
  mfaEnrolled: true,
  version: 1,
  ...over,
})

const people: AdminUser[] = [
  person({ id: ME, displayName: 'Nadia Karim', tenantAdmin: true, lastLoginAt: '2026-12-01T08:00:00Z' }),
  person({ id: 'u2', displayName: 'Omar Haddad', lastLoginAt: '2026-11-30T09:15:00Z' }),
  person({ id: 'u3', displayName: 'Kamal Hasan', status: 'LOCKED' }),
  person({ id: 'u4', displayName: 'Lutfa Begum', status: 'INVITED', mfaEnrolled: false }),
]

function usersBackend(onList?: (url: URL) => void, counts?: UserCounts) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/admin/users/counts`, () =>
      counts ? HttpResponse.json(counts) : HttpResponse.json({}, { status: 500 }),
    ),
    sessionHandler(signedInSession(true)),
    accessHandler(['identity.users.manage']),
    http.get(`${API_ORIGIN}/api/v1/admin/users`, ({ request }) => {
      const url = new URL(request.url)
      onList?.(url)
      const status = url.searchParams.get('status')
      const q = url.searchParams.get('q')?.toLowerCase()
      const items = people.filter(
        (p) => (!status || p.status === status) && (!q || p.displayName.toLowerCase().startsWith(q)),
      )
      return HttpResponse.json({ items, total: items.length })
    }),
  )
}

describe('the account actions offered', () => {
  it('follow the board’s order, Deactivate last, and never sign out or end one’s own account', () => {
    expect(userActionsFor({ status: 'LOCKED', mfaEnrolled: true }, false)).toEqual([
      'unlock',
      'edit',
      'mfaReset',
      'revokeSessions',
      'deactivate',
    ])
    expect(userActionsFor({ status: 'DEACTIVATED', mfaEnrolled: true }, false)).toEqual(['reactivate', 'mfaReset'])
    expect(userActionsFor({ status: 'INVITED', mfaEnrolled: false }, false)).toEqual([
      'resendInvitation',
      'edit',
      'revokeSessions',
      'deactivate',
    ])
    expect(userActionsFor({ status: 'ACTIVE', mfaEnrolled: true }, true)).toEqual(['edit'])
  })
})

describe('users', () => {
  it('lists people with status tabs and their counts, and asks the server for the tab and the search', async () => {
    const user = userEvent.setup()
    const asked: URL[] = []
    usersBackend((url) => asked.push(url), {
      active: 2,
      invited: 1,
      locked: 1,
      deactivated: 0,
      lockedOut: { count: 0, people: [] },
    })
    const { container } = renderRoute('/admin/users')

    const table = await screen.findByRole('table', { name: 'Users of the organisation' }, { timeout: 15_000 })
    expect(await within(table).findByRole('link', { name: 'Nadia Karim (you)' })).toBeInTheDocument()
    expect(within(table).getAllByRole('row')).toHaveLength(people.length + 1)
    const tabs = screen.getByRole('tablist', { name: 'Show users' })
    expect(await within(tabs).findByRole('tab', { name: 'All 4' })).toHaveAttribute('aria-selected', 'true')
    expect(within(tabs).getByRole('tab', { name: 'Deactivated 0' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(tabs).getByRole('tab', { name: 'Locked 1' }))
    await waitFor(() => {
      expect(screen.queryByText('Omar Haddad')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Kamal Hasan')).toBeInTheDocument()
    expect(asked.at(-1)?.searchParams.get('status')).toBe('LOCKED')

    await user.type(screen.getByRole('searchbox', { name: 'Search users' }), 'zz')
    expect(await screen.findByText('No users match.')).toBeInTheDocument()
    expect(asked.at(-1)?.searchParams.get('q')).toBe('zz')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('Kamal Hasan')).toBeInTheDocument()
  })

  it('narrows by role and by two-step sign-in on the server, and says how many it found (item 17)', async () => {
    const user = userEvent.setup()
    const asked: URL[] = []
    usersBackend((url) => asked.push(url))
    server.use(
      http.get(`${API_ORIGIN}/api/v1/authz/roles`, () =>
        HttpResponse.json([{ id: 'r-auditor', name: 'Auditor', builtin: 'AUDITOR', permissions: [], version: 1 }]),
      ),
    )
    renderRoute('/admin/users')
    expect(await screen.findByText('4 results')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Role' }))
    await user.click(await screen.findByRole('radio', { name: 'Auditor' }))
    await waitFor(() => {
      expect(asked.at(-1)?.searchParams.get('role')).toBe('r-auditor')
    })
    await user.click(screen.getByRole('button', { name: 'Two-step sign-in' }))
    await user.click(await screen.findByRole('radio', { name: 'Off' }))
    await waitFor(() => {
      expect(asked.at(-1)?.searchParams.get('mfa')).toBe('false')
    })
    expect(asked.at(-1)?.searchParams.get('role')).toBe('r-auditor')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(asked.at(-1)?.searchParams.has('mfa')).toBe(false)
    })
    expect(asked.at(-1)?.searchParams.has('role')).toBe(false)
  })

  it('offers the row’s actions in a menu, Open first; one’s own row only opens, and says why', async () => {
    const user = userEvent.setup()
    usersBackend()
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Actions for Kamal Hasan' }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual([
      'Open profile and access',
      'Unlock',
      'Reset two-step sign-in',
      'Sign out everywhere',
      'Deactivate',
    ])
    await user.keyboard('{Escape}')
    // The counts failed to load: the tabs carry their names alone.
    expect(screen.getByRole('tab', { name: 'All' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Actions for Nadia Karim' }))
    const own = await screen.findAllByRole('menuitem')
    expect(own).toHaveLength(1)
    expect(own[0]).toHaveTextContent('You cannot deactivate or sign out your own account here.')
  })

  it('keeps a refused deactivation in its dialog, and the dialog open', async () => {
    const user = userEvent.setup()
    let tries = 0
    usersBackend()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/admin/users/u2/deactivate`, ({ request }) => {
        tries += 1
        expect(request.headers.get('If-Match')).toBe('"1"')
        return HttpResponse.json(
          { type: 'urn:memo:problem:refused', status: 409, reason: 'LAST_ADMIN', detail: 'x' },
          { status: 409 },
        )
      }),
    )
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Actions for Omar Haddad' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Deactivate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate Omar Haddad?' })
    expect(within(dialog).getByText('u2@bank.example')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('The organisation needs at least one active administrator.')
    expect(screen.getByRole('dialog', { name: 'Deactivate Omar Haddad?' })).toBeInTheDocument()
    expect(tries).toBe(1)
    await expectNoA11yViolations(dialog)
  })

  it('says what the invitation lacks, in the dialog (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    let sent = 0
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['identity.users.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/users`, () => HttpResponse.json({ items: [] })),
      http.post(`${API_ORIGIN}/api/v1/admin/users`, () => {
        sent += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderRoute('/admin/users')

    // Nobody yet: the dashed box offers the invitation too.
    expect(await screen.findByText('Nobody can sign in yet.', undefined)).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Invite user' })[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'Invite a user' })
    const send = within(dialog).getByRole('button', { name: 'Send invitation' })
    await user.click(send)
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(within(dialog).getByLabelText('Work email')).toHaveFocus()
    expect(send).toBeEnabled()
    expect(within(dialog).getByRole('checkbox', { name: 'Administrator of the organisation' })).not.toBeChecked()
    await expectNoA11yViolations(dialog)
    expect(sent).toBe(0)
  })

  it('gives a role, a clearance and a position with the invitation (item 23), a refusal at its field', async () => {
    const user = userEvent.setup()
    const sent: InviteUserRequest[] = []
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['identity.users.manage', 'authz.roles.manage', 'authz.classifications.manage', 'org.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/users`, () => HttpResponse.json({ items: people, total: people.length })),
      http.get(`${API_ORIGIN}/api/v1/authz/roles`, () =>
        HttpResponse.json<Role[]>([
          { id: 'r1', name: 'Branch auditor', permissions: ['org.manage'], grants: 0, version: 0 },
        ]),
      ),
      http.get(`${API_ORIGIN}/api/v1/authz/permissions`, () =>
        HttpResponse.json([{ key: 'org.manage', scopable: true, privileged: true }]),
      ),
      http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
        HttpResponse.json([
          { id: 'l0', rank: 0, name: 'Public', version: 0 },
          { id: 'l1', rank: 1, name: 'Confidential', version: 0 },
        ]),
      ),
      http.get(`${API_ORIGIN}/api/v1/org/units`, () =>
        HttpResponse.json([
          { id: 'n', legalEntityId: 'e', code: 'N', name: 'North Region', validFrom: '2026-01-01', version: 0 },
        ]),
      ),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [],
          positions: [{ id: 'p1', title: 'Credit Officer', unitId: 'n', unitName: 'North Region' }],
          units: [],
        }),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/users`, async ({ request }) => {
        sent.push((await request.json()) as InviteUserRequest)
        return sent.length === 1
          ? HttpResponse.json({ type: 'urn:memo:problem:refused', status: 409, reason: 'OVERLAP' }, { status: 409 })
          : HttpResponse.json({}, { status: 201 })
      }),
    )
    renderRoute('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Invite user' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Invite a user' })
    await user.type(within(dialog).getByLabelText('Work email'), 'new@bank.example')
    await user.type(within(dialog).getByLabelText('Full name'), 'New Person')
    await typeInPicker(user, await within(dialog).findByRole('combobox', { name: /^Position/ }), 'Cre')
    await user.click(await screen.findByRole('option', { name: /Credit Officer/ }))
    // Where appears with a role, and only what the role allows can be limited.
    expect(within(dialog).queryByRole('combobox', { name: 'Where' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('combobox', { name: 'Role' }))
    await user.click(await screen.findByRole('option', { name: 'Branch auditor' }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Where' }))
    await user.click(await screen.findByRole('option', { name: 'North Region' }))
    await user.click(await within(dialog).findByRole('combobox', { name: 'Clearance' }))
    await user.click(await screen.findByRole('option', { name: 'Confidential' }))
    await expectNoA11yViolations(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    expect(
      await within(dialog).findByText('Someone holds this position already. Choose a vacant one.'),
    ).toBeInTheDocument()
    expect(sent[0]).toEqual({
      email: 'new@bank.example',
      displayName: 'New Person',
      tenantAdmin: false,
      roleId: 'r1',
      roleUnitId: 'n',
      clearanceLevelId: 'l1',
      positionId: 'p1',
    })
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    expect(await screen.findByText('Invitation sent to new@bank.example.')).toBeInTheDocument()
  }, 20_000)

  it('leaves out what the administrator may not give', async () => {
    const user = userEvent.setup()
    usersBackend()
    renderRoute('/admin/users')
    await user.click(await screen.findByRole('button', { name: 'Invite user' }, { timeout: 15_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Invite a user' })
    expect(within(dialog).queryByText('What they start with')).not.toBeInTheDocument()
  })
})
