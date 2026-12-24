// Audit (redesign E07 T11, design §4.9): labels beside the object type (X11), the per-field change, the period check
// and the Export dialog with its filter warning.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuditEvent, AuditExportRequest, AuditPage } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { auditChanges } from './audit-changes'

const locked: AuditEvent = {
  seq: 42,
  occurredAt: '2026-12-05T08:02:00Z',
  actorType: 'SYSTEM',
  action: 'identity.user.locked',
  objectType: 'identity.user',
  objectId: 'u7',
  objectLabel: 'Kamal Hasan',
  before: { status: 'ACTIVE' },
  after: { status: 'LOCKED' },
}

const granted: AuditEvent = {
  seq: 41,
  occurredAt: '2026-12-05T07:12:00Z',
  actorType: 'USER',
  actorId: 'u1',
  actorName: 'Arif Rahman',
  action: 'authz.grant.created',
  objectType: 'authz.grant',
  objectId: 'g1',
  after: { role: 'Dashboard viewer', scope: 'Credit Risk', userId: 'u9', until: null },
}

const renamed: AuditEvent = {
  seq: 40,
  occurredAt: '2026-12-04T11:40:00Z',
  actorType: 'PLATFORM_OPERATOR',
  action: 'tenant.custom.thing',
  objectType: 'tenant_widget',
}

function auditHandler(items: AuditEvent[], queries: URLSearchParams[] = []) {
  return http.get(`${API_ORIGIN}/api/v1/admin/audit`, ({ request }) => {
    const params = new URL(request.url).searchParams
    queries.push(params)
    const action = params.get('action')
    return HttpResponse.json<AuditPage>({
      people: { u9: 'Lutfa Begum' },
      items: items.filter((e) => !action || e.action.startsWith(action)),
    })
  })
}

const created = vi.fn(() => 'blob:audit')

beforeEach(() => {
  server.use(sessionHandler(signedInSession(true)), accessHandler(['audit.read']), csrfHandler())
  Object.defineProperty(URL, 'createObjectURL', { value: created, configurable: true })
  created.mockClear()
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('audit changes', () => {
  it('lists the fields that differ, and every field of an entry that only creates', () => {
    expect(auditChanges({ status: 'ACTIVE', id: 'u7' }, { status: 'LOCKED', id: 'u7' })).toEqual([
      { field: 'status', before: 'ACTIVE', after: 'LOCKED' },
    ])
    expect(auditChanges(null, { roles: ['a', 'b'], until: null, n: 3 })).toEqual([
      { field: 'roles', before: '—', after: 'a, b' },
      { field: 'n', before: '—', after: '3' },
    ])
    expect(auditChanges({ order: { x: 1 } }, undefined)).toEqual([{ field: 'order', before: '{"x":1}', after: '—' }])
  })
})

/** Finds an action by its words in the filter and chooses it. */
async function pickAction(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Recorded action' }))
  await user.type(await screen.findByRole('searchbox', { name: 'Find a recorded action' }), name)
  await user.click(await screen.findByRole('radio', { name }))
}

describe('the audit page', () => {
  it('says actions, objects and values in plain words, and opens an entry with its codes beside the list', async () => {
    const user = userEvent.setup()
    server.use(auditHandler([locked, granted, renamed]))
    const { container } = renderRoute('/admin/audit')

    await screen.findByText('User locked', {}, { timeout: 10_000 })
    const table = screen.getByRole('table', { name: 'Audit entries, newest first' })
    const row = within(table).getByText('User locked').closest('tr')!
    // X11: the label beside the type in words.
    expect(row).toHaveTextContent('User · Kamal Hasan')
    expect(row).toHaveTextContent('Status: Active → Locked')
    expect(within(row).getByText('System')).toHaveClass('italic')
    const grant = within(table).getByText('Role given', { selector: '.font-medium' }).closest('tr')!
    expect(grant).toHaveTextContent('Role, Scope, and User')
    // An action and a type with no words here are read from their codes.
    const other = within(table).getByText('Tenant · Custom · Thing').closest('tr')!
    expect(other).toHaveTextContent('Tenant widget')
    expect(other).toHaveTextContent('Platform operator')
    // No code on the page itself.
    expect(within(table).queryByText('identity.user.locked')).not.toBeInTheDocument()
    expect(screen.getByText(/^Times are in .+\. Older entries load as you ask for them\.$/)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(row).getByRole('button', { name: 'Details' }))
    let panel = await screen.findByRole('dialog', { name: 'User locked' })
    const diff = within(panel).getByRole('table', { name: 'What changed' })
    expect(within(diff).getByRole('rowheader', { name: 'Status' }).closest('tr')).toHaveTextContent(
      'StatusActiveLocked',
    )
    expect(within(panel).getByText('identity.user.locked')).toBeInTheDocument()
    expect(within(panel).getByText('u7')).toBeInTheDocument()
    expect(within(panel).getByText('42')).toBeInTheDocument()
    await expectNoA11yViolations(panel)
    await user.click(within(panel).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // A person named by id is said by name.
    await user.click(within(grant).getByRole('button', { name: 'Details' }))
    panel = await screen.findByRole('dialog', { name: 'Role given' })
    expect(within(panel).getByRole('rowheader', { name: 'User' }).closest('tr')).toHaveTextContent('User—Lutfa Begum')
  }, 20_000)

  it('says a period longer than a year under Dates, and keeps the last list', async () => {
    const user = userEvent.setup()
    const queries: URLSearchParams[] = []
    server.use(auditHandler([locked], queries))
    renderRoute('/admin/audit')

    await screen.findByText('User locked', {}, { timeout: 10_000 })
    const asked = queries.length
    await user.click(screen.getByRole('button', { name: /^Dates: / }))
    const period = await screen.findByRole('textbox', { name: 'Dates' })
    await user.clear(period)
    await user.type(period, '2024-01-01 – 2026-01-01')
    await user.keyboard('{Enter}')
    expect(await screen.findByText('At most one year at a time.')).toBeInTheDocument()
    expect(period).toHaveAttribute('aria-invalid', 'true')
    expect(queries).toHaveLength(asked)
    expect(screen.getByText('User locked')).toBeInTheDocument()
  }, 20_000)

  it('offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    server.use(auditHandler([locked]))
    renderRoute('/admin/audit')

    await screen.findByText('User locked', {}, { timeout: 10_000 })
    await pickAction(user, 'Memos: everything')
    expect(await screen.findByText('Nothing in this period.')).toBeInTheDocument()
    expect(screen.getByText('Try a longer period, or clear the filters.')).toBeInTheDocument()
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    await user.click(clear[clear.length - 1]!)
    expect(await screen.findByText('User locked')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recorded action' })).toBeInTheDocument()
  }, 20_000)

  it('exports in a dialog that warns when filters apply, and keeps a refusal inside it', async () => {
    const user = userEvent.setup()
    const bodies: AuditExportRequest[] = []
    let calls = 0
    server.use(
      auditHandler([locked, granted]),
      http.post(`${API_ORIGIN}/api/v1/admin/audit/export`, async ({ request }) => {
        bodies.push((await request.json()) as AuditExportRequest)
        calls += 1
        return calls === 1
          ? HttpResponse.json(
              { type: 'urn:memo:problem:rate-limited', status: 429, title: 'Too many requests' },
              { status: 429 },
            )
          : new HttpResponse('zip', { headers: { 'Content-Type': 'application/zip' } })
      }),
    )
    renderRoute('/admin/audit')
    await screen.findByText('User locked', {}, { timeout: 10_000 })

    // Without filters: the period only, no warning.
    await user.click(screen.getByRole('button', { name: 'Export' }))
    let dialog = await screen.findByRole('dialog', { name: 'Export audit entries' })
    expect(dialog).toHaveTextContent(/Without filters it proves nothing is missing\./)
    expect(dialog).toHaveTextContent(/^.*Entries from .+ to .+\./)
    expect(within(dialog).queryByTestId('audit-export-filtered')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await pickAction(user, 'Roles and clearance: everything')
    await vi.waitFor(() => {
      expect(screen.queryByText('User locked')).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Export' }))
    dialog = await screen.findByRole('dialog', { name: 'Export audit entries' })
    expect(within(dialog).getByTestId('audit-export-filtered')).toHaveTextContent(
      'Filtered: Action “Roles and clearance: everything”. Only the matching entries are exported, so the export cannot prove that nothing is missing.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Export' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Not doneToo many exports this hour. Try again later.',
    )
    expect(bodies[0]).toMatchObject({ action: 'authz.' })
    expect(bodies[0]?.from).toMatch(/Z$/)

    await user.click(within(dialog).getByRole('button', { name: 'Export' }))
    expect(await screen.findByText('Export downloaded.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Export audit entries' })).not.toBeInTheDocument()
    expect(created).toHaveBeenCalled()
  }, 20_000)
})
