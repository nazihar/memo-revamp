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
        { id: 'f1', name: 'Board Risk Committee', code: 'BRC' },
        { id: 'f2', name: 'Management Credit Committee', code: 'MCC' },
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
    expect(sent).toEqual([{ forumId: 'f2', message: 'Before the lease ends' }])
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
