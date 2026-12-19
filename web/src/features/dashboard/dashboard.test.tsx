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

/** The tiles as [term, value, line under it]. */
function tiles() {
  return within(screen.getByText('Pending now').closest('dl') as HTMLElement)
    .getAllByRole('term')
    .map((term) => {
      const values = [...(term.parentElement?.querySelectorAll('dd') ?? [])].map((d) => d.textContent)
      return [term.textContent, ...values]
    })
}

/** The value labels Recharts wrote on a figure's marks. */
function labels(figure: HTMLElement) {
  return [...figure.querySelectorAll('.recharts-label-list text')].map((t) => t.textContent)
}

beforeEach(() => {
  server.use(sessionHandler(signedInSession()), accessWith([]))
})

describe('approvals dashboard', () => {
  it('shows the tiles and each figure with its summary; Show as table puts the table in the chart’s place', async () => {
    const user = userEvent.setup()
    const queries = dashboardHandler({ me: mine })
    const { container, router } = renderRoute('/dashboards/approvals')

    // The file's first render loads the route tree and Recharts: on a loaded runner that alone can take over 5 s.
    expect(
      await screen.findByText('Showing: Me, Aug 24, 2026 – Nov 15, 2026', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    // No unit to show: Me, and the address stays as it was.
    expect(router.state.location.search).toEqual({})
    expect([queries[0]?.get('scope'), queries[0]?.get('from')]).toEqual(['me', periodStart(12)])
    expect(screen.getByRole('button', { name: 'Scope: Me' })).toBeInTheDocument()
    const period = screen.getByRole('tablist', { name: 'Period' })
    expect(
      within(period)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Last 4 weeks', 'Last 12 weeks', 'Last 26 weeks'])
    expect(within(period).getByRole('tab', { selected: true })).toHaveTextContent('Last 12 weeks')

    // The tiles: pending now, overdue with the list behind it, decided and created in the period.
    expect(tiles()).toEqual([
      ['Pending now', '67', 'tasks waiting for a decision'],
      ['Overdue', '7', 'View list'],
      ['Decided', '54', 'in the last 12 weeks'],
      ['Created', '72', 'in the last 12 weeks · 18 more than decided'],
    ])
    expect(screen.getByRole('link', { name: 'View list' })).toHaveAttribute('href', '/inbox?tab=tasks&sort=due')

    // Me has no Pending by person.
    expect(screen.getAllByRole('figure').map((f) => f.querySelector('h2')?.textContent)).toEqual([
      'Pending by age',
      'Cycle time by memo type',
      'Throughput per week',
    ])

    const age = figure('Pending by age')
    expect(age).toHaveAccessibleDescription('67 tasks are pending; 8 have waited more than 5 working days.')
    expect(within(age).getByText('Working days waiting · 67 tasks')).toBeInTheDocument()
    expect(within(age).queryByRole('table')).not.toBeInTheDocument()
    await user.click(within(age).getByRole('button', { name: 'Show as table' }))
    const ageTable = within(age).getByRole('table', { name: 'Pending by age' })
    expect(
      within(ageTable)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['Waiting (working days)Tasks', '0–2 days41', '3–5 days18', '6–10 days6', 'Over 10 days2'])
    const back = within(age).getByRole('button', { name: 'Show as chart' })
    expect(back).toHaveFocus()
    await user.click(back)
    expect(within(age).queryByRole('table')).not.toBeInTheDocument()
    expect(within(age).getByRole('button', { name: 'Show as table' })).toBeInTheDocument()

    const cycle = figure('Cycle time by memo type')
    expect(cycle).toHaveAccessibleDescription(
      'Memos of 2 types were decided; the longest median is Credit proposal, at 3.3 days.',
    )
    expect(within(cycle).getByText('Days from submission to decision')).toBeInTheDocument()
    // Series are told apart by more than colour: the legend names them with their markers.
    expect(
      within(cycle)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Median', 'P90 (9 in 10 within)'])
    await user.click(within(cycle).getByRole('button', { name: 'Show as table' }))
    expect(
      within(within(cycle).getByRole('table', { name: 'Cycle time by memo type' }))
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['Memo typeDecidedMedian (days)P90 (days)', 'General memo301.44', 'Credit proposal123.39.5'])

    const throughput = figure('Throughput per week')
    expect(throughput).toHaveAccessibleDescription('72 memos created and 54 completed in 12 weeks.')
    expect(
      within(throughput)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Created', 'Completed'])
    await user.click(within(throughput).getByRole('button', { name: 'Show as table' }))
    expect(within(throughput).getAllByRole('row')).toHaveLength(13)
    await expectNoA11yViolations(container)
  })

  it('opens a head on their first unit, with Me last; a unit adds pending by person and the team’s overdue list', async () => {
    const user = userEvent.setup()
    server.use(
      accessWith(['u5']),
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(team)),
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([treasury])),
    )
    const queries = dashboardHandler({ me: mine, 'unit:u1': credit })
    const { container, router } = renderRoute('/dashboards/approvals')

    // No scope in the address: the first unit by name, the one Home's Your unit shows, in place of the address.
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

    const people = figure('Pending by person')
    expect(people).toHaveAccessibleDescription('2 people have pending tasks; the most has Demo Head of Credit, with 5.')
    expect(
      within(people)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['On time', 'Overdue'])
    await user.click(within(people).getByRole('button', { name: 'Show as table' }))
    expect(
      within(within(people).getByRole('table', { name: 'Pending by person' }))
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['PersonPendingOverdue', 'Demo Head of Credit50', 'Demo Credit Officer31'])
    expect(screen.getByRole('link', { name: 'View list' })).toHaveAttribute(
      'href',
      '/inbox?tab=team&unit=u1&status=overdue',
    )
    await expectNoA11yViolations(container)

    // A filter button (owner feedback 2026-12-19): its choices in the popover, the units by name and then Me.
    await user.click(screen.getByRole('button', { name: 'Scope: Credit Division' }))
    const choices = await screen.findByRole('radiogroup', { name: 'Scope' })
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
    expect(screen.queryByRole('figure', { name: 'Pending by person' })).not.toBeInTheDocument()
  })

  it('names a grant’s unit without the team view, and its overdue tile says so in words', async () => {
    server.use(
      accessWith(['u5']),
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([treasury])),
    )
    dashboardHandler({ me: mine, 'unit:u5': { ...credit, scope: 'unit:u5', unit: { id: 'u5', name: 'Treasury' } } })
    const { router } = renderRoute('/dashboards/approvals')

    expect(await screen.findByText(/^Showing: Treasury, /, {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(router.state.location.search).toEqual({ scope: 'unit:u5' })
    // Not a unit the viewer heads: no team view to link to.
    expect(screen.queryByRole('link', { name: 'View list' })).not.toBeInTheDocument()
    expect(tiles()[1]).toEqual(['Overdue', '7', 'past their due time'])
  })

  it('says clearly when a unit is outside the viewer’s scope, and goes back to their own figures', async () => {
    const user = userEvent.setup()
    dashboardHandler({ me: mine, 'unit:u9': 403 })
    const { router } = renderRoute('/dashboards/approvals?scope=unit:u9')

    expect(
      await screen.findByText(
        'You may not see the figures of this unit. Choose Me or a unit you oversee.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show my figures' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ scope: 'me' })
    })
    expect(await screen.findByText(/^Showing: Me, /)).toBeInTheDocument()
  })

  it('says when fewer memos were created than decided', async () => {
    dashboardHandler({
      me: { ...mine, throughput: mine.throughput.map((w) => ({ ...w, created: w.completed - 1 })) },
    })
    renderRoute('/dashboards/approvals?weeks=4')
    await screen.findByText(/^Showing: Me, /, {}, { timeout: 5000 })
    expect(tiles()[2]).toEqual(['Decided', '54', 'in the last 4 weeks'])
    expect(tiles()[3]).toEqual(['Created', '42', 'in the last 4 weeks · 12 fewer than decided'])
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

    it('draws each chart as keyboard-reachable SVG named by its summary, labelled at bar tips and line ends', async () => {
      server.use(http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(team)))
      dashboardHandler({ me: mine, 'unit:u1': credit })
      renderRoute('/dashboards/approvals?scope=unit:u1')
      await screen.findByText(/^Showing: Credit Division, /, {}, { timeout: 5000 })

      const age = figure('Pending by age')
      const surface = await waitFor(() => {
        const svg = age.querySelector('svg.recharts-surface')
        expect(svg).not.toBeNull()
        return svg as SVGElement
      })
      expect(surface).toHaveAttribute('tabindex', '0')
      expect(surface.querySelector('title')?.textContent).toBe(
        '67 tasks are pending; 8 have waited more than 5 working days.',
      )
      expect(labels(age)).toEqual(['41', '18', '6', '2'])

      // On time and overdue stacked, each bar labelled at its end; overdue in the status colour.
      const people = figure('Pending by person')
      await waitFor(() => {
        expect(labels(people)).toEqual(['5', '3 (1 overdue)'])
      })
      expect(people.querySelector('.text-critical')).not.toBeNull()

      // A dot for the median and one for P90 per memo type, the P90 written past it.
      const cycle = figure('Cycle time by memo type')
      await waitFor(() => {
        expect(cycle.querySelectorAll('circle.series-1')).toHaveLength(2)
      })
      expect(cycle.querySelectorAll('circle.series-2')).toHaveLength(2)
      expect([...cycle.querySelectorAll('text.fill-muted-foreground')].map((t) => t.textContent)).toEqual(['4', '9.5'])

      // Two lines, labelled at their ends only.
      const throughput = figure('Throughput per week')
      expect(throughput.querySelectorAll('.recharts-line')).toHaveLength(2)
      await waitFor(() => {
        expect([...throughput.querySelectorAll('text.fill-foreground')].map((t) => t.textContent).sort()).toEqual([
          'Completed 5',
          'Created 7',
        ])
      })
      // No inline style attribute or <style> element is written by the charts (the CSP forbids both; e2e checks it too).
      expect(document.querySelectorAll('style')).toHaveLength(0)
    })

    it('on a phone, writes each person’s name and figure over their bar', async () => {
      media.phone = true
      server.use(http.get(`${API_ORIGIN}/api/v1/inbox/team`, () => HttpResponse.json<TeamPage>(team)))
      dashboardHandler({ me: mine, 'unit:u1': credit })
      renderRoute('/dashboards/approvals?scope=unit:u1')
      await screen.findByText(/^Showing: Credit Division, /, {}, { timeout: 5000 })

      const people = figure('Pending by person')
      await waitFor(() => {
        expect([...people.querySelectorAll('text.fill-foreground')].map((t) => t.textContent)).toEqual([
          'Demo Head of Credit',
          'Demo Credit Officer',
        ])
      })
      expect([...people.querySelectorAll('text.fill-muted-foreground')].map((t) => t.textContent)).toEqual([
        '5',
        '3 (1 overdue)',
      ])
    })
  })

  it('changes the period with the segmented tabs, keeping it in the address', async () => {
    const user = userEvent.setup()
    const queries = dashboardHandler({ me: mine })
    const { router } = renderRoute('/dashboards/approvals')
    const period = await screen.findByRole('tablist', { name: 'Period' }, { timeout: 5000 })
    await user.click(within(period).getByRole('tab', { name: 'Last 4 weeks' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ weeks: 4 })
    })
    await waitFor(() => {
      expect(queries.at(-1)?.get('from')).toBe(periodStart(4))
    })
  })

  it('on a phone, puts the period in a Select, the tiles two by two, and keeps the overdue list', async () => {
    media.phone = true
    const user = userEvent.setup()
    const queries = dashboardHandler({ me: mine })
    const { container, router } = renderRoute('/dashboards/approvals')
    expect(await screen.findByText(/^Showing: Me, /, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View list' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Show as table' })).toHaveLength(3)
    await expectNoA11yViolations(container)

    const period = screen.getByRole('combobox', { name: 'Period' })
    await user.click(period)
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      'Last 4 weeks',
      'Last 12 weeks',
      'Last 26 weeks',
    ])
    await user.click(screen.getByRole('option', { name: 'Last 26 weeks' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ weeks: 26 })
    })
    await waitFor(() => {
      expect(queries.at(-1)?.get('from')).toBe(periodStart(26))
    })
  })
})
