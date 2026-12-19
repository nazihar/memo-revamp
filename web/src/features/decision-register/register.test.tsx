import { screen, waitFor, within } from '@testing-library/react'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DecisionRowView,
  DecisionSearchRequest,
  DecisionSearchView,
  MyForumResponse,
  RegisterScopeView,
  ResolutionResponse,
  ResolutionCheckResponse,
} from '@/api/generated/types.gen'
import { navigationGroups } from '@/app/navigation'
import { viewerOf } from '@/features/auth/session'
import { partsForPath } from '@/i18n/catalogue-parts'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  myForumsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { OpenInRegisterButton } from './links'
import { parseRegisterSearch, searchBody } from './register-params'

const API = `${API_ORIGIN}/api/v1`
const BRC = '01900000-0000-7000-8000-00000000b0c1'
const MCC = '01900000-0000-7000-8000-00000000b0c2'

/** Opens the filter button [name] and picks [option] (one choice: the popover closes). */
async function choose(user: UserEvent, name: string, option: string) {
  await user.click(toolbar().getByRole('button', { name }))
  await user.click(await screen.findByRole('radio', { name: option }))
}

const scope: RegisterScopeView = {
  committees: [
    {
      id: BRC,
      name: 'Board Risk Committee',
      shortName: 'BRC',
      typeId: 't1',
      officer: true,
      member: false,
      dissolved: false,
    },
    {
      id: MCC,
      name: 'Management Credit Committee',
      shortName: 'MCC',
      typeId: 't2',
      officer: false,
      member: true,
      dissolved: false,
    },
  ],
  committeeTypes: [
    { id: 't1', name: 'Board committee' },
    { id: 't2', name: 'Management committee' },
  ],
  outcomes: [
    'APPROVED',
    'APPROVED_WITH_CONDITIONS',
    'REJECTED',
    'DEFERRED',
    'REFERRED',
    'RETURNED',
    'WITHDRAWN',
    'NOTED',
  ],
  states: ['RECORDED', 'NUMBERED', 'RELEASED', 'FINAL', 'VOID'],
  flags: ['WITH_CONDITIONS', 'WITH_DISSENT', 'TO_BE_RATIFIED', 'CORRECTED', 'VALIDITY_PASSED'],
  memoTypes: [{ id: 'mt1', name: 'Credit proposal' }],
  canExport: true,
  canCheckNumbers: true,
}

const full: DecisionRowView = {
  level: 'FULL',
  decisionId: 'd13',
  forumId: BRC,
  forumName: 'Board Risk Committee',
  meetingId: 'm3',
  meetingLabel: 'BRC 3/2026',
  meetingDate: '2026-12-12',
  itemId: 'i4',
  itemNumber: '4',
  state: 'FINAL',
  finalAt: '2027-01-09T10:00:00Z',
  resolutionId: 'r13',
  resolutionNumber: 'BRC/2026/013',
  resolutionState: 'IN_FORCE',
  title: 'Liquidity contingency plan, annual review',
  outcomeKind: 'APPROVED_WITH_CONDITIONS',
  outcomeLabel: 'Approved with conditions',
  resolution: true,
  text: 'It was RESOLVED that the plan be approved.',
  conditions: ['Board sign-off by March.', 'Quarterly test.'],
  hasDissent: true,
  corrected: false,
  ratificationRequired: false,
  validUntil: '2027-03-10',
  decidedAt: '2026-12-12T11:00:00Z',
  memoId: 'memo31',
  memoNumber: 'POL-2026-00031',
  memoTypeId: 'mt1',
  memoTypeName: 'Policy approval',
}

const line: DecisionRowView = {
  level: 'LINE',
  reason: 'RECUSED',
  decisionId: 'd14',
  forumId: BRC,
  forumName: 'Board Risk Committee',
  meetingId: 'm3',
  meetingLabel: 'BRC 3/2026',
  meetingDate: '2026-12-12',
  itemId: 'i5',
  itemNumber: '5',
  state: 'NUMBERED',
  resolutionId: 'r14',
  resolutionNumber: 'BRC/2026/014',
  resolutionState: 'IN_FORCE',
}

const noted: DecisionRowView = {
  level: 'FULL',
  decisionId: 'd20',
  forumId: MCC,
  forumName: 'Management Credit Committee',
  meetingId: 'm7',
  meetingLabel: 'MCC 7/2026',
  meetingDate: '2026-11-02',
  itemId: 'i9',
  itemNumber: '2',
  state: 'RECORDED',
  title: 'Quarterly credit portfolio report',
  outcomeKind: 'NOTED',
  outcomeLabel: 'Noted',
  resolution: false,
}

const restrictedOther: DecisionRowView = {
  ...line,
  decisionId: 'd15',
  reason: 'RESTRICTED',
  itemNumber: '6',
  resolutionNumber: null,
}

const page = (rows: DecisionRowView[], over: Partial<DecisionSearchView> = {}): DecisionSearchView => ({
  rows,
  total: rows.length,
  capped: false,
  facets: {
    forums: [
      { forumId: BRC, name: 'Board Risk Committee', count: 2 },
      { forumId: MCC, name: 'Management Credit Committee', count: 1 },
    ],
    outcomes: [
      { outcome: 'APPROVED_WITH_CONDITIONS', count: 1 },
      { outcome: 'NOTED', count: 1 },
    ],
    years: [
      { year: 2026, count: 3 },
      { year: 2025, count: 0 },
    ],
  },
  nextCursor: null,
  ...over,
})

type Answer = DecisionSearchView | { status: number; body: unknown }

/** `POST /decision-register/search`, keeping each body; [answer] decides per body (the first page by default). */
function searchHandler(answer: (body: DecisionSearchRequest) => Answer = () => page([full, line, noted])) {
  const bodies: DecisionSearchRequest[] = []
  server.use(
    http.post(`${API}/decision-register/search`, async ({ request }) => {
      const body = (await request.json()) as DecisionSearchRequest
      bodies.push(body)
      const a = answer(body)
      if ('status' in a) return HttpResponse.json(a.body as object, { status: a.status })
      return HttpResponse.json<DecisionSearchView>(a)
    }),
  )
  return bodies
}

function scopeHandler(answer: RegisterScopeView | number = scope) {
  server.use(
    http.get(`${API}/decision-register/scope`, () =>
      typeof answer === 'number'
        ? HttpResponse.json({ title: 'Forbidden', status: answer }, { status: answer })
        : HttpResponse.json<RegisterScopeView>(answer),
    ),
  )
}

const problem = (status: number, errors: { field: string; code: string }[] = []) => ({
  status,
  body: {
    type: status === 429 ? 'urn:memo:problem:rate-limited' : 'urn:memo:problem:validation',
    title: 'Refused',
    status,
    errors: errors.map((e) => ({ ...e, message: 'refused' })),
  },
})

const seat: MyForumResponse = {
  forumId: BRC,
  code: 'BRC',
  name: 'Board Risk Committee',
  role: 'SECRETARY',
  state: 'IN_OFFICE',
  status: 'ACTIVE',
  startsOn: '2025-01-01',
  termNumber: 1,
  voting: true,
  canOpen: true,
  attributes: [],
}

/** The decisions' table (its caption) and its rows, without the header row. */
const results = () => screen.findByRole('table', { name: 'Decisions' }, { timeout: 5000 })
const rowsOf = async () =>
  within(await results())
    .getAllByRole('row')
    .slice(1)
/** The line over the table that says how many were found, in which order (announced as it changes). */
const summary = (text: string | RegExp) => screen.findByText(text, {}, { timeout: 5000 })
const toolbar = () => within(screen.getByRole('search', { name: 'Search and filter decisions' }))
const words = () => screen.getByRole('searchbox', { name: 'Search decisions' })

const created = vi.fn(() => 'blob:register')

beforeEach(() => {
  server.use(sessionHandler(signedInSession()), csrfHandler())
  Object.defineProperty(URL, 'createObjectURL', { value: created, configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  created.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the decision register (Phase 4 E08 T6, flow AS)', () => {
  it('lists decisions newest first as a table, in full or as restricted lines that say why', async () => {
    scopeHandler()
    server.use(myForumsHandler([seat]))
    const bodies = searchHandler()
    const { container } = renderRoute('/decisions')

    expect(partsForPath('/decisions')).toEqual(['listKit', 'decisionRegister'])
    expect(await screen.findByRole('heading', { level: 1, name: 'Decisions' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Search decisions and resolutions of the committees you can see.')).toBeInTheDocument()
    // In the menu for a seat in office.
    expect(
      (await screen.findAllByRole('link', { name: 'Decisions' })).some((l) => l.getAttribute('href') === '/decisions'),
    ).toBe(true)
    const said = await summary('3 decisions · newest first')
    expect(said).toHaveAttribute('aria-live', 'polite')
    // No words: newest first, every committee, page of 50.
    expect(bodies[0]).toEqual({ limit: 50 })

    const table = await results()
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Decision', 'Outcome', 'Resolution', 'Meeting'])
    const [first, second, third] = await rowsOf()
    // In full: the title opens the resolution; the memo, the committee, the outcome and its exceptions, the number and
    // where it stands, the meeting and its date.
    expect(within(first!).getByRole('link', { name: 'Liquidity contingency plan, annual review' })).toHaveAttribute(
      'href',
      '/resolutions/r13',
    )
    expect(within(first!).getByRole('link', { name: 'POL-2026-00031' })).toHaveAttribute('href', '/memos/memo31')
    expect(first).toHaveTextContent('POL-2026-00031Board Risk Committee')
    expect(within(first!).getByText('Approved with conditions')).toHaveAttribute('data-tone', 'ok')
    expect(first).toHaveTextContent('2 conditions · with dissent · valid until Mar 10, 2027')
    expect(first).toHaveTextContent('BRC/2026/013In force · Minutes approved Jan 9, 2027')
    expect(within(first!).getByRole('link', { name: 'BRC 3/2026, item 4' })).toHaveAttribute('href', '/meetings/m3')
    expect(first).toHaveTextContent('Dec 12, 2026')

    // A restricted line: the number, the meeting and why, in words; never a title, an outcome or a memo.
    expect(second).toHaveTextContent('Restricted item')
    expect(second).toHaveTextContent('You declared an interestBoard Risk Committee')
    expect(second).toHaveTextContent('Not shown')
    expect(second).toHaveTextContent('BRC/2026/014In force · Numbered')
    expect(
      within(second!)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['BRC 3/2026, item 5'])

    // A decision without a number says so, and opens the meeting where it was taken.
    expect(third).toHaveTextContent('No number')
    expect(third).toHaveTextContent('Recorded at the meeting')
    expect(within(third!).getByText('Noted')).toHaveAttribute('data-tone', 'neutral')
    expect(within(third!).getByRole('link', { name: 'Quarterly credit portfolio report' })).toHaveAttribute(
      'href',
      '/meetings/m7',
    )
    // Under the table: how many are shown of how many; one page, so no Show more.
    expect(screen.getByText('3 of 3 shown')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('applies each filter at once, with the counts in the Committee and Outcome menus, and clears them all', async () => {
    const user = userEvent.setup()
    scopeHandler()
    const bodies = searchHandler((body) => (body.outcomes ? page([full]) : page([full, line, noted])))
    const { router } = renderRoute('/decisions')
    await summary('3 decisions · newest first')

    // Committee: each with how many decisions it has.
    await user.click(toolbar().getByRole('button', { name: 'Committee' }))
    expect(await screen.findByRole('radio', { name: 'Management Credit Committee (1)' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Board Risk Committee (2)' }))
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ forumIds: [BRC], limit: 50 })
    })
    expect(toolbar().getByRole('button', { name: 'Committee: Board Risk Committee' })).toBeInTheDocument()

    // Outcome: the counts are of decisions seen in full, and the menu says so.
    await user.click(toolbar().getByRole('button', { name: 'Outcome' }))
    expect(await screen.findByText('Counts include only decisions you can see in full.')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Approved with conditions (1)' }))
    await summary('1 decision · newest first')

    await user.click(toolbar().getByRole('button', { name: 'Date' }))
    await user.type(await screen.findByRole('textbox', { name: 'Date' }), '2026-01-01 – 2026-12-31{Enter}')
    await waitFor(() => {
      expect([bodies.at(-1)?.from, bodies.at(-1)?.to]).toEqual(['2026-01-01', '2026-12-31'])
    })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(toolbar().getByRole('button', { name: 'Date: Jan 1, 2026 – Dec 31, 2026' })).toBeInTheDocument()
    })

    const resolutions = toolbar().getByRole('button', { name: 'Resolutions only' })
    expect(resolutions).toHaveAttribute('aria-pressed', 'false')
    await user.click(resolutions)
    await waitFor(() => {
      expect(toolbar().getByRole('button', { name: 'Resolutions only' })).toHaveAttribute('aria-pressed', 'true')
    })

    // The other filters are filter buttons of their own (owner feedback 2026-12-19: no More filters popover).
    await user.click(toolbar().getByRole('button', { name: 'Only those' }))
    await user.click(await screen.findByRole('checkbox', { name: 'With dissent' }))
    await user.keyboard('{Escape}')
    await choose(user, 'Memo type', 'Credit proposal')
    await choose(user, 'State', 'Minutes approved')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({
        forumIds: [BRC],
        from: '2026-01-01',
        to: '2026-12-31',
        outcomes: ['APPROVED_WITH_CONDITIONS'],
        resolutionsOnly: true,
        states: ['FINAL'],
        memoTypeIds: ['mt1'],
        flags: ['WITH_DISSENT'],
        limit: 50,
      })
    })
    expect(toolbar().getByRole('button', { name: 'Only those: With dissent' })).toBeInTheDocument()
    expect(toolbar().getByRole('button', { name: 'Memo type: Credit proposal' })).toBeInTheDocument()
    expect(toolbar().getByRole('button', { name: 'State: Minutes approved' })).toBeInTheDocument()
    expect(router.state.location.search).toMatchObject({ committee: BRC, outcome: 'APPROVED_WITH_CONDITIONS' })
    expect(
      screen.getByText(
        'Restricted items are not matched by words, an outcome, a memo type or an exception. A resolution number still finds them.',
      ),
    ).toBeInTheDocument()

    // Number order is offered once one committee is chosen.
    await user.click(toolbar().getByRole('button', { name: 'Sort: Newest first' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Number order' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Clear filters goes back to the whole register (the first search, still in the cache).
    await user.click(toolbar().getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    await summary('3 decisions · newest first')
    expect(toolbar().getByRole('button', { name: 'Committee' })).toBeInTheDocument()
  })

  it('takes a period typed last day first as the same period', async () => {
    const user = userEvent.setup()
    scopeHandler()
    const bodies = searchHandler()
    renderRoute('/decisions')
    await summary('3 decisions · newest first')
    await user.click(toolbar().getByRole('button', { name: 'Date' }))
    await user.type(await screen.findByRole('textbox', { name: 'Date' }), '2026-06-01 – 2026-01-01{Enter}')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual({ from: '2026-01-01', to: '2026-06-01', limit: 50 })
    })
    expect(screen.getByRole('textbox', { name: 'Date' })).not.toHaveAttribute('aria-invalid')
  })

  it('finds a resolution by its number, keeping the words in the address fragment only, and checks the numbers', async () => {
    const user = userEvent.setup()
    scopeHandler()
    const bodies = searchHandler((body) => (body.text ? page([line]) : page([full, line, noted])))
    const checks: string[] = []
    server.use(
      http.get(`${API}/forums/:forumId/resolutions/check`, ({ params }) => {
        checks.push(String(params.forumId))
        return HttpResponse.json<ResolutionCheckResponse>({
          forumId: BRC,
          period: '2026',
          firstNumber: 1,
          lastNumber: 16,
          inForce: 15,
          void: 1,
          missing: [],
          missingCount: 0,
          duplicates: [],
          outOfRange: [],
          complete: true,
        })
      }),
    )
    const { router } = renderRoute(`/decisions?committee=${BRC}`)
    await summary('3 decisions · newest first')

    // The words search once they rest.
    await user.type(words(), 'BRC/2026/014')
    await summary('1 decision · best match first')
    expect(bodies.at(-1)).toEqual({ text: 'BRC/2026/014', forumIds: [BRC], limit: 50 })
    // The words are in the fragment, never in the query string.
    expect(router.state.location.hash).toBe('q=BRC%2F2026%2F014')
    expect(router.state.location.search).toEqual({ committee: BRC })
    // The restricted line is found by its number.
    const [found] = await rowsOf()
    expect(found).toHaveTextContent('BRC/2026/014')
    // With words, the order may be the best match.
    expect(toolbar().getByRole('button', { name: 'Sort: Best match' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Check the numbers' }))
    expect(
      await screen.findByText('2026: resolutions 1 to 16 are all accounted for (15 in force, 1 void).'),
    ).toBeInTheDocument()
    expect(checks).toEqual([BRC])
  })

  it('pages by cursor and moves focus to the first new decision', async () => {
    const user = userEvent.setup()
    scopeHandler()
    const bodies = searchHandler((body) =>
      body.cursor === 'c1'
        ? page([restrictedOther], { total: 4 })
        : page([full, line, noted], { total: 4, nextCursor: 'c1' }),
    )
    renderRoute('/decisions')
    await summary('4 decisions · newest first')
    expect(screen.getByText('3 of 4 shown')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(async () => {
      expect(await rowsOf()).toHaveLength(4)
    })
    expect(bodies.at(-1)).toEqual({ limit: 50, cursor: 'c1' })
    const added = (await rowsOf())[3]!
    expect(added).toHaveTextContent('Restricted to named members')
    expect(added).toHaveTextContent('No number')
    await waitFor(() => {
      expect(added).toHaveFocus()
    })
    expect(screen.getByText('4 of 4 shown')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('says when nothing matches, and when nothing has been recorded yet', async () => {
    const user = userEvent.setup()
    scopeHandler()
    searchHandler((body) =>
      body.outcomes ? page([], { facets: { forums: [], outcomes: [], years: [] } }) : page([full, line, noted]),
    )
    const filtered = renderRoute('/decisions?outcome=DEFERRED')
    expect(await screen.findByText('No decisions match.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Try a wider date range or fewer filters.')).toBeInTheDocument()
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    // The toolbar's and the empty state's.
    expect(clear).toHaveLength(2)
    await user.click(clear[1]!)
    await waitFor(() => {
      expect(filtered.router.state.location.search).toEqual({})
    })
    await summary('3 decisions · newest first')
    filtered.unmount()

    searchHandler(() => page([], { facets: { forums: [], outcomes: [], years: [] } }))
    renderRoute('/decisions')
    expect(
      await screen.findByText('No decision has been recorded in your committees yet.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('explains the register to someone without a scope', async () => {
    scopeHandler(403)
    searchHandler(() => problem(403))
    renderRoute('/decisions')
    expect(
      await screen.findByText('You are not a member or officer of any committee.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('The register is for committee members, officers and oversight.')).toBeInTheDocument()
    expect(screen.queryByRole('search', { name: 'Search and filter decisions' })).not.toBeInTheDocument()
  })

  it('says each refusal in words', async () => {
    const user = userEvent.setup()
    scopeHandler()
    let next: Answer = problem(422, [{ field: 'text', code: 'TOO_MANY_TERMS' }])
    searchHandler((body) => (body.text || body.forumIds ? next : page([full])))
    renderRoute('/decisions')
    await summary('1 decision · newest first')

    await user.type(words(), 'one two three four five six seven eight nine ten eleven twelve thirteen')
    expect(await screen.findByText('Use at most 12 words.', {}, { timeout: 5000 })).toHaveAttribute('role', 'alert')

    next = problem(429)
    await user.type(words(), ' again')
    expect(
      await screen.findByText(
        'You have searched many times in the last minute. Wait a moment, then try again.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()

    next = problem(422, [{ field: 'forumIds', code: 'FORUM_OUT_OF_SCOPE' }])
    await user.clear(words())
    await user.click(toolbar().getByRole('button', { name: 'Committee' }))
    await user.click(await screen.findByRole('radio', { name: /^Management Credit Committee/ }))
    expect(
      await screen.findByText(
        'This committee is not in your register. Choose one from the list, or reset the filters.',
        {},
        { timeout: 5000 },
      ),
    ).toHaveAttribute('role', 'alert')
  })

  it('keeps a well-formed address and drops the rest, and never takes words from the query string', () => {
    expect(
      parseRegisterSearch({
        committee: BRC,
        outcome: 'NOPE',
        flag: ['WITH_DISSENT', 'BAD', 'CORRECTED'],
        from: '2026-02-30',
        to: '2026-12-31',
        sort: 'number',
        q: 'secret',
        resolutions: 'true',
      }),
    ).toEqual({
      committee: BRC,
      flag: ['WITH_DISSENT', 'CORRECTED'],
      to: '2026-12-31',
      sort: 'number',
      resolutions: true,
    })
    // Number order needs one committee.
    expect(parseRegisterSearch({ sort: 'number' })).toEqual({})
    expect(searchBody({ sort: 'oldest', type: 't1' }, '  liquidity ')).toEqual({
      text: 'liquidity',
      forumTypeIds: ['t1'],
      sort: 'OLDEST',
      limit: 50,
    })
  })

  it('reads right to left in Arabic, with no axe violations', async () => {
    scopeHandler()
    searchHandler()
    const { container } = renderRoute('/decisions', { locale: 'ar' })
    expect(await screen.findByRole('heading', { level: 1, name: 'القرارات' }, { timeout: 5000 })).toBeInTheDocument()
    await summary('3 قرارات · الأحدث أولًا')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByText('أفصحت عن مصلحة')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})

describe('exporting for auditors (flow AT)', () => {
  function exportHandler(answer: () => Response) {
    const bodies: unknown[] = []
    server.use(
      http.post(`${API}/decision-register/export`, async ({ request }) => {
        bodies.push(await request.json())
        return answer()
      }),
    )
    return bodies
  }

  it('shows the count, the filters in words and the formats, and downloads the spreadsheet', async () => {
    const user = userEvent.setup()
    scopeHandler()
    searchHandler(() => page([full, line]))
    const bodies = exportHandler(
      () =>
        new HttpResponse('xlsx', {
          headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        }),
    )
    renderRoute(`/decisions?committee=${BRC}&from=2026-01-01&to=2026-12-31&flag=WITH_DISSENT`)
    await summary('2 decisions · newest first')

    // Export is in the page's header, beside the title (redesign E09 T11, the Decisions board), before the search.
    const exportButton = screen.getByRole('button', { name: 'Export' })
    expect(screen.getByRole('heading', { level: 1, name: 'Decisions' }).compareDocumentPosition(exportButton)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(
      exportButton.compareDocumentPosition(screen.getByRole('search', { name: 'Search and filter decisions' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await user.click(exportButton)
    const dialog = await screen.findByRole('dialog', { name: 'Export decisions' })
    expect(dialog).toHaveTextContent('2 decisions match your filters:')
    expect(dialog).toHaveTextContent('Board Risk Committee · Jan 1, 2026 – Dec 31, 2026 · With dissent')
    expect(within(dialog).getByRole('radio', { name: 'Spreadsheet (.xlsx)' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: 'Spreadsheet (.xlsx)' })).toHaveAccessibleDescription(
      'For sorting and checking, up to 20,000 rows.',
    )
    expect(within(dialog).getByRole('radio', { name: 'PDF' })).toHaveAccessibleDescription(
      'For filing, up to 2,000 rows.',
    )
    expect(dialog).toHaveTextContent('Restricted items show their number only. Each export is recorded.')
    await expectNoA11yViolations(dialog)

    await user.click(within(dialog).getByRole('button', { name: 'Download' }))
    await waitFor(() => {
      expect(created).toHaveBeenCalledTimes(1)
    })
    expect(bodies).toEqual([
      { forumIds: [BRC], from: '2026-01-01', to: '2026-12-31', flags: ['WITH_DISSENT'], format: 'XLSX' },
    ])
    expect(await screen.findByText('The register has been downloaded.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Export decisions' })).not.toBeInTheDocument()
    })
  })

  it('keeps Download disabled when a PDF cannot hold the rows, and says the server’s refusals in words', async () => {
    const user = userEvent.setup()
    scopeHandler()
    searchHandler(() => page([full], { total: 2412 }))
    let answer = () =>
      HttpResponse.json(
        { type: 'urn:memo:problem:rate-limited', title: 'Too many', status: 429 },
        { status: 429, headers: { 'Retry-After': '600' } },
      )
    exportHandler(() => answer())
    renderRoute('/decisions')
    await summary('2,412 decisions · newest first')
    await user.click(screen.getByRole('button', { name: 'Export' }))
    const dialog = await screen.findByRole('dialog', { name: 'Export decisions' })

    await user.click(within(dialog).getByRole('radio', { name: 'PDF' }))
    expect(dialog).toHaveTextContent(
      'This is 2,412 decisions; a PDF holds up to 2,000. Narrow the dates or choose a spreadsheet.',
    )
    expect(within(dialog).getByRole('button', { name: 'Download' })).toBeDisabled()

    await user.click(within(dialog).getByRole('radio', { name: 'Spreadsheet (.xlsx)' }))
    await user.click(within(dialog).getByRole('button', { name: 'Download' }))
    // The server's refusal is the kit's "Not done" alert above the buttons (owner feedback 2026-12-19).
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /^Not done\s*You have exported 5 times in the last hour\. Please try again at .+\.$/,
    )

    answer = () =>
      HttpResponse.json(
        {
          type: 'urn:memo:problem:validation',
          title: 'Too many rows',
          status: 422,
          errors: [{ field: 'format', code: 'TOO_MANY_ROWS', message: 'narrow' }],
          moreThan: 20000,
          maximum: 20000,
        },
        { status: 422 },
      )
    await user.click(within(dialog).getByRole('button', { name: 'Download' }))
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'This is more than 20,000 decisions; the spreadsheet holds up to 20,000. Narrow the dates or the filters.',
      )
    })
    expect(created).not.toHaveBeenCalled()
  })

  it('offers no export to a member', async () => {
    scopeHandler({ ...scope, canExport: false, canCheckNumbers: false })
    searchHandler()
    renderRoute(`/decisions?committee=${MCC}`)
    await summary('3 decisions · newest first')
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check the numbers' })).not.toBeInTheDocument()
  })
})

describe('the register in the menu', () => {
  it('is offered to seats in office and to oversight, not to others', () => {
    const ids = (forums: MyForumResponse[], permissions: string[] = []) =>
      navigationGroups(
        viewerOf(
          signedInSession(),
          {
            permissions: permissions.map((key) => ({ key, tenantWide: true, scopeUnitIds: [] })),
            clearance: { rank: 0, name: 'Public' },
          },
          forums,
        ),
      ).flatMap((g) => g.items.map((i) => i.id))
    expect(ids([seat])).toContain('decisions')
    expect(ids([], ['forum.read'])).toContain('decisions')
    expect(ids([{ ...seat, role: 'OBSERVER' }])).not.toContain('decisions')
    expect(ids([])).not.toContain('decisions')
  })
})

describe('Open in the register (design §1.6)', () => {
  function renderLink() {
    const root = createRootRoute({
      component: () => <OpenInRegisterButton forumId={BRC} resolutionNumber="BRC/2026/014" />,
    })
    const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })
    return renderWithProviders(<RouterProvider router={router as never} />)
  }

  it('opens the register filtered to the committee, with the resolution number as the words', async () => {
    scopeHandler()
    renderLink()
    const link = await screen.findByRole('link', { name: 'Open in the register' })
    expect(link).toHaveAttribute('href', `/decisions?committee=${BRC}#q=BRC%2F2026%2F014`)
  })

  it('is not offered to someone whose register does not hold the committee, or who has none', async () => {
    for (const answer of [{ ...scope, committees: scope.committees.filter((c) => c.id !== BRC) }, 403] as const) {
      let asked = false
      server.use(
        http.get(`${API}/decision-register/scope`, () => {
          asked = true
          return typeof answer === 'number'
            ? HttpResponse.json({ title: 'Forbidden', status: answer }, { status: answer })
            : HttpResponse.json<RegisterScopeView>(answer)
        }),
      )
      const view = renderLink()
      await waitFor(() => {
        expect(asked).toBe(true)
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      view.unmount()
    }
  })

  it('stands on the resolution page for a reader of the register', async () => {
    scopeHandler()
    server.use(
      accessHandler([]),
      http.get(`${API}/resolutions/r14`, () =>
        HttpResponse.json<ResolutionResponse>({
          id: 'r14',
          decisionId: 'd14',
          forumId: BRC,
          forumName: 'Board Risk Committee',
          full: true,
          number: 'BRC/2026/014',
          numberedAt: '2026-12-12T08:00:00Z',
          state: 'IN_FORCE',
          meetingId: 'm3',
          meetingLabel: 'BRC 3/2026',
          meetingDate: '2026-12-12',
          itemNumber: '5',
          itemTitle: 'Term loan, Delta Textiles',
          outcome: 'APPROVED',
          outcomeLabel: 'Approved',
          conditions: [],
          mayIssueExtract: false,
          viewerRecused: false,
        }),
      ),
      http.get(`${API}/resolutions/r14/extracts`, () => HttpResponse.json([])),
    )
    const { container } = renderRoute('/resolutions/r14')
    expect(partsForPath('/resolutions/r14')).toEqual(expect.arrayContaining(['resolutions', 'registerLinks']))
    expect(await screen.findByRole('link', { name: 'Open in the register' }, { timeout: 5000 })).toHaveAttribute(
      'href',
      `/decisions?committee=${BRC}#q=BRC%2F2026%2F014`,
    )
    await expectNoA11yViolations(container)
  })
})
