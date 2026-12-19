import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  SavedSearchRequest,
  SavedSearchView,
  SearchParams as SearchBody,
  SearchPageView,
  SearchResultView,
  SuggestionView,
  SuggestRequest,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { forgetRecentSearches } from './recent-searches'
import { hashOf, parseSearchParams, qOf } from './search-params'

/** The preference keys Web Storage may hold (lib/preferences.ts), written out. */
const ALLOWED_KEYS = ['memo.theme', 'memo.locale', 'memo.sidebar', 'memo.readingPane', 'memo.nextTask']

const lease: SearchResultView = {
  memoId: 'm1',
  number: 'M-2026-00042',
  subject: 'Office lease extension',
  title: [{ text: 'Office lease extension', match: false }],
  typeId: 't1',
  typeName: 'General memo',
  status: 'IN_REVIEW',
  unitId: 'u1',
  unitName: 'Credit Division',
  updatedAt: '2026-11-09T10:00:00Z',
  // The text of a note may contain markup-like text; it must show as typed, never as HTML.
  snippet: [
    { text: '…the revised ', match: false },
    { text: 'rent schedule', match: true },
    { text: ' for floors <b>3</b> and 4…', match: false },
  ],
  foundIn: { kind: 'NOTE', name: 'Demo Head of Credit' },
  origin: 'NATIVE',
}

const credit: SearchResultView = {
  memoId: 'm2',
  number: 'CR/2026/0001',
  subject: 'Credit line renewal for Meghna Agro',
  title: [{ text: 'Credit line renewal for Meghna Agro', match: false }],
  typeId: 't2',
  typeName: 'Credit proposal',
  status: 'APPROVED',
  unitId: 'u1',
  unitName: 'Credit Division',
  updatedAt: '2026-11-08T10:00:00Z',
  snippet: [
    { text: '…annex B, ', match: false },
    { text: 'rent schedule', match: true },
    { text: ' attached…', match: false },
  ],
  foundIn: { kind: 'ATTACHMENT', name: 'annex-b.pdf' },
  origin: 'NATIVE',
}

const results = (over: Partial<SearchPageView> = {}): SearchPageView => ({
  results: [lease, credit],
  count: 2,
  capped: false,
  facets: {
    status: [
      { value: 'IN_REVIEW', label: 'IN_REVIEW', count: 1 },
      { value: 'APPROVED', label: 'APPROVED', count: 1 },
    ],
    type: [
      { value: 't1', label: 'General memo', count: 1 },
      { value: 't2', label: 'Credit proposal', count: 1 },
    ],
    unit: [{ value: 'u1', label: 'Credit Division', count: 2 }],
    source: [
      { value: 'metadata', label: 'metadata', count: 1 },
      { value: 'notes', label: 'notes', count: 1 },
      { value: 'documents', label: 'documents', count: 1 },
    ],
  },
  cursor: null,
  ...over,
})

const savedSearch: SavedSearchView = {
  id: 's1',
  name: 'Credit memos this quarter',
  labels: { types: [], units: [] },
  criteria: {
    q: 'credit',
    statuses: ['IN_REVIEW'],
    types: [],
    units: [],
    sources: ['METADATA', 'NOTES', 'DOCUMENTS'],
    sort: 'RELEVANCE',
  },
  version: 3,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
}

/** `POST /search`, answering [respond] and keeping each request's body. */
function searchHandler(respond: (body: SearchBody) => Response = () => HttpResponse.json(results())) {
  const bodies: SearchBody[] = []
  server.use(
    http.post(`${API_ORIGIN}/api/v1/search`, async ({ request }) => {
      const body = (await request.json()) as SearchBody
      bodies.push(body)
      return respond(body)
    }),
  )
  return bodies
}

/** The body of a search for [q] with [filters]: relevance and 50 a batch (desktop) unless given. */
const sent = (q: string, filters: Partial<SearchBody> = {}): SearchBody => ({
  q,
  sort: 'relevance',
  limit: 50,
  ...filters,
})

const savedHandler = (items: SavedSearchView[] = [savedSearch]) =>
  http.get(`${API_ORIGIN}/api/v1/saved-searches`, () => HttpResponse.json<SavedSearchView[]>(items))

const problem = (status: number, body: Record<string, unknown> = {}) =>
  HttpResponse.json({ type: 'about:blank', title: 'Refused', status, ...body }, { status })

const json = (value: unknown) => encodeURIComponent(JSON.stringify(value))

/** Every URL requested during a test, to show the words never travel in one (threat model E05 I4). */
const requested: string[] = []
const record = ({ request }: { request: Request }) => {
  requested.push(decodeURIComponent(request.url))
}

function expectNoWordsInUrls(...words: string[]) {
  expect(requested.length).toBeGreaterThan(0)
  for (const word of words) expect(requested.filter((url) => url.includes(word))).toEqual([])
}

beforeEach(() => {
  requested.length = 0
  server.events.on('request:start', record)
  forgetRecentSearches()
  server.use(sessionHandler(signedInSession()), accessHandler([]), savedHandler())
})

afterEach(() => {
  server.events.removeListener('request:start', record)
})

function filterPanel() {
  const panel = screen.getByRole('heading', { name: 'Filters' }).closest('aside')
  if (!panel) throw new Error('no filter panel')
  return within(panel)
}

describe('search page', () => {
  it('shows each result with its matches marked as text, where it was found, and a polite count', async () => {
    const bodies = searchHandler()
    const { container, router } = renderRoute('/search#q=rent%20schedule')

    const link = await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    expect(link).toHaveAttribute('href', '/memos/m1?from=search')
    expect(bodies).toEqual([sent('rent schedule')])
    expect(qOf(router.state.location.hash)).toBe('rent schedule')
    expect(screen.getByLabelText('Words to find')).toHaveValue('rent schedule')
    expectNoWordsInUrls('rent', 'schedule')

    const count = screen.getByRole('heading', { name: '2 results' })
    expect(count.closest('[aria-live="polite"]')).not.toBeNull()

    const marks = container.querySelectorAll('mark')
    expect([...marks].map((m) => m.textContent)).toEqual(['rent schedule', 'rent schedule'])
    // Markup in a snippet is text: no <b> element is made from it.
    expect(screen.getByText(/for floors <b>3<\/b> and 4…/)).toBeInTheDocument()
    expect(container.querySelector('article b')).toBeNull()

    // Where it matched, since the title does not show it: the note's author, the attachment's name.
    expect(screen.getByText('In a note by Demo Head of Credit:')).toBeInTheDocument()
    expect(screen.getByText('In annex-b.pdf:')).toBeInTheDocument()
    const article = link.closest('article')
    if (!article) throw new Error('no article')
    // The number (mono) · type · unit · Updated, the separators drawn by CSS.
    expect(within(article).getByText('M-2026-00042')).toHaveClass('font-mono')
    expect(within(article).getByText('General memo')).toBeInTheDocument()
    expect(within(article).getByText('Credit Division')).toBeInTheDocument()
    expect(within(article).getByText(/^Updated /)).toBeInTheDocument()
    expect(within(article).getByText('In review')).toBeInTheDocument()
    expect(screen.getByText('Only memos you are cleared to read are shown.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('opens the memo from anywhere on its row, as a table row does', async () => {
    const user = userEvent.setup()
    searchHandler()
    const { router } = renderRoute('/search#q=rent')
    const link = await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    const article = link.closest('article')
    if (!article) throw new Error('no article')
    await user.click(within(article).getByText('Credit Division'))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
  })

  it('says "2,000+" when the count reaches the cap', async () => {
    searchHandler(() => HttpResponse.json(results({ count: 2000, capped: true })))
    renderRoute('/search#q=rent')
    expect(await screen.findByRole('heading', { name: '2,000+ results' }, { timeout: 5000 })).toBeInTheDocument()
    expect(
      screen.getByText('Showing the best matches among the first 2,000. Add words or filters to narrow it.'),
    ).toBeInTheDocument()
  })

  it('puts the filters in the query string and the words in the fragment; back, forward and chips work', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute('/search#q=rent')
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })

    // The filters apply as they change, after a pause: each applied change is a step of the history.
    await user.click(filterPanel().getByRole('checkbox', { name: 'In review (1)' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'] })
    })
    router.history.back()
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(qOf(router.state.location.hash)).toBe('rent')
    expect(screen.queryByRole('button', { name: /^Remove filter/ })).not.toBeInTheDocument()
    expect(filterPanel().getByRole('checkbox', { name: 'In review (1)' })).not.toBeChecked()
    router.history.forward()
    expect(await screen.findByRole('button', { name: 'Remove filter Status: In review' })).toBeInTheDocument()
    expect(filterPanel().getByRole('checkbox', { name: 'In review (1)' })).toBeChecked()

    // Found in is a facet like the others: none ticked looks everywhere.
    expect(within(screen.getByRole('search')).queryByRole('checkbox')).not.toBeInTheDocument()
    await user.type(filterPanel().getByRole('textbox', { name: 'Date' }), '2026-11-01 –')
    await user.click(filterPanel().getByRole('checkbox', { name: 'Details (1)' }))
    await user.click(filterPanel().getByRole('checkbox', { name: 'Notes (1)' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({
        status: ['IN_REVIEW'],
        from: '2026-11-01',
        in: ['metadata', 'notes'],
      })
    })
    expect(router.state.location.searchStr).not.toContain('rent')
    expect(qOf(router.state.location.hash)).toBe('rent')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(
        sent('rent', { status: ['IN_REVIEW'], from: '2026-11-01', in: ['metadata', 'notes'] }),
      )
    })
    expect(screen.getByRole('button', { name: 'Remove filter Found in: Details' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove filter Found in: Notes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filters · 3' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove filter Status: In review' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ from: '2026-11-01', in: ['metadata', 'notes'] })
    })
    expect(qOf(router.state.location.hash)).toBe('rent')
    expect(filterPanel().getByRole('checkbox', { name: 'In review (1)' })).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(qOf(router.state.location.hash)).toBe('rent')
    expectNoWordsInUrls('rent')
  })

  it('orders by newest when asked, keeping the order in the address', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute('/search#q=rent')
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: 'Sort: Relevance' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Newest first' }))
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('rent', { sort: 'newest' }))
    })
    expect(router.state.location.search).toEqual({ sort: 'newest' })
    expect(qOf(router.state.location.hash)).toBe('rent')
    expect(await screen.findByRole('button', { name: 'Sort: Newest first' })).toBeInTheDocument()
  })

  it('checks amounts at their fields before searching (a period cannot end before it starts)', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    renderRoute('/search#q=rent')
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    await user.type(filterPanel().getByLabelText('Minimum'), '500')
    await user.type(filterPanel().getByLabelText('Maximum'), '100')
    // The checks run once the pause after the last change is over.
    await waitFor(
      () => {
        expect(filterPanel().getByLabelText('Maximum')).toHaveAccessibleDescription('The maximum is below the minimum.')
      },
      { timeout: 3000 },
    )
    // A search with a mistake is never sent.
    expect(bodies.filter((b) => b.amountMax !== undefined)).toEqual([])
  })

  it('loads more results with the cursor in the body', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler((body) =>
      body.cursor === 'next'
        ? HttpResponse.json(results({ results: [credit], cursor: null }))
        : HttpResponse.json(results({ results: [lease], count: 2, cursor: 'next' })),
    )
    renderRoute('/search#q=rent')
    await screen.findByRole('link', { name: /Office lease extension/ }, { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByRole('link', { name: /Credit line renewal/ })).toBeInTheDocument()
    expect(bodies).toEqual([sent('rent'), sent('rent', { cursor: 'next' })])
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('says when nothing matches, with Clear filters', async () => {
    const user = userEvent.setup()
    searchHandler(() =>
      HttpResponse.json(results({ results: [], count: 0, facets: { status: [], type: [], unit: [], source: [] } })),
    )
    const { router } = renderRoute(`/search?status=${json(['REJECTED'])}#q=rent`)
    expect(await screen.findByText('No memos match', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Check the spelling, or remove filters.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '0 results' })).toBeInTheDocument()
    // The chosen status still shows (and can be unticked) although nothing matches it now.
    expect(filterPanel().getByRole('checkbox', { name: 'Rejected' })).toBeChecked()
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })
    expect(clear).toHaveLength(2)
    await user.click(clear[1]!)
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(qOf(router.state.location.hash)).toBe('rent')
  })

  it('says when there were too many searches in a minute', async () => {
    searchHandler(() => problem(429, { type: 'urn:memo:problem:rate-limited' }))
    renderRoute('/search#q=rent')
    expect(
      await screen.findByText('Too many searches in a minute. Try again shortly.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Too many searches in a minute.')
  })

  it('says when a search took too long', async () => {
    searchHandler(() => problem(503, { reason: 'SEARCH_TIMEOUT' }))
    renderRoute('/search#q=rent')
    expect(
      await screen.findByText('That search took too long. Add words or filters.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('shows input errors at the field', async () => {
    searchHandler(() =>
      problem(422, {
        type: 'urn:memo:problem:validation',
        errors: [
          { field: 'q', code: 'TOO_MANY_TERMS', message: 'At most 12 words.' },
          { field: 'to', code: 'BEFORE_FROM', message: 'The end is before the start.' },
        ],
      }),
    )
    renderRoute('/search?from=2026-11-10&to=2026-11-01#q=a%20b%20c')
    const query = await screen.findByLabelText('Words to find', {}, { timeout: 5000 })
    await waitFor(() => {
      expect(query).toHaveAccessibleDescription('Too many words. Keep the most telling ones.')
    })
    expect(query).toHaveAttribute('aria-invalid', 'true')
    expect(filterPanel().getByRole('textbox', { name: 'Date' })).toHaveAccessibleDescription(
      'Must be on or after 10 Nov 2026.',
    )
    expect(screen.getByText('Check the search words and filters.')).toBeInTheDocument()
  })

  it('searches again with the words typed, keeping the filters', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute(`/search?status=${json(['IN_REVIEW'])}#q=rent`)
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    const query = screen.getByLabelText('Words to find')
    await user.clear(query)
    await user.type(query, 'lease/annex & 100%{Enter}')
    await waitFor(() => {
      expect(qOf(router.state.location.hash)).toBe('lease/annex & 100%')
    })
    expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'] })
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('lease/annex & 100%', { status: ['IN_REVIEW'] }))
    })
    expectNoWordsInUrls('lease', 'annex')
    // "/" typed in a field stays in the field.
    expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
  })

  it('asks for words before searching, and ignores words in the query string', async () => {
    const bodies = searchHandler()
    const { router } = renderRoute('/search?q=leaked')
    expect(
      await screen.findByText(
        'Type words from a memo’s details, notes or documents, or a memo number.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    // The words are dropped from the address too, by replacing the history entry.
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(router.state.location.href).not.toContain('leaked')
    expect(bodies).toHaveLength(0)
    expect(screen.getByLabelText('Words to find')).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Save this search' })).not.toBeInTheDocument()
  })

  it('before any words, offers the recent searches, the newest saved ones and what can be searched', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    server.use(savedHandler([savedSearch, typed]))
    const { container, router } = renderRoute('/search')
    const recent = await screen.findByRole('region', { name: 'Recent searches' }, { timeout: 5000 })
    expect(
      within(recent).getByText('The words you search for appear here until you close the page.'),
    ).toBeInTheDocument()
    const saved = screen.getByRole('region', { name: 'Saved searches' })
    expect(within(saved).getByRole('link', { name: 'All saved searches' })).toHaveAttribute('href', '/search/saved')
    // Newest first; each with its words and only what differs from a plain search.
    const first = await within(saved).findByRole('link', { name: /^Credit renewals in review/ })
    expect(first).toHaveAttribute(
      'href',
      `/search?type=${json(['t2', 't9'])}&unit=${json(['u1'])}&sort=newest#q=renewal`,
    )
    expect(within(first).getByText('“renewal”')).toBeInTheDocument()
    expect(within(first).getByText('Newest first')).toBeInTheDocument()
    expect(
      within(saved)
        .getAllByRole('link')
        .map((a) => a.textContent.split('“')[0]),
    ).toEqual(['All saved searches', 'Credit renewals in review', 'Credit memos this quarter'])
    expect(screen.getByText(/A memo number, or just its last digits, finds that memo\./)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // A search run is offered again, from memory only; Clear forgets it.
    await user.type(screen.getByLabelText('Words to find'), 'lease{Enter}')
    await screen.findByRole('heading', { name: '2 results' })
    await user.clear(screen.getByLabelText('Words to find'))
    await waitFor(() => {
      expect(qOf(router.state.location.hash)).toBeUndefined()
    })
    const again = await screen.findByRole('region', { name: 'Recent searches' })
    await user.click(within(again).getByRole('button', { name: 'lease' }))
    await waitFor(() => {
      expect(qOf(router.state.location.hash)).toBe('lease')
    })
    expect(new Set(bodies.map((b) => b.q))).toEqual(new Set(['lease']))
    await user.clear(screen.getByLabelText('Words to find'))
    await user.click(await screen.findByRole('button', { name: 'Clear' }))
    expect(screen.getByText('The words you search for appear here until you close the page.')).toBeInTheDocument()
  })

  it('follows the words as they are typed, after a pause; a single letter waits for Enter', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute('/search')
    const query = await screen.findByLabelText('Words to find', {}, { timeout: 5000 })
    await user.type(query, 'r')
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(bodies).toEqual([])
    await user.type(query, 'ent')
    await waitFor(() => {
      expect(qOf(router.state.location.hash)).toBe('rent')
    })
    await screen.findByRole('heading', { name: '2 results' })
    // Typing on keeps the field as typed while the address catches up.
    await user.type(query, ' sch')
    expect(query).toHaveValue('rent sch')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('rent sch'))
    })
    expect(query).toHaveValue('rent sch')
    expect(bodies.map((b) => b.q)).toEqual(['rent', 'rent sch'])
    expectNoWordsInUrls('rent')
  })

  it('marks the words in the title and then says no more; a number match is marked in the meta line', async () => {
    searchHandler(() =>
      HttpResponse.json(
        results({
          results: [
            {
              ...lease,
              title: [
                { text: 'Office ', match: false },
                { text: 'lease', match: true },
                { text: ' extension', match: false },
              ],
              foundIn: { kind: 'DETAILS' },
            },
            { ...credit, memoId: 'm3', foundIn: { kind: 'NUMBER' } },
            { ...credit, memoId: 'm4', number: 'CR/2026/0002', foundIn: { kind: 'DETAILS' } },
          ],
          count: 3,
        }),
      ),
    )
    const { container } = renderRoute('/search#q=lease')
    const link = await screen.findByRole('link', { name: 'Office lease extension' }, { timeout: 5000 })
    expect(link.querySelector('mark')).toHaveTextContent('lease')
    const rows = screen.getAllByRole('article')
    expect(within(rows[0]!).queryByText(/^In (the details|.*:)$/)).not.toBeInTheDocument()
    expect(rows[1]!.querySelector('mark')).toHaveTextContent('CR/2026/0001')
    expect(within(rows[1]!).queryByText(/^In (the details|.*:)$/)).not.toBeInTheDocument()
    // Found in the details but not in the title: says so, with no snippet.
    expect(within(rows[2]!).getByText('In the details')).toBeInTheDocument()
    expect(rows[2]!.querySelector('mark')).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('keeps only well-formed filters in the query string, and the words in the fragment', () => {
    expect(
      parseSearchParams({
        q: 'leaked',
        status: 'IN_REVIEW',
        in: ['metadata', 'notes', 'documents'],
        sort: 'relevance',
      }),
    ).toEqual({ status: ['IN_REVIEW'] })
    for (const words of ['rent schedule', 'a&b=c', '100% + #2', 'إيجار']) {
      // The router keeps the fragment decoded except for reserved characters (decodeURI); both forms read back.
      expect(qOf(decodeURI(hashOf(words)))).toBe(words)
      expect(qOf(`#${hashOf(words)}`)).toBe(words)
    }
    expect(hashOf('  ')).toBe('')
    expect(qOf('')).toBeUndefined()
  })

  it('reads in Arabic, right to left, with no axe findings', async () => {
    searchHandler()
    const { container } = renderRoute('/search#q=rent', { locale: 'ar' })
    expect(await screen.findByRole('heading', { level: 1, name: 'البحث' }, { timeout: 5000 })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'نتيجتان' })).toBeInTheDocument()
    expect(screen.getByText('في ملاحظة كتبها Demo Head of Credit:')).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    await expectNoA11yViolations(container)
  }, 20_000)
})

describe('filters (design §4.1)', () => {
  it('on desktop, ticks in a row search once after the pause; every status stays listed with its count', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler(() =>
      HttpResponse.json(
        results({
          facets: {
            status: [
              { value: 'IN_REVIEW', label: 'IN_REVIEW', count: 1 },
              { value: 'APPROVED', label: 'APPROVED', count: 1 },
            ],
            type: [
              { value: 't1', label: 'General memo', count: 1 },
              { value: 't2', label: 'Credit proposal', count: 1 },
            ],
            unit: [{ value: 'u1', label: 'Credit Division', count: 2 }],
            source: [],
          },
        }),
      ),
    )
    const { router } = renderRoute('/search#q=rent')
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    expect(bodies).toHaveLength(1)

    await user.click(filterPanel().getByRole('checkbox', { name: 'In review (1)' }))
    await user.click(filterPanel().getByRole('checkbox', { name: 'General memo (1)' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'], type: ['t1'] })
    })
    await waitFor(() => {
      expect(bodies).toHaveLength(2)
    })
    expect(bodies[1]).toEqual(sent('rent', { status: ['IN_REVIEW'], type: ['t1'] }))
    // The values not chosen stay, with their counts (E06-c), and the chips show the choice.
    expect(filterPanel().getByRole('checkbox', { name: 'Approved (1)' })).not.toBeChecked()
    expect(filterPanel().getByRole('checkbox', { name: 'In review (1)' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Remove filter Status: In review' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove filter Type: General memo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply filters' })).not.toBeInTheDocument()
    // A facet that offers a single value is left out: one unit, no Found in.
    expect(filterPanel().queryByRole('group', { name: 'Unit' })).not.toBeInTheDocument()
    expect(filterPanel().queryByRole('group', { name: 'Found in' })).not.toBeInTheDocument()
  })

  it('on a phone, Filters opens a sheet with Clear and Show results; nothing searches until Show results', async () => {
    media.phone = true
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute(`/search?status=${json(['APPROVED'])}#q=rent`)
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    // 25 a batch on a phone; the field fills the width with Save beside it; Found in is in the sheet.
    expect(bodies).toEqual([sent('rent', { status: ['APPROVED'], limit: 25 })])
    expect(screen.queryByRole('complementary', { name: 'Filters' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('search')).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save this search' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove filter Status: Approved' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sort: Relevance' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['APPROVED'], sort: 'newest' })
    })
    expect(await screen.findByRole('button', { name: 'Sort: Newest first' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filters · 1' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filters' })
    expect(within(sheet).getByRole('group', { name: 'Found in' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Clear filters' }))
    expect(within(sheet).getByRole('checkbox', { name: 'Approved (1)' })).not.toBeChecked()
    await user.click(within(sheet).getByRole('checkbox', { name: 'In review (1)' }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(bodies).toHaveLength(2)

    await user.click(within(sheet).getByRole('button', { name: 'Show results' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'], sort: 'newest' })
    })
    expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument()
    expect(qOf(router.state.location.hash)).toBe('rent')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('rent', { status: ['IN_REVIEW'], sort: 'newest', limit: 25 }))
    })
  })
})

describe('save this search', () => {
  it('saves the words, filters and order under a name, says what is saved, and shows the limit alert', async () => {
    const user = userEvent.setup()
    searchHandler()
    const bodies: SavedSearchRequest[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/saved-searches`, async ({ request }) => {
        bodies.push((await request.json()) as SavedSearchRequest)
        return bodies.length === 1
          ? problem(409, { reason: 'SAVED_SEARCH_LIMIT' })
          : HttpResponse.json<SavedSearchView>({ ...savedSearch, id: 's2', name: 'Lease' }, { status: 201 })
      }),
    )
    const { router } = renderRoute(
      `/search?status=${json(['IN_REVIEW'])}&sort=%22newest%22&in=${json(['notes'])}#q=rent`,
    )
    await user.click(await screen.findByRole('button', { name: 'Save this search' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Save this search' })
    const name = within(dialog).getByLabelText('Name')
    expect(name).toHaveAccessibleDescription(
      'Only you see your saved searches. Each time you open one, it shows what you may read then.',
    )
    // The server keeps 100 characters; the field counts, and says so past them (nothing is cut short).
    expect(name).not.toHaveAttribute('maxlength')
    expect(within(dialog).getByText('0 / 100')).toBeInTheDocument()
    const what = within(dialog).getByRole('list', { name: 'What is saved' })
    expect(
      within(what)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['“rent”', 'Status: In review', 'Found in: Notes', 'Newest first'])

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(name).toHaveAccessibleDescription(expect.stringContaining('Required.'))
    expect(bodies).toHaveLength(0)

    await user.type(name, 'Lease')
    expect(within(dialog).getByText('5 / 100')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    // At the limit: the alert in the dialog, with the way to Saved searches (decision 8), and no "Not done".
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('You have as many saved searches as you can keep.')
    expect(within(alert).getByRole('link', { name: 'Saved searches' })).toHaveAttribute('href', '/search/saved')
    expect(within(dialog).queryByText('Not done')).not.toBeInTheDocument()
    expect(bodies[0]).toEqual({
      name: 'Lease',
      criteria: {
        q: 'rent',
        types: [],
        statuses: ['IN_REVIEW'],
        units: [],
        from: null,
        to: null,
        amountMin: null,
        amountMax: null,
        sources: ['NOTES'],
        origins: [],
        sort: 'NEWEST',
      },
    })

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Search saved.')).toBeInTheDocument()
    expect(dialog).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'View saved searches' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/search/saved')
    })
  })
})

const typed: SavedSearchView = {
  id: 's2',
  name: 'Credit renewals in review',
  labels: { types: [{ id: 't2', name: 'Credit proposal' }], units: [{ id: 'u1', name: 'Credit Division' }] },
  criteria: {
    q: 'renewal',
    statuses: [],
    types: ['t2', 't9'],
    units: ['u1'],
    sources: ['METADATA', 'NOTES', 'DOCUMENTS'],
    sort: 'NEWEST',
  },
  version: 1,
  createdAt: '2026-11-03T10:00:00Z',
  updatedAt: '2026-11-05T10:00:00Z',
}

describe('saved searches', () => {
  it('lists them; opens one with its criteria; renames with the version; deletes after confirming', async () => {
    const user = userEvent.setup()
    let current = [savedSearch]
    const puts: { ifMatch: string | null; body: SavedSearchRequest }[] = []
    const deletes: (string | null)[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/saved-searches`, () => HttpResponse.json<SavedSearchView[]>(current)),
      http.put(`${API_ORIGIN}/api/v1/saved-searches/s1`, async ({ request }) => {
        const body = (await request.json()) as SavedSearchRequest
        puts.push({ ifMatch: request.headers.get('If-Match'), body })
        current = [{ ...savedSearch, name: body.name, version: 4 }]
        return HttpResponse.json<SavedSearchView>(current[0])
      }),
      http.delete(`${API_ORIGIN}/api/v1/saved-searches/s1`, ({ request }) => {
        deletes.push(request.headers.get('If-Match'))
        current = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/search/saved')

    const link = await screen.findByRole('link', { name: 'Credit memos this quarter' }, { timeout: 5000 })
    expect(link.getAttribute('href')).toBe(`/search?status=${json(['IN_REVIEW'])}#q=credit`)
    // The kit table (the Saved boards, 2026-12-17): the name is the row's link; no Open button; Rename and Delete are
    // in the row's ⋯ menu, named for the search (owner feedback 2026-12-19).
    expect(screen.queryByRole('link', { name: /^Open / })).not.toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Saved searches' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Saved search', 'Saved', 'Actions'])
    const row = link.closest('tr')
    if (!row) throw new Error('no row')
    // The words, then only what differs from a plain search (the value alone); the day it was saved in its column.
    expect(within(row).getByText('“credit”')).toBeInTheDocument()
    expect(within(row).getByText('In review')).toBeInTheDocument()
    expect(within(row).queryByText('Relevance')).not.toBeInTheDocument()
    expect(within(row).queryByText(/^In: /)).not.toBeInTheDocument()
    expect(within(row).getByText(/^Nov \d+, 2026$/)).toBeInTheDocument()
    expect(screen.getByText('1 of 50 saved · newest first')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Each saved search keeps its words, filters and sort; the results are worked out again when you open it.',
      ),
    ).toBeInTheDocument()
    // The toolbar's words field is always there.
    expect(
      within(screen.getByRole('search', { name: 'Search saved searches' })).getByRole('searchbox', {
        name: 'Search saved searches',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New search' })).toHaveAttribute('href', '/search')
    await expectNoA11yViolations(container)

    expect(screen.getByRole('searchbox', { name: 'Search saved searches' })).toHaveAttribute(
      'placeholder',
      'Search name or words…',
    )
    await user.click(screen.getByRole('button', { name: 'Actions for Credit memos this quarter' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog', { name: 'Rename saved search' })
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining('Only the name changes'))
    const name = within(dialog).getByLabelText('Name')
    expect(name).toHaveValue('Credit memos this quarter')
    expect(within(dialog).getByText('25 / 100')).toBeInTheDocument()
    await user.clear(name)
    await user.type(name, 'Credit in review')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('link', { name: 'Credit in review' })).toBeInTheDocument()
    expect(puts).toEqual([{ ifMatch: '"3"', body: { name: 'Credit in review', criteria: savedSearch.criteria } }])

    await user.click(screen.getByRole('button', { name: 'Actions for Credit in review' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete “Credit in review”?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No saved searches yet')).toBeInTheDocument()
    expect(screen.getByText('Run a search and choose Save this search.')).toBeInTheDocument()
    // New search in the header is the way on; the empty state has no button of its own.
    expect(screen.queryByRole('link', { name: 'Go to Search' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New search' })).toHaveAttribute('href', '/search')
    expect(deletes).toEqual(['"4"'])
  })

  it('shows types and units by name, one no longer in use as such, newest first', async () => {
    server.use(savedHandler([savedSearch, typed]))
    renderRoute('/search/saved')
    await screen.findByRole('link', { name: 'Credit renewals in review' }, { timeout: 5000 })
    const names = screen
      .getAllByRole('link')
      .map((a) => a.textContent)
      .filter((text) => text === 'Credit renewals in review' || text === 'Credit memos this quarter')
    expect(names).toEqual(['Credit renewals in review', 'Credit memos this quarter'])
    const row = screen.getByRole('link', { name: 'Credit renewals in review' }).closest('tr')
    if (!row) throw new Error('no row')
    const line = within(row).getByText('“renewal”').parentElement
    expect([...(line?.children ?? [])].map((part) => part.textContent)).toEqual([
      '“renewal”',
      'Credit proposal',
      'A type no longer in use',
      'Credit Division',
      'Newest first',
    ])
    expect(row).toHaveTextContent('Nov 3, 2026')
  })

  it('finds them by name or by their words, says how many match, and how to clear it', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...savedSearch,
      id: `s${String(i)}`,
      name: i % 4 === 0 ? `Lease ${String(i)}` : `Credit ${String(i)}`,
      createdAt: `2026-11-${String(10 + i)}T10:00:00Z`,
    }))
    server.use(savedHandler(many))
    const { container } = renderRoute('/search/saved')
    const find = await screen.findByRole('searchbox', { name: 'Search saved searches' }, { timeout: 5000 })
    expect(screen.getByText('12 of 50 saved · newest first')).toBeInTheDocument()
    await user.type(find, 'lease')
    expect(await screen.findByText('3 of 12 match')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^Lease / }).map((a) => a.textContent)).toEqual([
      'Lease 8',
      'Lease 4',
      'Lease 0',
    ])
    expect(screen.queryByRole('link', { name: /^Credit / })).not.toBeInTheDocument()
    // The searches' own words count too: every one searches for "credit".
    await user.clear(find)
    await user.type(find, 'credit')
    expect(await screen.findByText('12 of 12 match')).toBeInTheDocument()
    await user.type(find, 'zz')
    expect(await screen.findByText('No saved search matches “creditzz”')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(find).toHaveValue('')
    })
    expect(screen.getAllByRole('link', { name: /^(Lease|Credit) / })).toHaveLength(12)
    await expectNoA11yViolations(container)
  })

  it('on a phone, each row has a ⋯ menu with Open, Rename and Delete', async () => {
    media.phone = true
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute('/search/saved')
    await user.click(
      await screen.findByRole('button', { name: 'Actions for Credit memos this quarter' }, { timeout: 5000 }),
    )
    const sheet = await screen.findByRole('dialog', { name: 'Actions for Credit memos this quarter' })
    expect(within(sheet).getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Open' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'] })
    })
    expect(qOf(router.state.location.hash)).toBe('credit')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('credit', { status: ['IN_REVIEW'], limit: 25 }))
    })
  })

  it('opening a saved search runs it with its criteria', async () => {
    const user = userEvent.setup()
    const bodies = searchHandler()
    const { router } = renderRoute('/search/saved')
    await user.click(await screen.findByRole('link', { name: 'Credit memos this quarter' }, { timeout: 5000 }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'] })
    })
    expect(qOf(router.state.location.hash)).toBe('credit')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('credit', { status: ['IN_REVIEW'] }))
    })
    // Only the /search POST and others; no URL carries the words.
    expect(requested.filter((url) => url.includes('q=credit'))).toEqual([])
  })
})

describe('search palette', () => {
  const button = () => screen.getByRole('button', { name: /^Search memos/ })
  /** The search button loads after the session (routes/_shell.tsx). */
  const opener = () => screen.findByRole('button', { name: /^Search memos/ }, { timeout: 5000 })
  const palette = () => screen.getByRole('dialog', { name: 'Search memos' })

  it('opens with ⌘K, Ctrl K and "/", focus in the field; Escape closes it and focus returns to the button', async () => {
    const user = userEvent.setup()
    renderRoute('/search/saved')
    await screen.findByRole('heading', { level: 1, name: 'Saved searches' }, { timeout: 5000 })
    await opener()
    expect(button()).toHaveTextContent('Search memos…Ctrl K')
    expect(button()).toHaveAttribute('aria-keyshortcuts', 'Control+K /')

    for (const keys of ['{Meta>}k{/Meta}', '{Control>}k{/Control}', '/']) {
      await user.keyboard(keys)
      const field = await within(await screen.findByRole('dialog', { name: 'Search memos' })).findByRole('combobox', {
        name: 'Search memos',
      })
      await waitFor(() => {
        expect(field).toHaveFocus()
      })
      expect(field).toHaveValue('')
      await user.keyboard('{Escape}')
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
      })
      expect(button()).toHaveFocus()
      button().blur()
    }
  })

  it('lists saved searches, suggests memos while typing, and Enter searches with the words in the fragment', async () => {
    const user = userEvent.setup()
    const suggested: string[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/search/suggest`, async ({ request }) => {
        suggested.push(((await request.json()) as SuggestRequest).q)
        return HttpResponse.json<SuggestionView[]>([
          { memoId: 'm1', number: 'M-2026-00042', subject: 'Office lease extension' },
        ])
      }),
    )
    const bodies = searchHandler()
    const { router } = renderRoute('/search/saved')
    await screen.findByRole('heading', { level: 1, name: 'Saved searches' }, { timeout: 5000 })

    await user.click(await opener())
    const dialog = within(await screen.findByRole('dialog', { name: 'Search memos' }))
    const field = await dialog.findByRole('combobox', { name: 'Search memos' })
    const list = dialog.getByRole('listbox')
    expect(await within(list).findByRole('option', { name: 'Credit memos this quarter' })).toBeInTheDocument()
    expect(within(list).getByRole('option', { name: 'All saved searches' })).toBeInTheDocument()
    expect(within(list).getByRole('group', { name: 'Saved searches' })).toBeInTheDocument()
    await expectNoA11yViolations(document.body)

    await user.type(field, 're')
    expect(suggested).toEqual([])
    await user.type(field, 'nt sch')
    expect(await within(list).findByRole('option', { name: /Office lease extension/ })).toBeInTheDocument()
    // Debounced: one request for the words as they stand.
    expect(suggested).toEqual(['rent sch'])

    // The arrows move through the options and the field keeps the words.
    await user.keyboard('{ArrowDown}{ArrowDown}')
    const memo = within(list).getByRole('option', { name: /Office lease extension/ })
    expect(field).toHaveAttribute('aria-activedescendant', memo.id)
    expect(field).toHaveValue('rent sch')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(field).not.toHaveAttribute('aria-activedescendant')

    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/search')
    })
    expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
    expect(router.state.location.search).toEqual({})
    expect(qOf(router.state.location.hash)).toBe('rent sch')
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(sent('rent sch'))
    })
    expectNoWordsInUrls('rent')

    // The words just searched are offered again next time, from memory only; each opening starts empty.
    await user.click(button())
    const again = within(await screen.findByRole('dialog', { name: 'Search memos' }))
    expect(await again.findByRole('combobox', { name: 'Search memos' })).toHaveValue('')
    expect(again.getByRole('group', { name: 'Recent' })).toBeInTheDocument()
    expect(await again.findByRole('option', { name: 'rent sch' })).toBeInTheDocument()
    expect(sessionStorage.length).toBe(0)
    expect(Object.keys(localStorage).filter((k) => !ALLOWED_KEYS.includes(k))).toEqual([])
  })

  it('opens a suggested memo or a saved search chosen with the keyboard', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/search/suggest`, () =>
        HttpResponse.json<SuggestionView[]>([
          { memoId: 'm1', number: 'M-2026-00042', subject: 'Office lease extension' },
        ]),
      ),
    )
    searchHandler()
    const { router } = renderRoute('/search/saved')
    await screen.findByRole('heading', { level: 1, name: 'Saved searches' }, { timeout: 5000 })

    await user.click(await opener())
    await within(palette()).findByRole('option', { name: 'Credit memos this quarter' })
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/search')
    })
    expect(router.state.location.search).toEqual({ status: ['IN_REVIEW'] })
    expect(qOf(router.state.location.hash)).toBe('credit')

    await user.click(button())
    const field = await within(palette()).findByRole('combobox', { name: 'Search memos' })
    await user.type(field, 'lease')
    await within(palette()).findByRole('option', { name: /Office lease extension/ })
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
  })

  it('does not open while typing in a field or under another dialog', async () => {
    const user = userEvent.setup()
    searchHandler()
    renderRoute('/search#q=rent')
    await screen.findByRole('heading', { name: '2 results' }, { timeout: 5000 })
    const query = screen.getByLabelText('Words to find')
    await user.click(query)
    await user.keyboard('/{Control>}k{/Control}')
    expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
    expect(query).toHaveValue('rent/')

    await user.click(screen.getByRole('button', { name: 'Save this search' }))
    const save = await screen.findByRole('dialog', { name: 'Save this search' })
    await user.click(save)
    await user.keyboard('{Meta>}k{/Meta}')
    expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
  })

  it('is a search icon that goes to the Search page on a phone', async () => {
    media.phone = true
    const user = userEvent.setup()
    searchHandler()
    const { router } = renderRoute('/search/saved')
    await screen.findByRole('heading', { level: 1, name: 'Saved searches' }, { timeout: 5000 })
    expect(screen.queryByRole('button', { name: /^Search memos/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Search memos' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/search')
    })
    expect(screen.queryByRole('dialog', { name: 'Search memos' })).not.toBeInTheDocument()
  })

  it('reads in Arabic, right to left', async () => {
    const user = userEvent.setup()
    renderRoute('/search/saved', { locale: 'ar' })
    const opener = await screen.findByRole('button', { name: /^ابحث في المذكرات/ }, { timeout: 5000 })
    await user.click(opener)
    const dialog = await screen.findByRole('dialog', { name: 'البحث في المذكرات' })
    expect(await within(dialog).findByRole('option', { name: 'كل عمليات البحث المحفوظة' })).toBeInTheDocument()
    await expectNoA11yViolations(document.body)
  })

  it('is not there for visitors who are not signed in', async () => {
    server.use(sessionHandler())
    renderRoute('/patterns')
    await screen.findByRole('banner')
    expect(screen.queryByRole('button', { name: /^Search memos/ })).not.toBeInTheDocument()
  })
})
