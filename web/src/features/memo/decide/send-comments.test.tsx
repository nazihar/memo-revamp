import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { MemoMarksView, MemoMarkView, MemoView } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { useSession } from '@/features/auth/session'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { DecisionDialog } from './DecisionDialog'
import type { DecisionKind } from './decision-kinds'
import { MAX_SENT, sendable } from './SendComments'

/** "Send your comments too" in a decision's dialog (feature updates, item 2, board 6). */
const API = `${API_ORIGIN}/api/v1`

const memoOf = (id: string) =>
  ({
    id,
    reference: 'CR/2026/0142',
    subject: 'Term loan',
    document: { fileId: 'f1', versionId: 'v3', number: 3, name: 'proposal.docx' },
    myTask: { id: `task-${id}`, role: 'DECIDE', waiting: false, shared: false },
    sendBackTargets: [],
    allowedActions: ['APPROVE', 'RETURN', 'REJECT'],
  }) as unknown as MemoView

const mark = (id: string, over: Partial<MemoMarkView> = {}): MemoMarkView => ({
  id,
  type: 'NOTE',
  colour: 'GREEN',
  versionId: 'v3',
  version: 3,
  page: 1,
  deleted: false,
  sent: false,
  body: { point: [1, 1], text: `Words of ${id}` },
  updatedAt: '2026-12-16T08:00:00Z',
  ...over,
})

const MARKS = [
  mark('a', { body: { rects: [[1, 1, 1, 1]], quote: 'Security cover is 104%', text: 'When was this valued?' } }),
  mark('b'),
  mark('c', { page: 3, versionId: 'v2', version: 2 }),
  mark('ink', { type: 'INK', body: { strokes: [], text: 'Words on a drawing' } }),
  mark('bare', { type: 'HIGHLIGHT', body: { quote: 'Only highlighted' } }),
  mark('was-sent', { sent: true }),
]

function SignedIn({ children }: { children: ReactNode }) {
  return useSession().data ? children : null
}

/** The dialog for [kind] on memo [id], what it sent, and how the server answers. */
function open(kind: DecisionKind, id: string, marks: MemoMarkView[], answer?: () => Response) {
  const sent: { action: string; body: Record<string, unknown> }[] = []
  const memo = memoOf(id)
  server.use(
    sessionHandler(signedInSession()),
    http.get(`${API}/memos/${id}/marks`, () => HttpResponse.json<MemoMarksView>({ marks })),
    http.post(`${API}/tasks/task-${id}/:action`, async ({ request, params }) => {
      sent.push({ action: String(params.action), body: (await request.json()) as Record<string, unknown> })
      return answer?.() ?? HttpResponse.json(memo)
    }),
  )
  const show = () =>
    renderWithProviders(
      <ToastProvider>
        <StepUpProvider>
          <SignedIn>
            <DecisionDialog memo={memo} kind={kind} onClose={vi.fn()} onDone={vi.fn()} />
          </SignedIn>
        </StepUpProvider>
      </ToastProvider>,
    )
  return { sent, show, ...show() }
}

const list = () => screen.findByRole('region', { name: /^Send your comments too/ })

describe('Send your comments too (board 6)', () => {
  it('lists the comments that can be sent, ticks none, says who will see them, and sends only those ticked', async () => {
    const user = userEvent.setup()
    const { sent, baseElement } = open('approve', 'm1', MARKS)
    const part = await list()
    expect(within(part).getByRole('heading')).toHaveTextContent('Send your comments too (0 of 3)')
    const boxes = within(part).getAllByRole('checkbox')
    expect(boxes).toHaveLength(3)
    for (const box of boxes) expect(box).not.toBeChecked()
    expect(
      within(part)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'Page 1“Security cover is 104%”When was this valued?',
      'Page 1Words of b',
      'Page 3 · Version 2Words of c',
    ])
    expect(part).toHaveTextContent(
      'Everyone who can open the memo will see the comments you tick. They become part of its permanent record. Your other marks and drawings stay private.',
    )
    await expectNoA11yViolations(baseElement)

    await user.click(within(part).getByRole('checkbox', { name: /When was this valued/ }))
    expect(within(part).getByRole('heading')).toHaveTextContent('Send your comments too (1 of 3)')
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({ action: 'approve', body: { commentIds: ['a'] } })
  }, 20_000)

  it('sends nothing of the comments when none is ticked', async () => {
    const user = userEvent.setup()
    const { sent } = open('approve', 'm2', MARKS)
    await list()
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]?.body).not.toHaveProperty('commentIds')
  }, 20_000)

  it('ticks and unticks them all', async () => {
    const user = userEvent.setup()
    open('reject', 'm3', MARKS)
    const part = await list()
    await user.click(within(part).getByRole('button', { name: 'Tick all' }))
    for (const box of within(part).getAllByRole('checkbox')) expect(box).toBeChecked()
    await user.click(within(part).getByRole('button', { name: 'Untick all' }))
    for (const box of within(part).getAllByRole('checkbox')) expect(box).not.toBeChecked()
  }, 20_000)

  it('keeps the ticks with the words when the dialog closes, and drops one whose mark is gone', async () => {
    const user = userEvent.setup()
    const marks = [...MARKS]
    const { show, unmount } = open('return', 'm4', marks)
    const part = await list()
    await user.click(within(part).getByRole('button', { name: 'Tick all' }))
    unmount()
    marks.splice(1, 1)
    show()
    expect(within(await list()).getByRole('heading')).toHaveTextContent('Send your comments too (2 of 2)')
  }, 20_000)

  it('says why the server refused a comment, and keeps the dialog as it was', async () => {
    const user = userEvent.setup()
    open('approve', 'm5', MARKS, () =>
      HttpResponse.json(
        {
          type: 'https://memo.example/problems/validation',
          status: 422,
          title: 'Not valid',
          errors: [{ field: 'commentIds[0]', code: 'NOT_SENDABLE', message: 'This comment can no longer be sent.' }],
        },
        { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )
    const part = await list()
    await user.click(within(part).getByRole('checkbox', { name: /Words of b/ }))
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This comment can no longer be sent.')
    expect(within(part).getByRole('checkbox', { name: /Words of b/ })).toBeChecked()
  }, 20_000)

  it('is not there without a comment to send, nor in the other decisions', async () => {
    const first = open('approve', 'm6', [mark('ink', { type: 'INK' })])
    await screen.findByRole('dialog')
    expect(screen.queryByText(/^Send your comments too/)).not.toBeInTheDocument()
    first.unmount()
    open('answer', 'm7', MARKS)
    await screen.findByRole('dialog')
    expect(screen.queryByText(/^Send your comments too/)).not.toBeInTheDocument()
  }, 20_000)

  it('ticks at most what one decision takes', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: MAX_SENT + 2 }, (_, i) => mark(`k${String(i).padStart(3, '0')}`))
    expect(sendable(many)).toHaveLength(MAX_SENT + 2)
    open('approve', 'm8', many)
    const part = await list()
    await user.click(within(part).getByRole('button', { name: 'Tick all' }))
    expect(within(part).getByRole('heading')).toHaveTextContent('(50 of 52)')
    expect(part).toHaveTextContent('At most 50 can be sent at a time.')
  }, 20_000)
})
