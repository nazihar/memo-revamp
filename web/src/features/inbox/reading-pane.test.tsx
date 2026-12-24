// My tasks' reading pane (redesign E04 T13, design §7): the switch at 1400 px and wider, remembered; the 380 px list
// with J, K, ↓, ↑ and Enter; the 300 ms rest before a memo is read; the pane from E05's parts; the next task after a
// decision and "Nothing else waits for you."; `task=` in the address. My tasks and the memos answer from MSW.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryRound, InboxItem, InboxPage, MemoView } from '@/api/generated/types.gen'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const API = `${API_ORIGIN}/api/v1`

const SUBJECTS = {
  m1: 'Working capital line for Karim Textiles',
  m2: 'Credit Risk unit budget, FY2027',
  m3: 'Branch refit in Sylhet',
}
const subjectOf = (id: string) => (SUBJECTS as Record<string, string | undefined>)[id] ?? id

function memo(id: string, over: Partial<MemoView> = {}): MemoView {
  const n = id.slice(1)
  return {
    origin: 'NATIVE',
    canCopy: false,
    followsUp: [],
    interestDetails: [],
    counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
    progress: [],
    id,
    reference: `CR/2026/014${n}`,
    subject: subjectOf(id),
    type: { id: 't1', name: 'Credit proposal' },
    classification: { id: 'c1', rank: 0, name: 'Internal' },
    status: 'IN_REVIEW',
    initiator: { id: 'u1', name: 'Alice Author' },
    route: [{ ordinal: 1, approver: { id: 'u2', name: 'Bob Approver' } }],
    round: 1,
    holders: [{ id: 'u2', name: 'Bob Approver' }],
    myTask: { id: `k${n}`, role: 'DECIDE', waiting: false, shared: false },
    sendBackTargets: [],
    allowedActions: ['APPROVE', 'RETURN', 'REJECT', 'DELEGATE'],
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
    ...over,
  }
}

function row(id: string, over: Partial<InboxItem> = {}): InboxItem {
  const n = id.slice(1)
  return {
    taskId: `k${n}`,
    assignedAt: '2026-11-10T09:00:00Z',
    kind: 'DECIDE',
    memo: { id, reference: `CR/2026/014${n}`, subject: subjectOf(id), restricted: false },
    round: 1,
    shared: false,
    action: 'APPROVE',
    watching: false,
    unread: false,
    from: { id: 'u1', name: 'Alice Author' },
    ...over,
  }
}

const THREE = [
  row('m1'),
  row('m2', { unread: true, dueAt: new Date(Date.now() - 2 * 86_400_000).toISOString() }),
  row('m3'),
]

/**
 * My tasks with [rows] (less the ones decided), the memo pages' reads (each memo read is kept in [reads]), and the
 * decisions (each answering the memo without the task).
 */
function handlers(rows: InboxItem[], reads: string[] = [], decided: string[] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: false }),
    http.post(`${API}/inbox/tasks/query`, () => {
      const items = rows.filter((r) => !decided.includes(r.taskId))
      return HttpResponse.json<InboxPage>({ items, total: items.length })
    }),
    http.get(`${API}/memo-types`, () => HttpResponse.json([])),
    http.get(`${API}/memos/:id`, ({ params }) => {
      reads.push(String(params.id))
      return HttpResponse.json<MemoView>(memo(String(params.id)))
    }),
    http.get(`${API}/memos/:id/history`, () =>
      HttpResponse.json<HistoryRound[]>([{ round: 1, current: true, reminders: [], actions: [] }]),
    ),
    http.get(`${API}/memos/:id/notes`, () => HttpResponse.json({ entries: [], canWrite: true })),
    http.get(`${API}/memos/:id/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/:id/attachments`, () => HttpResponse.json([])),
    http.post(`${API}/tasks/:taskId/:action`, ({ params }) => {
      const taskId = String(params.taskId)
      decided.push(taskId)
      return HttpResponse.json<MemoView>(memo(`m${taskId.slice(1)}`, { version: 5, myTask: null }))
    }),
  ]
}

/** The list, once its rows have come. */
async function list() {
  const rows = await screen.findByRole('list', { name: 'Waiting for you' })
  await within(rows).findAllByRole('button')
  return rows
}
const pane = () => screen.getByRole('region', { name: 'Selected memo' })
const current = (within: HTMLElement) => within.querySelector('[aria-current="true"]')

beforeEach(() => {
  media.wide = true
  // jsdom lays nothing out, so it has no scrolling either.
  Element.prototype.scrollIntoView = vi.fn()
})

describe('the reading pane (redesign E04 T13)', () => {
  it('is offered at 1400 px and wider, off by default and remembered; narrower windows have no switch', async () => {
    const user = userEvent.setup()
    server.use(...handlers(THREE))
    const first = renderRoute('/inbox')
    const toggle = await screen.findByRole('switch', { name: 'Reading pane' }, { timeout: 10_000 })
    expect(toggle).not.toBeChecked()
    expect(await screen.findByRole('table', { name: 'Waiting for you' })).toBeInTheDocument()

    await user.click(toggle)
    expect(localStorage.getItem(PREFERENCE_KEYS.readingPane)).toBe('on')
    expect(await list()).toBeInTheDocument()
    expect(pane()).toBeInTheDocument()
    first.unmount()

    // A narrower window opens memos as pages, whatever the switch says.
    media.wide = false
    renderRoute('/inbox')
    expect(await screen.findByRole('table', { name: 'Waiting for you' })).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Reading pane' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Selected memo' })).toBeNull()
  })

  it('shows the first task with its decision; J and K move, the memo is read only once the selection rests', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PREFERENCE_KEYS.readingPane, 'on')
    const reads: string[] = []
    server.use(...handlers(THREE, reads))
    const { router, container } = renderRoute('/inbox')

    const rows = await list()
    expect(current(rows)).toHaveTextContent(SUBJECTS.m1)
    // The unread dot's words, the short due and "{ref} · {action} · from {name}".
    expect(within(rows).getByText('Unread:')).toBeInTheDocument()
    expect(within(rows).getAllByText('Overdue 2d')).toHaveLength(1)
    expect(within(rows).getAllByText(/CR\/2026\/0141.* · Approve · from Alice Author$/)).toHaveLength(1)
    expect(screen.getByText('3 left · J K to move')).toBeInTheDocument()

    expect(await within(pane()).findByRole('heading', { name: SUBJECTS.m1 })).toBeInTheDocument()
    expect(within(pane()).getByText('1 of 3')).toBeInTheDocument()
    expect(within(pane()).getByRole('toolbar', { name: 'Your decision' })).toBeInTheDocument()
    expect(await within(pane()).findByText(/First time you open it\./)).toBeInTheDocument()
    expect(within(pane()).getByRole('link', { name: 'Open the full page' })).toHaveAttribute(
      'href',
      '/memos/m1?from=tasks',
    )
    await expectNoA11yViolations(container)

    // Two quick moves: the selection follows at once, but only the memo it rests on is read.
    await user.keyboard('jj')
    expect(current(rows)).toHaveTextContent(SUBJECTS.m3)
    expect(await within(pane()).findByRole('heading', { name: SUBJECTS.m3 })).toBeInTheDocument()
    expect(reads).not.toContain('m2')
    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ task: 'k3' })
    })
    await user.keyboard('k')
    expect(current(rows)).toHaveTextContent(SUBJECTS.m2)

    // Not while typing in a field.
    await user.type(screen.getByRole('searchbox', { name: 'Search what waits for you' }), 'j')
    expect(current(rows)).toHaveTextContent(SUBJECTS.m2)
  })

  it('↓ and ↑ move in the list, Enter opens the full page', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PREFERENCE_KEYS.readingPane, 'on')
    server.use(...handlers(THREE))
    const { router } = renderRoute('/inbox')
    const rows = await list()
    const [firstRow] = within(rows).getAllByRole('button')
    if (firstRow) await user.click(firstRow)
    await user.keyboard('{ArrowDown}')
    expect(current(rows)).toHaveTextContent(SUBJECTS.m2)
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m2')
    })
  })

  it('after a decision opens the next task in the pane, and after the last says My tasks is clear', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PREFERENCE_KEYS.readingPane, 'on')
    server.use(...handlers([row('m1'), row('m2')]))
    renderRoute('/inbox')
    await list()

    for (const [id, next] of [
      ['m1', 'm2'],
      ['m2', undefined],
    ] as const) {
      await within(pane()).findByRole('heading', { name: SUBJECTS[id] })
      await user.click(within(pane()).getByRole('button', { name: 'Approve' }))
      const dialog = await screen.findByRole('dialog')
      // The pane opens the next task itself: no box in its dialogs.
      expect(within(dialog).queryByRole('checkbox', { name: 'Open my next task after this' })).toBeNull()
      await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
      if (next) expect(await within(pane()).findByRole('heading', { name: SUBJECTS[next] })).toBeInTheDocument()
    }
    expect(await within(pane()).findByRole('status')).toHaveTextContent(
      'Nothing else waits for you.New tasks show here as they reach you.',
    )
    expect(screen.getAllByText('Done.').length).toBeGreaterThan(0)
  })

  it('keeps the selected task on a reload (task= in the address)', async () => {
    localStorage.setItem(PREFERENCE_KEYS.readingPane, 'on')
    server.use(...handlers(THREE))
    renderRoute('/inbox?task=k2')
    const rows = await list()
    expect(current(rows)).toHaveTextContent(SUBJECTS.m2)
    expect(await within(pane()).findByRole('heading', { name: SUBJECTS.m2 })).toBeInTheDocument()
    expect(within(pane()).getByText('2 of 3')).toBeInTheDocument()
  })
})
