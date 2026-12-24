// Audit (redesign E07 T11, design §4.9): labels beside the object type (X11), the per-field change, the period check
// and the Export dialog with its filter warning.
import { screen, within } from '@testing-library/react'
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
      people: {},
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

describe('the audit page', () => {
  it('shows the object’s name beside its type, the change in one line, and each field on Details', async () => {
    const user = userEvent.setup()
    server.use(auditHandler([locked, granted, renamed]))
    const { container } = renderRoute('/admin/audit')

    await screen.findByText('identity.user.locked', {}, { timeout: 10_000 })
    const table = screen.getByRole('table', { name: 'Audit entries, newest first' })
    const row = within(table).getByText('identity.user.locked').closest('tr')!
    // X11: the label beside the type in words.
    expect(row).toHaveTextContent('User · Kamal Hasan')
    expect(row).toHaveTextContent('status: ACTIVE → LOCKED')
    expect(within(row).getByText('System')).toHaveClass('italic')
    // Several fields: their names; a type with no words shows as recorded, and an entry without a change has no Details.
    const grant = within(table).getByText('authz.grant.created').closest('tr')!
    expect(grant).toHaveTextContent('Role given')
    expect(grant).toHaveTextContent('role, scope, and userId')
    const other = within(table).getByText('tenant.custom.thing').closest('tr')!
    expect(other).toHaveTextContent('tenant_widget')
    expect(other).toHaveTextContent('Platform operator')
    expect(within(other).queryByRole('button', { name: 'Details' })).not.toBeInTheDocument()
    expect(screen.getByText(/^Times are in .+\. Older entries load as you ask for them\.$/)).toBeInTheDocument()

    const details = within(row).getByRole('button', { name: 'Details' })
    expect(details).toHaveAttribute('aria-expanded', 'false')
    await user.click(details)
    expect(within(row).getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-expanded', 'true')
    const diff = within(row).getByRole('table', { name: 'What changed' })
    expect(within(diff).getByRole('rowheader', { name: 'status' }).closest('tr')).toHaveTextContent(
      'statusACTIVELOCKED',
    )
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says a period longer than a year under Dates, and keeps the last list', async () => {
    const user = userEvent.setup()
    const queries: URLSearchParams[] = []
    server.use(auditHandler([locked], queries))
    renderRoute('/admin/audit')

    await screen.findByText('identity.user.locked', {}, { timeout: 10_000 })
    const asked = queries.length
    await user.click(screen.getByRole('button', { name: /^Dates: / }))
    const period = await screen.findByRole('textbox', { name: 'Dates' })
    await user.clear(period)
    await user.type(period, '2024-01-01 – 2026-01-01')
    await user.keyboard('{Enter}')
    expect(await screen.findByText('At most one year at a time.')).toBeInTheDocument()
    expect(period).toHaveAttribute('aria-invalid', 'true')
    expect(queries).toHaveLength(asked)
    expect(screen.getByText('identity.user.locked')).toBeInTheDocument()
  }, 20_000)

  it('offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    server.use(auditHandler([locked]))
    renderRoute('/admin/audit')

    await screen.findByText('identity.user.locked', {}, { timeout: 10_000 })
    await user.type(screen.getByRole('searchbox', { name: 'Search actions' }), 'memo.')
    expect(await screen.findByText('Nothing in this period.')).toBeInTheDocument()
    expect(screen.getByText('Try a longer period, or clear the filters.')).toBeInTheDocument()
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    await user.click(clear[clear.length - 1]!)
    expect(await screen.findByText('identity.user.locked')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search actions' })).toHaveValue('')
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
    await screen.findByText('identity.user.locked', {}, { timeout: 10_000 })

    // Without filters: the period only, no warning.
    await user.click(screen.getByRole('button', { name: 'Export' }))
    let dialog = await screen.findByRole('dialog', { name: 'Export audit entries' })
    expect(dialog).toHaveTextContent(/Without filters it proves nothing is missing\./)
    expect(dialog).toHaveTextContent(/^.*Entries from .+ to .+\./)
    expect(within(dialog).queryByTestId('audit-export-filtered')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await user.type(screen.getByRole('searchbox', { name: 'Search actions' }), 'authz.')
    await vi.waitFor(() => {
      expect(screen.queryByText('identity.user.locked')).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Export' }))
    dialog = await screen.findByRole('dialog', { name: 'Export audit entries' })
    expect(within(dialog).getByTestId('audit-export-filtered')).toHaveTextContent(
      'Filtered: Action starts with “authz.”. Only the matching entries are exported, so the export cannot prove that nothing is missing.',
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
