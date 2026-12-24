import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { PlatformAuditEvent, PlatformAuditPage, PlatformSession } from '@/api/generated/types.gen'
import { API_ORIGIN, platformSessionHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const operator: PlatformSession = {
  state: 'AUTHENTICATED',
  operator: { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' },
}

const at = '2026-12-05T09:00:00Z'
const created: PlatformAuditEvent = {
  seq: 4,
  occurredAt: at,
  actorType: 'PLATFORM_OPERATOR',
  actorId: 'op-1',
  actorName: 'Owner',
  actorEmail: 'owner@memo.example',
  action: 'tenant.created',
  objectType: 'tenant',
  objectId: 't-1',
  objectLabel: 'Rupsha Cooperative',
}
const operatorAdded: PlatformAuditEvent = {
  seq: 3,
  occurredAt: at,
  actorType: 'SYSTEM',
  action: 'platform.operator.created',
  objectType: 'platform.operator',
  objectId: 'op-2',
  objectLabel: 'second@memo.example',
}
const failedSignIn: PlatformAuditEvent = {
  seq: 2,
  occurredAt: at,
  actorType: 'ANONYMOUS',
  action: 'platform.auth.login_failed',
  objectType: 'platform.session',
  objectId: 's-9',
}
const byFormerOperator: PlatformAuditEvent = {
  seq: 1,
  occurredAt: at,
  actorType: 'PLATFORM_OPERATOR',
  actorId: 'op-gone',
  action: 'tenant.suspended',
  objectType: 'tenant',
  objectId: 't-2',
}

const platformCsrf = http.get(`${API_ORIGIN}/api/v1/platform/auth/csrf`, () => {
  document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
  return new HttpResponse(null, { status: 204 })
})

/** The audit's answers, filtered by the action prefix as the server does; each request's query kept in [queries]. */
function auditHandlers(items: PlatformAuditEvent[], queries: URLSearchParams[] = []) {
  server.use(
    platformCsrf,
    platformSessionHandler(operator),
    http.get(`${API_ORIGIN}/api/v1/platform/audit`, ({ request }) => {
      const query = new URL(request.url).searchParams
      queries.push(query)
      const action = query.get('action') ?? ''
      return HttpResponse.json<PlatformAuditPage>({ items: items.filter((e) => e.action.startsWith(action)) })
    }),
  )
  return queries
}

describe('platform audit (redesign E08 T4)', () => {
  it('names who acted and what it concerned, links an organisation, and says the time zone', async () => {
    const queries = auditHandlers([created, operatorAdded, failedSignIn, byFormerOperator])
    const { container } = renderRoute('/platform/audit')

    await screen.findByText('Organisation added', {}, { timeout: 10_000 })
    const table = screen.getByRole('table', { name: 'Platform audit entries, newest first' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Time', 'Who', 'Action', 'Object', 'Details'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Owner')
    expect(rows[0]).toHaveTextContent('Organisation · Rupsha Cooperative')
    expect(within(rows[0]!).getByRole('link', { name: 'Rupsha Cooperative' })).toHaveAttribute(
      'href',
      '/platform/tenants/t-1',
    )
    expect(rows[1]).toHaveTextContent('Operator · second@memo.example')
    expect(within(rows[1]!).getByText('System')).toHaveClass('italic')
    expect(within(rows[2]!).getByText('Not signed in')).toHaveClass('italic')
    expect(rows[2]).toHaveTextContent('Platform session')
    // An action with no words yet is read from its code.
    expect(rows[2]).toHaveTextContent('Platform · Auth · Login failed')
    // An operator no longer on the platform; an organisation without a label is its type, not a link.
    expect(within(rows[3]!).getByText('An operator no longer here')).toHaveClass('italic')
    expect(rows[3]).toHaveTextContent('Organisation suspended')
    expect(within(rows[3]!).queryByRole('link')).not.toBeInTheDocument()
    expect(
      screen.getByText(
        /^Times are in .+\. Organisations also see the actions that concern them, in their own audit\.$/,
      ),
    ).toBeInTheDocument()

    // The last seven days by default.
    const first = queries[0]!
    const days = (Date.parse(first.get('to')!) - Date.parse(first.get('from')!)) / 86_400_000
    expect(Math.round(days)).toBe(8)
    expect(first.has('action')).toBe(false)
    await expectNoA11yViolations(container)
  }, 20_000)

  it('says a period longer than a year under Dates and asks nothing; Clear filters goes back', async () => {
    const user = userEvent.setup()
    const queries = auditHandlers([created])
    renderRoute('/platform/audit')

    await screen.findByText('Organisation added', {}, { timeout: 10_000 })
    const asked = queries.length
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Dates: / }))
    const period = await screen.findByRole('textbox', { name: 'Dates' })
    const before = (period as HTMLInputElement).value
    await user.clear(period)
    await user.type(period, '2024-01-01 – 2026-01-01')
    await user.keyboard('{Enter}')
    expect(await screen.findByText('At most one year at a time.')).toBeInTheDocument()
    expect(period).toHaveAttribute('aria-invalid', 'true')
    expect(queries).toHaveLength(asked)
    expect(screen.getByText('Organisation added')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(screen.queryByText('At most one year at a time.')).not.toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /^Dates: / }))
    expect(await screen.findByRole('textbox', { name: 'Dates' })).toHaveValue(before)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  }, 20_000)

  it('filters by the recorded action, found by its words, and offers Clear filters when nothing matches', async () => {
    const user = userEvent.setup()
    const queries = auditHandlers([created])
    renderRoute('/platform/audit')

    await screen.findByText('Organisation added', {}, { timeout: 10_000 })
    expect(screen.getByRole('search', { name: 'Filter the entries' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Recorded action' }))
    // Only the kinds this record holds.
    expect(await screen.findByRole('radio', { name: 'Operators: everything' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Memos: everything' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Operators: everything' }))
    expect(await screen.findByText('Nothing in this period.')).toBeInTheDocument()
    expect(screen.getByText('Try a longer period, or clear the filters.')).toBeInTheDocument()
    expect(queries.at(-1)?.get('action')).toBe('platform.')
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    await user.click(clear[clear.length - 1]!)
    expect(await screen.findByText('Organisation added')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recorded action' })).toBeInTheDocument()

    // The entry's details, with the codes as recorded (items 20 and 21).
    await user.click(screen.getByRole('button', { name: 'Details' }))
    const panel = await screen.findByRole('dialog', { name: 'Organisation added' })
    expect(within(panel).getByText('tenant.created')).toBeInTheDocument()
    expect(within(panel).getByText('t-1')).toBeInTheDocument()
    await expectNoA11yViolations(panel)
  }, 20_000)

  it('makes the action each card’s title on phones', async () => {
    media.phone = true
    auditHandlers([created])
    const { container } = renderRoute('/platform/audit')
    const title = await screen.findByText('Organisation added', {}, { timeout: 10_000 })
    expect(title.closest('li, [role="listitem"], article')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Rupsha Cooperative' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)
})
