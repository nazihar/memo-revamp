import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { ForumResponse, HistoryRound, MemoView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const memo: MemoView = {
  origin: 'NATIVE',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'CR/2026/0142',
  subject: 'Working capital line for Karim Textiles',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: { id: 'u1', name: 'Alice Author' },
  route: [{ ordinal: 1, approver: { id: 'u2', name: 'Bob Approver' } }],
  round: 2,
  holders: [{ id: 'u2', name: 'Bob Approver' }],
  myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: true },
  sendBackTargets: [],
  allowedActions: ['APPROVE', 'RETURN', 'REJECT', 'CLAIM', 'EDIT'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  version: 4,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

const history: HistoryRound[] = [{ round: 2, current: true, actions: [] }]

function handlers(view: MemoView = memo) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: false }),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(history)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: true })),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/attachments`, () => HttpResponse.json([])),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json([])),
  ]
}

const heading = () =>
  screen.findByRole('heading', { level: 1, name: 'Working capital line for Karim Textiles' }, { timeout: 10_000 })

describe('the memo page frame (redesign E05 T7)', { timeout: 20_000 }, () => {
  it('heads the page with the reference line, the status, and the actions the memo allows', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/memos/m1')

    expect(await heading()).toBeInTheDocument()
    expect(screen.getByText('In review')).toBeInTheDocument()
    const line = screen.getByText(/CR\/2026\/0142/).closest('p')!
    expect(line).toHaveTextContent(/^.?CR\/2026\/0142.? · Credit proposal · Round 2 · Internal/)
    expect(screen.getByRole('link', { name: 'Back to Inbox' })).toHaveAttribute('href', '/inbox')
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument()
    // Watch is a bell beside More options for everyone but the memo's authors (2026-12-14).
    expect(await screen.findByRole('button', { name: 'Watch', pressed: false })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close memo' })).not.toBeInTheDocument()

    // More options holds only what the memo allows: Claim here, not Release or Raise classification.
    await user.click(screen.getByRole('button', { name: /^More options for .?CR\/2026\/0142.?$/ }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Claim Others can act on this too'])
    await user.keyboard('{Escape}')
    await expectNoA11yViolations(container)
  })

  it('hides More options when it would be empty', async () => {
    server.use(...handlers({ ...memo, allowedActions: ['APPROVE'], myTask: { ...memo.myTask!, shared: false } }))
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^More options/ })).not.toBeInTheDocument()
  })

  it('puts the tabs in Rules §5 order, the tab in the address, and keeps it on a reload', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { router } = renderRoute('/memos/m1')

    expect(await heading()).toBeInTheDocument()
    const tabs = screen.getByRole('tablist', { name: 'Parts of the memo' })
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
      // In review, for its approver, the approvals so far take the place of History (the `Memo` board).
    ).toEqual(['Overview', 'Note sheet', 'Attachments', 'Linked memos'])
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')

    await user.click(screen.getByRole('tab', { name: 'Note sheet' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'notes' })
    })
    expect(screen.getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('button', { name: 'Write a note' })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Overview' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
  })

  it('opens the note sheet from the address', async () => {
    server.use(...handlers())
    renderRoute('/memos/m1?tab=notes')
    expect(await heading()).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('button', { name: 'Write a note' })).toBeInTheDocument()
  })

  it('in review: the banner, the decision with what it does next, the people; the approvals so far in the Overview', async () => {
    const me = '01900000-0000-7000-8000-0000000000aa'
    server.use(
      ...handlers({
        ...memo,
        myTask: { ...memo.myTask!, shared: false },
        progress: [
          {
            ordinal: 1,
            of: 2,
            round: 2,
            title: 'Head of Credit',
            who: [{ id: me, name: 'Nadia Karim' }],
            state: 'CURRENT',
          },
          {
            ordinal: 2,
            of: 2,
            round: 2,
            title: 'Chief Risk Officer',
            who: [{ id: 'u3', name: 'Imran Hossain' }],
            state: 'UPCOMING',
          },
        ],
      }),
    )
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const aside = screen.getByRole('complementary', { name: 'Status and people' })
    const headings = within(aside)
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent)
    expect(headings.slice(0, 2)).toEqual(['Your decision', 'People with access'])
    expect(within(aside).getByRole('toolbar', { name: 'Your decision' })).toBeInTheDocument()
    expect(
      within(aside).getByText(
        'Approving sends it to Imran Hossain, Chief Risk Officer (step 2). Returning sends it back to Alice Author to change.',
      ),
    ).toBeInTheDocument()
    const banner = screen.getByRole('region', { name: 'Waiting for your decision' })
    expect(within(banner).getByText(/^Head of Credit · step 1 of 2/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'The approvals so far' })).toBeInTheDocument()
    expect(screen.getByText('Nadia Karim (you)')).toBeInTheDocument()
  })

  it('names where the reader came from: an Inbox tab, Home, Notifications or the committee', async () => {
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/forums/f1`, () =>
        HttpResponse.json({ id: 'f1', name: 'Management Credit Committee' } as ForumResponse),
      ),
    )
    const { router } = renderRoute('/memos/m1?from=progress')
    expect(await heading()).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Inbox' })).toHaveAttribute('href', '/inbox?tab=progress')

    await router.navigate({ to: '/memos/$memoId', params: { memoId: 'm1' }, search: { from: 'home' } })
    expect(await screen.findByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/')
    await router.navigate({ to: '/memos/$memoId', params: { memoId: 'm1' }, search: { from: 'notifications' } })
    expect(await screen.findByRole('link', { name: 'Back to Notifications' })).toHaveAttribute('href', '/notifications')
    await router.navigate({ to: '/memos/$memoId', params: { memoId: 'm1' }, search: { from: 'committee:f1' } })
    expect(await screen.findByRole('link', { name: 'Back to Management Credit Committee' })).toHaveAttribute(
      'href',
      '/committees/f1',
    )
  })

  it('goes back to Search through the history, so the search is as it was', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/gone`, () =>
        HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }),
      ),
    )
    const { router } = renderRoute('/memos/gone')
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: 5000 })).toBeInTheDocument()
    await router.navigate({ to: '/memos/$memoId', params: { memoId: 'm1' }, search: { from: 'search' } })

    const back = await screen.findByRole('link', { name: 'Back to Search' })
    expect(back).toHaveAttribute('href', '/search')
    await user.click(back)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/gone')
    })
  })

  it.each([404, 403])(
    'says the same for a memo that does not exist and one the person may not see (%i)',
    async (status) => {
      server.use(
        http.get(`${API_ORIGIN}/api/v1/memos/m1`, () =>
          HttpResponse.json(
            { status, title: 'Refused' },
            { status, headers: { 'Content-Type': 'application/problem+json' } },
          ),
        ),
        ...handlers(),
      )
      const { container } = renderRoute('/memos/m1')
      expect(
        await screen.findByRole(
          'heading',
          { level: 1, name: 'This memo does not exist, or you cannot see it.' },
          { timeout: 5000 },
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Go to Inbox' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Search memos' })).toBeInTheDocument()
      await expectNoA11yViolations(container)
    },
  )

  it('shows the page’s skeleton while the memo loads', async () => {
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => new Promise<never>(() => undefined)),
    )
    renderRoute('/memos/m1')
    expect(await screen.findByRole('status', { name: 'Loading' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('on a phone, a memo returned to someone else shows rows that open each part, with Back to the memo', async () => {
    const user = userEvent.setup()
    media.phone = true
    server.use(
      ...handlers({
        ...memo,
        status: 'RETURNED',
        readingAs: 'APPROVER',
        myTask: null,
        allowedActions: [],
        counts: { notes: 5, noteRounds: 1, attachments: 3, links: 0 },
        submittedAt: '2026-11-11T09:00:00Z',
        endedAt: '2026-11-17T15:00:00Z',
      }),
    )
    const { router, container } = renderRoute('/memos/m1')

    expect(await heading()).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    const rows = screen.getByRole('navigation', { name: 'More about this memo' })
    const links = within(rows).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual([
      'Note sheet',
      'Attachments',
      'Linked memos',
      'History',
    ])
    // Each row with its summary (T17, design §4.5).
    expect(links[0]).toHaveAccessibleDescription('5 notes')
    expect(links[1]).toHaveAccessibleDescription('3 files')
    expect(links[2]).toHaveAccessibleDescription('None')
    expect(links[3]).toHaveAccessibleDescription(/^Submitted Nov 11/)
    await expectNoA11yViolations(container)

    await user.click(within(rows).getByRole('link', { name: 'Note sheet' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Note sheet' })).toBeInTheDocument()
    expect(router.state.location.search).toEqual({ tab: 'notes' })
    await user.click(screen.getByRole('link', { name: 'Back to the memo' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
  })

  it('on a phone, an ended memo keeps the tabs as pills, without History, and its next step in the bottom bar', async () => {
    media.phone = true
    server.use(
      ...handlers({
        ...memo,
        status: 'REJECTED',
        readingAs: 'INITIATOR',
        myTask: null,
        allowedActions: [],
        submittedAt: '2026-11-11T09:00:00Z',
        endedAt: '2026-11-17T15:00:00Z',
      }),
    )
    const { container } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const tabs = screen.getByRole('tablist')
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(expect.arrayContaining([expect.stringMatching(/^Overview/), expect.stringMatching(/^Note sheet/)]))
    expect(within(tabs).queryByRole('tab', { name: /^History/ })).not.toBeInTheDocument()
    // The next step is fixed at the bottom; the right column's card is not repeated.
    const bar = container.querySelector('[data-slot="decision-bar"]')!
    expect(within(bar as HTMLElement).getByRole('link', { name: 'Start a follow-up memo' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Start a follow-up memo' })).toHaveLength(1)
    await expectNoA11yViolations(container)
  })

  it('on a phone, a memo in review keeps the tabs, as pills', async () => {
    media.phone = true
    server.use(...handlers())
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Parts of the memo' })).toHaveAttribute('data-look', 'pills')
  })
})
