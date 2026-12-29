import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalsDashboard, MyAccess, OrgUnit, TeamPage } from '@/api/generated/types.gen'
import { API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { periodStart } from './scope'

const weeks = Array.from({ length: 12 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 7, 24 + i * 7))
  return { week: day.toISOString().slice(0, 10), created: 5 + (i % 3), completed: 4 + (i % 2) }
})

const mine: ApprovalsDashboard = {
  scope: 'me',
  unit: null,
  from: '2026-08-24',
  to: '2026-11-15',
  pendingByAge: [
    { bucket: '0-2', count: 41 },
    { bucket: '3-5', count: 18 },
    { bucket: '6-10', count: 6 },
    { bucket: '10+', count: 2 },
  ],
  overdue: 7,
  pendingByPerson: [],
  cycleTimes: [
    { type: { id: 't1', name: 'General memo' }, decided: 30, medianDays: 1.4, p90Days: 4 },
    { type: { id: 't2', name: 'Credit proposal' }, decided: 12, medianDays: 3.25, p90Days: 9.5 },
  ],
  throughput: weeks,
}

const credit: ApprovalsDashboard = {
  ...mine,
  scope: 'unit:u1',
  unit: { id: 'u1', name: 'Credit Division' },
  pendingByPerson: [
    { person: { id: 'p2', name: 'Demo Credit Officer' }, pending: 3, overdue: 1 },
    { person: { id: 'p1', name: 'Demo Head of Credit' }, pending: 5, overdue: 0 },
  ],
}

const team: TeamPage = { items: [], nextCursor: null, units: [{ id: 'u1', name: 'Credit Division' }] }

const treasury: OrgUnit = {
  id: 'u5',
  code: 'TRS',
  name: 'Treasury',
  legalEntityId: 'le1',
  validFrom: '2026-01-01',
  version: 0,
}

/** `GET /me/access` with `memo.dashboard.read` for [units] (none: not held). */
const accessWith = (units: string[]) =>
  http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
    HttpResponse.json<MyAccess>({
      permissions: [
        { key: 'directory.read', tenantWide: true, scopeUnitIds: [] },
        ...(units.length > 0 ? [{ key: 'memo.dashboard.read', tenantWide: false, scopeUnitIds: units }] : []),
      ],
      clearance: { rank: 0, name: 'Public' },
    }),
  )

/** `GET /dashboards/approvals`, answering per scope and keeping each request's query. */
function dashboardHandler(byScope: Record<string, ApprovalsDashboard | number>) {
  const queries: URLSearchParams[] = []
  server.use(
    http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, ({ request }) => {
      const query = new URL(request.url).searchParams
      queries.push(query)
      const answer = byScope[query.get('scope') ?? 'me']
      if (answer === undefined || typeof answer === 'number') {
        const status = answer ?? 403
        return HttpResponse.json({ type: 'about:blank', title: 'Forbidden', status }, { status })
      }
      return HttpResponse.json<ApprovalsDashboard>(answer)
    }),
  )
  return queries
}

function figure(name: string) {
  return screen.getByRole('figure', { name })
}

/** The rows of a figure's bars: name and value in words. */
function bars(name: string) {
  return within(figure(name))
    .getAllByRole('listitem')
    .map((li) => li.textContent)
}

function tableOf(name: string) {
  return within(within(figure(name)).getByRole('table', { name }))
    .getAllByRole('row')
    .map((r) => r.textContent)
}

/** What needs attention, line by line. */
function attention() {
  return within(screen.getByRole('region', { name: 'Needs attention' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent)
}

beforeEach(() => {
  server.use(sessionHandler(signedInSession()), accessWith([]))
})

describe('approvals dashboard', () => {
  it('says what needs attention, then answers three questions for Me; Show as tables turns them all', async () => {
    const user = userEvent.setup()
    const queries = dashboardHandler({ me: mine })
    const { container, router } = renderRoute('/dashboards/approvals')

    // The file's first render loads the route tree and Recharts: on a loaded runner that alone can take over 5 s.
    expect(
      await screen.findByText('Showing: Me, 24 Aug 2026 – 15 Nov 2026', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Are approvals moving, and where are they stuck?')).toBeInTheDocument()
    // No unit to show: Me, and the address stays as it was.
    expect(router.state.location.search).toEqual({})
    expect([queries[0]?.get('scope'), queries[0]?.get('from')]).toEqual(['me', periodStart(12)])
    expect(screen.getByRole('button', { name: 'Showing: Me' })).toBeInTheDocument()

    expect(attention()).toEqual([
      '7 memos are overdue. See the overdue memos',
      '2 memos have waited more than 10 working days.',
    ])
    expect(screen.getByRole('link', { name: 'See the overdue memos' })).toHaveAttribute(
      'href',
      '/inbox?tab=tasks&sort=due',
    )

    // Me has no "Who has memos waiting?".
    expect(screen.getAllByRole('figure').map((f) => f.querySelector('h2')?.textContent)).toEqual([
      'How long have they been waiting?',
      'How long do decisions take?',
      'Are we keeping up?',
    ])
    expect(figure('How long have they been waiting?')).toHaveAccessibleDescription(
      'Most for 5 working days or less. 8 for longer.',
    )
    expect(bars('How long have they been waiting?')).toEqual([
      '0–2 days41',
      '3–5 days18',
      '6–10 days6',
      'Over 10 days2',
    ])
    // The slowest type first, in whole days.
    expect(figure('How long do decisions take?')).toHaveAccessibleDescription(
      'Credit proposal takes the longest, usually 3 days.',
    )
    expect(bars('How long do decisions take?')).toEqual([
      'Credit proposal3 days, most within 10',
      'General memo1 day, most within 4',
    ])
    expect(figure('Are we keeping up?')).toHaveAccessibleDescription(
      'Not yet. 72 memos came in and 54 were decided in 12 weeks.',
    )
    expect(bars('Are we keeping up?')).toEqual(['Came in72', 'Decided54'])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Show as tables' }))
    expect(tableOf('How long have they been waiting?')).toEqual([
      'Working daysMemos',
      '0–2 days41',
      '3–5 days18',
      '6–10 days6',
      'Over 10 days2',
    ])
    expect(tableOf('How long do decisions take?')).toEqual([
      'Memo typeDecidedUsuallyMost within (9 in 10)',
      'Credit proposal123 days10 days',
      'General memo301 day4 days',
    ])
    expect(tableOf('Are we keeping up?')).toHaveLength(13)
    const back = screen.getByRole('button', { name: 'Show as charts' })
    expect(back).toHaveFocus()
    await expectNoA11yViolations(container)
    await user.click(back)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('opens a head on their first unit, with Me last; a unit adds who has memos waiting and the team’s overdue list', async () => {
    const user = userEvent.setup()
    server.use(
      accessWith(['u5']),
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(team)),
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([treasury])),
    )
    const queries = dashboardHandler({ me: mine, 'unit:u1': credit })
    const { container, router } = renderRoute('/dashboards/approvals')

    // No scope in the address: the first unit by name, the one Home's Overdue in your team is about, in place of the address.
    await waitFor(
      () => {
        expect(router.state.location.search).toEqual({ scope: 'unit:u1' })
      },
      { timeout: 10_000 },
    )
    expect(await screen.findByText(/^Showing: Credit Division, /)).toBeInTheDocument()
    // Me was never asked for: the page waited for the scopes before its first figures.
    expect(queries.map((q) => q.get('scope'))).toEqual(['unit:u1'])
    expect(router.history.length).toBe(1)

    const who = 'Who has memos waiting?'
    expect(figure(who)).toHaveAccessibleDescription('2 people have 8 between them. Demo Head of Credit has the most.')
    expect(bars(who)).toEqual(['Demo Head of Credit5', 'Demo Credit Officer3, 1 overdue'])
    expect(figure(who).querySelectorAll('[data-overdue]')).toHaveLength(1)
    // One person stands out among the overdue, with the unit's list behind them.
    expect(attention()[0]).toBe('7 memos are overdue. Demo Credit Officer has 1 of them.See the overdue memos')
    expect(screen.getByRole('link', { name: 'See the overdue memos' })).toHaveAttribute(
      'href',
      '/inbox?tab=team&unit=u1&status=overdue',
    )
    await user.click(screen.getByRole('button', { name: 'Show as tables' }))
    expect(tableOf(who)).toEqual(['PersonWaitingOverdue', 'Demo Head of Credit50', 'Demo Credit Officer31'])
    await expectNoA11yViolations(container)

    // A filter button (owner feedback 2026-12-19): its choices in the popover, the units by name and then Me.
    await user.click(screen.getByRole('button', { name: 'Showing: Credit Division' }))
    const choices = await screen.findByRole('radiogroup', { name: 'Showing' })
    expect(
      within(choices)
        .getAllByRole('radio')
        .map((o) => o.closest('label')?.textContent),
    ).toEqual(['Credit Division', 'Treasury', 'Me'])
    await user.click(within(choices).getByRole('radio', { name: 'Me' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ scope: 'me' })
    })
    expect(await screen.findByText(/^Showing: Me, /)).toBeInTheDocument()
    expect(screen.queryByRole('figure', { name: 'Who has memos waiting?' })).not.toBeInTheDocument()
  })

  it('names a grant’s unit without the team view, and says its overdue memos without a list', async () => {
    server.use(
      accessWith(['u5']),
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([treasury])),
    )
    dashboardHandler({ me: mine, 'unit:u5': { ...credit, scope: 'unit:u5', unit: { id: 'u5', name: 'Treasury' } } })
    const { router } = renderRoute('/dashboards/approvals')

    expect(await screen.findByText(/^Showing: Treasury, /, {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(router.state.location.search).toEqual({ scope: 'unit:u5' })
    // Not a unit the viewer heads: no team view to link to.
    expect(screen.queryByRole('link', { name: 'See the overdue memos' })).not.toBeInTheDocument()
    expect(attention()[0]).toBe('7 memos are overdue. Demo Credit Officer has 1 of them.')
  })

  it('says clearly when a unit is outside the viewer’s scope, and goes back to their own figures', async () => {
    const user = userEvent.setup()
    dashboardHandler({ me: mine, 'unit:u9': 403 })
    const { router } = renderRoute('/dashboards/approvals?scope=unit:u9')

    expect(
      await screen.findByText('You may not see the figures of this unit. Choose Me or a unit you oversee.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show my figures' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ scope: 'me' })
    })
    expect(await screen.findByText(/^Showing: Me, /)).toBeInTheDocument()
  })

  it('says nothing needs attention, that nothing waits, and that decisions keep up', async () => {
    dashboardHandler({
      me: {
        ...mine,
        overdue: 0,
        pendingByAge: mine.pendingByAge.map((b) => ({ ...b, count: 0 })),
        cycleTimes: [],
        throughput: mine.throughput.map((w) => ({ ...w, created: w.completed - 1 })),
      },
    })
    renderRoute('/dashboards/approvals?weeks=4')
    await screen.findByText(/^Showing: Me, /)
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument()
    expect(figure('How long have they been waiting?')).toHaveAccessibleDescription('No memo is waiting.')
    expect(figure('How long do decisions take?')).toHaveAccessibleDescription('No memo was decided in this period.')
    expect(figure('Are we keeping up?')).toHaveAccessibleDescription(
      'Yes. 42 memos came in and 54 were decided in 4 weeks.',
    )
  })

  it.each([
    [60, 54, 'Nearly.'],
    [61, 54, 'Not yet.'],
    [54, 54, 'Yes.'],
  ])('%i came in and %i were decided: %s', async (created, completed, answer) => {
    dashboardHandler({ me: { ...mine, throughput: [{ week: '2026-11-09', created, completed }] } })
    renderRoute('/dashboards/approvals')
    await screen.findByText(/^Showing: Me, /)
    expect(figure('Are we keeping up?').textContent).toContain(answer)
  })

  describe('charts', () => {
    // jsdom has no layout: give the chart boxes a width, as a browser would.
    beforeEach(() => {
      globalThis.ResizeObserver = class {
        constructor(private readonly callback: () => void) {}
        observe() {
          this.callback()
        }
        unobserve() {
          // nothing to stop
        }
        disconnect() {
          // nothing to stop
        }
      } as unknown as typeof ResizeObserver
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640)
    })
    afterEach(() => {
      Reflect.deleteProperty(globalThis, 'ResizeObserver')
    })

    it('shows the weeks on request: two lines, reachable by keyboard and named by the answer', async () => {
      const user = userEvent.setup()
      dashboardHandler({ me: mine })
      renderRoute('/dashboards/approvals')
      await screen.findByText(/^Showing: Me, /)
      const flow = figure('Are we keeping up?')
      expect(flow.querySelector('svg.recharts-surface')).toBeNull()
      await user.click(within(flow).getByRole('button', { name: 'See it week by week' }))
      const surface = await waitFor(() => {
        const svg = flow.querySelector('svg.recharts-surface')
        expect(svg).not.toBeNull()
        return svg as SVGElement
      })
      expect(surface).toHaveAttribute('tabindex', '0')
      expect(surface.querySelector('title')?.textContent).toBe(
        'Not yet. 72 memos came in and 54 were decided in 12 weeks.',
      )
      // Two lines, labelled at their ends only.
      expect(flow.querySelectorAll('.recharts-line')).toHaveLength(2)
      await waitFor(() => {
        expect([...flow.querySelectorAll('text.fill-foreground')].map((t) => t.textContent).sort()).toEqual([
          'Came in 7',
          'Decided 5',
        ])
      })
      // No inline style attribute or <style> element is written by the chart (the CSP forbids both; e2e checks it too).
      expect(document.querySelectorAll('style')).toHaveLength(0)
      await user.click(within(flow).getByRole('button', { name: 'Hide the weeks' }))
      expect(flow.querySelector('svg.recharts-surface')).toBeNull()
    })
  })

  it('changes the period with its button, keeping it in the address', async () => {
    const user = userEvent.setup()
    const queries = dashboardHandler({ me: mine })
    const { router } = renderRoute('/dashboards/approvals')
    await user.click(await screen.findByRole('button', { name: 'Period: Last 12 weeks' }))
    const choices = await screen.findByRole('radiogroup', { name: 'Period' })
    expect(
      within(choices)
        .getAllByRole('radio')
        .map((o) => o.closest('label')?.textContent),
    ).toEqual(['Last 4 weeks', 'Last 12 weeks', 'Last 26 weeks'])
    await user.click(within(choices).getByRole('radio', { name: 'Last 4 weeks' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ weeks: 4 })
    })
    await waitFor(() => {
      expect(queries.at(-1)?.get('from')).toBe(periodStart(4))
    })
  })

  it('on a phone, keeps the list behind the overdue memos and has no accessibility problem', async () => {
    media.phone = true
    dashboardHandler({ me: mine })
    const { container } = renderRoute('/dashboards/approvals')
    expect(await screen.findByText(/^Showing: Me, /)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the overdue memos' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})
