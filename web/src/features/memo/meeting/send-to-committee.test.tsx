import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MemoView, SendToForumRequest } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, memoPapersHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'GM/2026/0118',
  subject: 'Move the Dhaka office to the Banani building',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: { id: 'u1', name: 'Demo User' },
  route: [],
  round: 1,
  holders: [],
  readingAs: 'INITIATOR',
  sendBackTargets: [],
  allowedActions: ['SEND_TO_COMMITTEE'],
  createdAt: '2026-12-22T08:00:00Z',
  updatedAt: '2026-12-22T08:00:00Z',
  version: 2,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

function memoPage(view: MemoView, answer: () => Response = () => HttpResponse.json({}, { status: 201 })) {
  const sent: SendToForumRequest[] = []
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    memoPapersHandler([]),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
    http.get(`${API}/forums/names`, () =>
      HttpResponse.json([
        { id: 'f1', name: 'Board Risk Committee', code: 'BRC', key: 'risk' },
        { id: 'f2', name: 'Management Credit Committee', code: 'MCC', key: 'credit' },
      ]),
    ),
    http.post(`${API}/memos/m1/forum-submissions`, async ({ request }) => {
      sent.push((await request.json()) as SendToForumRequest)
      return answer()
    }),
  )
  return sent
}

const refused = (reason: string, errors?: { field: string; code: string; message: string }[]) => () =>
  HttpResponse.json(
    { title: 'Refused', status: errors ? 422 : 409, reason, ...(errors ? { errors } : {}) },
    { status: errors ? 422 : 409, headers: { 'Content-Type': 'application/problem+json' } },
  )

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Take to a meeting' }, { timeout: 10_000 }))
  const where = await screen.findByRole('dialog', { name: 'Take this memo to a meeting' })
  await user.click(within(where).getByRole('radio', { name: 'A committee' }))
  await user.click(within(where).getByRole('button', { name: 'Continue' }))
  return screen.findByRole('dialog', { name: 'Send to a committee' })
}

async function chooseMcc(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('combobox', { name: /^Committee/ }))
  await user.click(await screen.findByRole('option', { name: 'Management Credit Committee (MCC)' }))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Send to a committee (ADR-0086, board 2)', { timeout: 20_000 }, () => {
  it('sends the memo with a word to the secretary, and says so', async () => {
    const user = userEvent.setup()
    const sent = memoPage(memo)
    renderRoute('/memos/m1')
    const dialog = await openDialog(user)
    expect(dialog).toHaveTextContent('The approvals carry on.')
    await expectNoA11yViolations(dialog)

    await user.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(sent).toHaveLength(0)
    expect(within(dialog).getByRole('combobox', { name: /^Committee/ })).toBeInvalid()

    await chooseMcc(user, dialog)
    await user.type(within(dialog).getByRole('textbox', { name: /A word to the secretary/ }), ' Before the lease ends ')
    await user.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Sent to the committee.')).toBeInTheDocument()
    expect(sent).toEqual([{ forumId: 'f2', message: 'Before the lease ends', purpose: 'DISCUSSION' }])
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('keeps the dialog open with the reason beside the committee when it already has the memo', async () => {
    const user = userEvent.setup()
    memoPage(memo, refused('ALREADY_THERE'))
    renderRoute('/memos/m1')
    const dialog = await openDialog(user)
    await chooseMcc(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(await within(dialog).findByText('This committee already has the memo.')).toBeInTheDocument()
  })

  it('says a committee dissolved meanwhile cannot be chosen', async () => {
    const user = userEvent.setup()
    memoPage(memo, refused('VALIDATION', [{ field: 'forumId', code: 'unknown', message: 'Unknown' }]))
    renderRoute('/memos/m1')
    const dialog = await openDialog(user)
    await chooseMcc(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(await within(dialog).findByText('This committee cannot be chosen now. Choose another.')).toBeInTheDocument()
  })

  it('does not offer a committee where the server does not allow it', async () => {
    const user = userEvent.setup()
    memoPage({ ...memo, allowedActions: [] })
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Take to a meeting' }, { timeout: 10_000 }))
    const where = await screen.findByRole('dialog', { name: 'Take this memo to a meeting' })
    expect(within(where).getByRole('radio', { name: 'A new meeting' })).toBeChecked()
    expect(within(where).queryByRole('radio', { name: 'A committee' })).not.toBeInTheDocument()
  })
})

const turn: MemoView = {
  ...memo,
  readingAs: 'APPROVER',
  round: 1,
  route: [{ ordinal: 1, approver: { id: 'u1', name: 'Demo User' } }],
  holders: [{ id: 'u1', name: 'Demo User' }],
  myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: false },
  allowedActions: ['APPROVE', 'RETURN', 'REFER', 'FORWARD', 'ASK_COMMITTEE', 'SEND_TO_COMMITTEE'],
}

describe('Ask a committee to decide (ADR-0086, board 2)', { timeout: 20_000 }, () => {
  it('is in the approver’s menu, takes a question, and says what happens next', async () => {
    const user = userEvent.setup()
    const sent = memoPage(turn)
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'More decisions' }, { timeout: 10_000 }))
    await user.click(await screen.findByRole('menuitem', { name: /^Ask a committee to decide/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Ask a committee to decide' })
    expect(dialog).toHaveTextContent('Approved: the memo comes back to you, and you still approve it yourself.')
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
    await expectNoA11yViolations(dialog)

    await chooseMcc(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Ask the committee' }))
    const question = within(dialog).getByRole('textbox', { name: /What should it decide/ })
    expect(question).toBeInvalid()
    expect(sent).toHaveLength(0)
    await user.type(question, 'May we sign a five-year lease?')
    await user.click(within(dialog).getByRole('button', { name: 'Ask the committee' }))
    await waitFor(() => {
      expect(sent).toEqual([{ forumId: 'f2', message: 'May we sign a five-year lease?', purpose: 'DECISION' }])
    })
  })

  it('is a choice in Send to a committee for the approver, and names them to everyone else', async () => {
    const user = userEvent.setup()
    memoPage(turn)
    const { unmount } = renderRoute('/memos/m1')
    let dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('radio', { name: /^For a decision/ }))
    expect(await screen.findByRole('dialog', { name: 'Ask a committee to decide' })).toBeInTheDocument()
    unmount()

    memoPage({
      ...turn,
      myTask: null,
      allowedActions: ['SEND_TO_COMMITTEE'],
      holders: [{ id: 'u2', name: 'Demo Head' }],
    })
    renderRoute('/memos/m1')
    dialog = await openDialog(user)
    expect(within(dialog).getByRole('radio', { name: /^For a decision/ })).toHaveAttribute('aria-disabled', 'true')
    expect(dialog).toHaveTextContent('Only the approver whose turn it is can ask for this. Now that is Demo Head.')
  })

  it('is absent where the memo type names the approvers, with the reason', async () => {
    const user = userEvent.setup()
    // The type gives the whole route, or the people an author may choose from.
    for (const route of [[], turn.route]) {
      memoPage({ ...turn, route, allowedActions: ['APPROVE', 'SEND_TO_COMMITTEE'] })
      const { unmount } = renderRoute('/memos/m1')
      const dialog = await openDialog(user)
      expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
      expect(dialog).toHaveTextContent('The memo type decides who approves this memo')
      unmount()
    }
  })

  it('while the committee has it, the page says who asked, and who decides after', async () => {
    const step = { of: 3, round: 1, who: [] as { id: string; name: string }[] }
    memoPage({
      ...turn,
      myTask: null,
      holders: [],
      allowedActions: [],
      withForum: 'Management Credit Committee',
      progress: [
        {
          ...step,
          ordinal: 1,
          title: 'Management Credit Committee',
          state: 'CURRENT',
          since: '2026-12-27T08:00:00Z',
          forum: { id: 'f2', key: 'credit', name: 'Management Credit Committee', waits: true },
          askedBy: { id: 'u2', name: 'Demo Head' },
        },
        { ...step, ordinal: 2, title: 'Demo Head', who: [{ id: 'u2', name: 'Demo Head' }], state: 'UPCOMING' },
        { ...step, ordinal: 3, title: 'Demo Director', who: [{ id: 'u3', name: 'Demo Director' }], state: 'UPCOMING' },
      ],
    })
    renderRoute('/memos/m1')
    const now = await screen.findByRole('region', { name: 'Where it is now' }, { timeout: 10_000 })
    expect(now).toHaveTextContent('Waiting for the Management Credit Committee')
    expect(now).toHaveTextContent('Demo Head asked for its decision on 27 Dec. It has not been put on an agenda yet.')
    const steps = await screen.findByRole('list', { name: 'Steps of this round' })
    expect(steps).toHaveTextContent('Asked by Demo Head on 27 Dec')
    expect(within(steps).getAllByText('Decides after the committee')).toHaveLength(1)
  })
})
