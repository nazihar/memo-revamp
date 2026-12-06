import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { DistributionListRequest, DistributionListView, MyAccess } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const committee: DistributionListView = {
  id: 'l1',
  name: 'Credit committee',
  version: 4,
  members: [
    { kind: 'POSITION', id: 'p1', name: 'Head of Credit', holder: { id: 'u1', name: 'Farhana Rahman' } },
    { kind: 'POSITION', id: 'p2', name: 'Branch Manager, Uttara' },
    { kind: 'USER', id: 'u2', name: 'Nusrat Jahan', jobTitle: 'Credit Risk Manager' },
    { kind: 'USER', id: 'u3', name: 'Karim Reza' },
  ],
}

function handlers(lists: DistributionListView[]) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(['memo.distribution.manage']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/distribution-lists`, () => HttpResponse.json(lists)),
  ]
}

describe('distribution lists (redesign E07 T6)', () => {
  it('shows each list’s make-up and first members; a position’s holder, or Vacant, and a person’s job title', async () => {
    const user = userEvent.setup()
    server.use(...handlers([committee]))
    const { container } = renderRoute('/admin/distribution-lists')

    const row = (await screen.findByRole('rowheader', { name: /Credit committee/ }, { timeout: 10_000 })).closest(
      'tr',
    ) as HTMLElement
    expect(within(row).getByText('2 positions, 2 people')).toBeInTheDocument()
    expect(within(row).getByText('+1 more')).toBeInTheDocument()
    expect(screen.getByText(/^1 list\./)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(row).getByRole('button', { name: 'Credit committee' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit Credit committee' })
    expect(within(dialog).getByText('Position · Farhana Rahman holds it now')).toBeInTheDocument()
    expect(within(dialog).getByText('Position · Vacant')).toBeInTheDocument()
    expect(within(dialog).getByText('Person · Credit Risk Manager')).toBeInTheDocument()
    expect(within(dialog).getByText('4 members')).toBeInTheDocument()
    await expectNoA11yViolations(document.body)
  }, 20_000)

  it('says nothing of holders to someone who may not read the directory', async () => {
    const user = userEvent.setup()
    server.use(
      // First, so it wins over accessHandler, which always gives directory.read: this viewer has only the lists' permission.
      http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
        HttpResponse.json<MyAccess>({
          permissions: [{ key: 'memo.distribution.manage', tenantWide: true, scopeUnitIds: [] }],
          clearance: { rank: 0, name: 'Public' },
        }),
      ),
      ...handlers([{ ...committee, members: [{ kind: 'POSITION', id: 'p2', name: 'Branch Manager, Uttara' }] }]),
    )
    renderRoute('/admin/distribution-lists')

    await user.click(await screen.findByRole('button', { name: 'Credit committee' }, { timeout: 10_000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit Credit committee' })
    expect(within(dialog).getByText('Branch Manager, Uttara').parentElement).toHaveTextContent(
      /^Branch Manager, UttaraPosition$/,
    )
    expect(within(dialog).queryByText(/Vacant/)).not.toBeInTheDocument()
  }, 20_000)

  it('creates a list: a name and a member are required, and a name in use comes back under Name', async () => {
    const user = userEvent.setup()
    const bodies: DistributionListRequest[] = []
    server.use(
      ...handlers([]),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'u5', displayName: 'Demo Auditor', email: 'audit@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.post(`${API_ORIGIN}/api/v1/distribution-lists`, async ({ request }) => {
        bodies.push((await request.json()) as DistributionListRequest)
        if (bodies.length === 1) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:refused', status: 409, reason: 'NAME_TAKEN' },
            { status: 409 },
          )
        }
        return HttpResponse.json({ id: 'l9', name: 'Audit', version: 0, members: [] }, { status: 201 })
      }),
    )
    renderRoute('/admin/distribution-lists')

    expect(await screen.findByText('No distribution lists yet.', {}, { timeout: 10_000 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add list' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add list' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    expect(within(dialog).getByText('Add at least one member.')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)

    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Audit')
    await typeInPicker(user, within(dialog).getByRole('combobox', { name: 'Member' }), 'Demo Au')
    await user.click(await screen.findByRole('option', { name: /Demo Auditor/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add member' }))
    expect(within(dialog).getByText('Person · audit@bank.example')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Another list in use has this name.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /^Name/ })).toHaveAttribute('aria-invalid', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(bodies[1]).toEqual({ name: 'Audit', members: [{ kind: 'USER', id: 'u5' }] })
  }, 20_000)

  it('switches a list off after a confirmation that names it; a refusal stays in the dialog', async () => {
    const user = userEvent.setup()
    const deleted = vi.fn()
    let calls = 0
    server.use(
      ...handlers([committee]),
      http.delete(`${API_ORIGIN}/api/v1/distribution-lists/l1`, ({ request }) => {
        calls += 1
        deleted(request.headers.get('If-Match'))
        if (calls === 1) return HttpResponse.json({ status: 412 }, { status: 412 })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/admin/distribution-lists')

    await user.click(await screen.findByRole('button', { name: 'Actions for Credit committee' }, { timeout: 10_000 }))
    await user.click(await screen.findByRole('menuitem', { name: /Switch off/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Switch off Credit committee?' })
    expect(dialog).toHaveTextContent('Memos that were copied to it keep it')
    await user.click(within(dialog).getByRole('button', { name: 'Switch off' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Someone changed this list meanwhile. Open it again.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Switch off' }))
    await screen.findByText('The list is switched off. Memos that used it keep it.')
    expect(deleted).toHaveBeenCalledWith('"4"')
  }, 20_000)
})
