// Next task (redesign E05 T13, design §8): the queue position in the header with J and K, "Open my next task after
// this" in the dialogs that leave the task, the toasts, the last task, the remembered choice, and a memo opened from
// elsewhere. My tasks answers from MSW: the queue is E04's `useMyTasksQueue` over the list's own query.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { HistoryRound, InboxItem, InboxPage, MemoView } from '@/api/generated/types.gen'
import { queueState, type TaskQueue } from '@/features/inbox/queue'
import { PREFERENCE_KEYS } from '@/lib/preferences'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

const SUBJECTS: Record<string, string> = {
  m1: 'Working capital line for Karim Textiles',
  m2: 'Credit Risk unit budget, FY2027',
  m3: 'Branch refit in Sylhet',
  m4: 'Restricted memo',
}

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
    subject: SUBJECTS[id] ?? id,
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
    memo: { id, reference: `CR/2026/014${n}`, subject: SUBJECTS[id] ?? id, restricted: false },
    round: 1,
    shared: false,
    action: 'APPROVE',
    watching: false,
    unread: false,
    ...over,
  }
}

const QUEUE: TaskQueue = { sort: 'due', types: [] }

const history: HistoryRound[] = [{ round: 1, current: true, reminders: [], actions: [] }]

/** The memo pages' reads, My tasks with [rows], and the decisions (each answering the memo without the task). */
function handlers(rows: InboxItem[], decided: string[] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: false }),
    http.post(`${API}/inbox/tasks/query`, () => HttpResponse.json<InboxPage>({ items: rows, total: rows.length })),
    http.get(`${API}/memo-types`, () => HttpResponse.json([])),
    http.get(`${API}/memos/:id`, ({ params }) => HttpResponse.json<MemoView>(memo(String(params.id)))),
    http.get(`${API}/memos/:id/history`, () => HttpResponse.json<HistoryRound[]>(history)),
    http.get(`${API}/memos/:id/notes`, () => HttpResponse.json({ entries: [], canWrite: true })),
    http.get(`${API}/memos/:id/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/:id/attachments`, () => HttpResponse.json([])),
    http.get(`${API}/memos/:id/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: 4 }),
    ),
    http.get(`${API}/memos/:id/shares`, () => HttpResponse.json([])),
    http.post(`${API}/tasks/:taskId/:action`, ({ params }) => {
      const taskId = String(params.taskId)
      decided.push(`${taskId} ${String(params.action)}`)
      return HttpResponse.json<MemoView>(memo(`m${taskId.slice(1)}`, { version: 5, myTask: null }))
    }),
  ]
}

/** Opens /memos/[id] as a My tasks row's link does: the queue in history state, never in the address. */
async function openFromMyTasks(id: string, queue: TaskQueue | null = QUEUE, path = `/memos/${id}`) {
  const page = renderRoute(path)
  if (queue) page.router.history.replace(path, queueState(queue))
  await screen.findByRole('heading', { level: 1, name: SUBJECTS[id] })
  return page
}

const THREE = [row('m1'), row('m2'), row('m3')]

/** A toast's words: "[verb] CR/2026/0141." (the reference isolated for the reading direction), then [rest]. */
function said(verb: string, rest?: string): (name: string) => boolean {
  const words = `${verb} CR/2026/0141.${rest ? ` ${rest}` : ''}`
  // The isolation marks around the reference (first strong isolate, pop directional isolate) are not words.
  const marks = [String.fromCodePoint(0x2068), String.fromCodePoint(0x2069)]
  return (name) => marks.reduce((text, mark) => text.replaceAll(mark, ''), name) === words
}

describe('next task (redesign E05 T13)', () => {
  it('says "1 of 3 waiting for you" with previous and next; J opens task 2 and K does nothing on the first', async () => {
    const user = userEvent.setup()
    server.use(...handlers(THREE))
    const { router, container } = await openFromMyTasks('m1')

    const nav = await screen.findByRole('navigation', { name: 'Your tasks' })
    expect(nav).toHaveTextContent('1 of 3 waiting for you')
    expect(within(nav).getByRole('button', { name: 'No previous task: this is the first' })).toBeDisabled()
    const next = within(nav).getByRole('link', { name: 'Next task: Credit Risk unit budget, FY2027' })
    expect(next).toHaveAttribute('href', '/memos/m2')
    expect(next).toHaveAttribute('aria-keyshortcuts', 'J')
    await expectNoA11yViolations(container)

    await user.keyboard('k')
    expect(router.state.location.pathname).toBe('/memos/m1')
    await user.keyboard('j')
    expect(await screen.findByRole('heading', { level: 1, name: SUBJECTS.m2 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/memos/m2')
    // The queue travels in history state: nothing of it in the address.
    expect(router.state.location.search).toEqual({})
    expect(router.state.location.hash).toBe('')
    expect(await screen.findByRole('navigation', { name: 'Your tasks' })).toHaveTextContent('2 of 3 waiting for you')

    await user.keyboard('k')
    expect(await screen.findByRole('heading', { level: 1, name: SUBJECTS.m1 })).toBeInTheDocument()
  })

  it('skips restricted and blocked tasks, and ignores J and K with a modifier, in a field and under a modal', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([
        row('m1'),
        row('m4', { memo: { id: 'm4', restricted: true } }),
        row('m5', { blocked: 'NO_CLEARANCE' }),
        row('m2'),
      ]),
    )
    const { router } = await openFromMyTasks('m1')
    const nav = await screen.findByRole('navigation', { name: 'Your tasks' })
    expect(nav).toHaveTextContent('1 of 4 waiting for you')
    expect(within(nav).getByRole('link', { name: `Next task: ${SUBJECTS.m2}` })).toHaveAttribute('href', '/memos/m2')

    await user.keyboard('{Control>}j{/Control}')
    await user.keyboard('{Shift>}J{/Shift}')
    expect(router.state.location.pathname).toBe('/memos/m1')

    // In the Approve dialog: its remark is a field, and the dialog is a modal.
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('dialog')
    await user.keyboard('j')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Open my next task after this' }))
    await user.keyboard('j')
    expect(router.state.location.pathname).toBe('/memos/m1')
  })

  it('after Approve with the box ticked, opens the next actionable task with the toast', async () => {
    const user = userEvent.setup()
    const decided: string[] = []
    server.use(...handlers(THREE, decided))
    const { router, container } = await openFromMyTasks('m1')
    await screen.findByRole('navigation', { name: 'Your tasks' })

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('dialog')
    const box = within(dialog).getByRole('checkbox', { name: 'Open my next task after this' })
    expect(box).toBeChecked()
    expect(box).toHaveAccessibleDescription('Next: Credit Risk unit budget, FY2027 (2 of 3 waiting for you)')
    await expectNoA11yViolations(container.ownerDocument.body)
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    expect(await screen.findByRole('heading', { level: 1, name: SUBJECTS.m2 })).toBeInTheDocument()
    expect(decided).toEqual(['k1 approve'])
    expect(router.state.location.pathname).toBe('/memos/m2')
    const region = screen.getByRole('status', { name: 'Messages' })
    expect(
      await within(region).findByRole('group', {
        name: said('Approved', 'Opening your next task: Credit Risk unit budget, FY2027.'),
      }),
    ).toBeInTheDocument()
    // The page's own sentence, not a "Done." too.
    expect(within(region).queryByRole('group', { name: 'Done.' })).toBeNull()
  })

  it('opens the next task after each decision that leaves it, and offers no box on one that does not', async () => {
    const user = userEvent.setup()
    server.use(...handlers(THREE))
    await openFromMyTasks('m1')
    await screen.findByRole('navigation', { name: 'Your tasks' })

    // Delegate keeps the task: no box. It is in the Your decision card's More decisions (T11).
    await user.click(screen.getByRole('button', { name: 'More decisions' }))
    await user.click(await screen.findByRole('menuitem', { name: /^Delegate/ }))
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('checkbox', { name: 'Open my next task after this' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    // Reject leaves it: the box, then the next task.
    await user.click(screen.getByRole('button', { name: 'Reject' }))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('checkbox', { name: 'Open my next task after this' })).toBeChecked()
    await user.type(within(dialog).getByRole('textbox', { name: /Remark/ }), 'Outside our appetite.')
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    expect(await screen.findByRole('heading', { level: 1, name: SUBJECTS.m2 })).toBeInTheDocument()
    expect(
      await screen.findByRole('group', {
        name: said('Rejected', 'Opening your next task: Credit Risk unit budget, FY2027.'),
      }),
    ).toBeInTheDocument()
  })

  it('after the last task says My tasks is clear and opens the Inbox', async () => {
    const user = userEvent.setup()
    server.use(...handlers([row('m1')]))
    const { router } = await openFromMyTasks('m1')
    const nav = await screen.findByRole('navigation', { name: 'Your tasks' })
    expect(nav).toHaveTextContent('1 of 1 waiting for you')
    expect(within(nav).getByRole('button', { name: 'No next task: this is the last' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('checkbox', { name: 'Open my next task after this' })).toHaveAccessibleDescription(
      'This is the last memo waiting for you.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/inbox')
    })
    expect(
      await screen.findByRole('group', {
        name: said('Approved', 'That was the last one: nothing else waits for you.'),
      }),
    ).toBeInTheDocument()
  })

  it('unticked, stays with "Open next task" and "Back to Memos", and the choice is remembered on the next memo', async () => {
    const user = userEvent.setup()
    server.use(...handlers(THREE))
    const { router } = await openFromMyTasks('m1')
    await screen.findByRole('navigation', { name: 'Your tasks' })

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Open my next task after this' }))
    expect(localStorage.getItem(PREFERENCE_KEYS.nextTask)).toBe('off')
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    const toast = await screen.findByRole('group', { name: said('Approved') })
    expect(router.state.location.pathname).toBe('/memos/m1')
    expect(within(toast).getByRole('button', { name: 'Back to Memos' })).toBeInTheDocument()
    await user.click(within(toast).getByRole('button', { name: 'Open next task' }))
    expect(await screen.findByRole('heading', { level: 1, name: SUBJECTS.m2 })).toBeInTheDocument()

    // The next memo remembers the choice; ticking it again forgets the "off".
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    dialog = await screen.findByRole('dialog')
    const box = within(dialog).getByRole('checkbox', { name: 'Open my next task after this' })
    expect(box).not.toBeChecked()
    await user.click(box)
    expect(localStorage.getItem(PREFERENCE_KEYS.nextTask)).toBeNull()
  })

  it('opened from search: no position and no box, and after a decision back to the search', async () => {
    const user = userEvent.setup()
    server.use(...handlers(THREE))
    const { router } = await openFromMyTasks('m1', null, '/memos/m1?from=search')

    expect(screen.queryByRole('navigation', { name: 'Your tasks' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('checkbox', { name: 'Open my next task after this' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    // No earlier page in this history: Search's own page.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/search')
    })
    expect(await screen.findByRole('group', { name: 'Done.' })).toBeInTheDocument()
  })
  // Each renders the whole shell and several memo pages: room for a busy machine.
}, 20_000)
