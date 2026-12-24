import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  AttachmentView,
  HistoryRound,
  MemoView,
  StampView,
  StepProgressView,
  SubmissionResponse,
} from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import type { NextTaskOffer } from '../next/useNextTask'
import { DecisionBar } from '../index'
import { RouteProgress } from './RouteProgress'
import { sinceReturn } from './steps'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession().user?.id ?? ''

/** A day from now, so the due badge is not overdue; and two days ago, so it is. */
const DAY = 86_400_000
const inTwoWeeks = new Date(Date.now() + 14 * DAY).toISOString()
const twoDaysAgo = new Date(Date.now() - 2 * DAY).toISOString()

const step = (
  s: Partial<StepProgressView> & Pick<StepProgressView, 'ordinal' | 'title' | 'state'>,
): StepProgressView => ({
  of: 5,
  round: 2,
  who: [],
  ...s,
})

/** Design §6's example: a credit proposal at the head of credit, step 3 of 5, after two recommendations. */
const progress: StepProgressView[] = [
  step({
    ordinal: 1,
    title: 'Head of Corporate Banking',
    who: [{ id: 'u5', name: 'Mahmud Karim' }],
    state: 'DONE',
    outcome: 'RECOMMENDED',
    actedBy: { id: 'u5', name: 'Mahmud Karim' },
    actedAt: '2026-11-15T10:22:00Z',
  }),
  step({
    ordinal: 2,
    title: 'Credit risk analysts · any one',
    who: [
      { id: 'u6', name: 'Sadia Islam' },
      { id: 'u7', name: 'Imran Hossain' },
    ],
    mode: 'ANY',
    state: 'DONE',
    outcome: 'RECOMMENDED',
    actedBy: { id: 'u6', name: 'Sadia Islam' },
    actedAt: '2026-11-16T13:58:00Z',
  }),
  step({
    ordinal: 3,
    title: 'Head of Credit',
    who: [{ id: ME, name: 'Nadia Karim' }],
    state: 'CURRENT',
    since: '2026-11-16T13:58:00Z',
    dueAt: twoDaysAgo,
  }),
  step({
    ordinal: 4,
    title: 'Management Credit Committee',
    state: 'UPCOMING',
    forum: { id: 'f1', key: 'mcc', name: 'Management Credit Committee', waits: true },
  }),
  step({ ordinal: 5, title: 'Managing Director', state: 'UPCOMING' }),
]

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress,
  id: 'm1',
  reference: 'CR/2026/0142',
  subject: 'Credit line renewal for Meghna Agro',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  readingAs: 'APPROVER',
  initiator: { id: 'u1', name: 'Tanvir Ahmed' },
  document: {
    fileId: 'f1',
    fileVersion: 3,
    versionId: 'v3',
    number: 3,
    name: 'proposal.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-11-12T08:00:00Z',
  },
  route: [],
  round: 2,
  holders: [{ id: ME, name: 'Nadia Karim' }],
  myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: false, stepName: 'Head of Credit review' },
  dueAt: twoDaysAgo,
  sendBackTargets: [{ stepId: 's1', name: 'Head of Corporate Banking', holder: { id: 'u5', name: 'Mahmud Karim' } }],
  allowedActions: ['APPROVE', 'RETURN', 'REJECT', 'SEND_BACK', 'FORWARD', 'RECUSE'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-16T13:58:00Z',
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

const paper: SubmissionResponse = {
  id: 's9',
  forumId: 'f1',
  forumName: 'Management Credit Committee',
  subjectType: 'memo',
  subjectId: 'm1',
  waits: true,
  purpose: 'DECISION',
  status: 'ACCEPTED',
  meetingId: 'mt1',
  meetingDate: '2026-11-18',
  submittedBy: { id: 'u1', name: 'Tanvir Ahmed' },
  submittedAt: '2026-11-16T09:00:00Z',
  version: 1,
}

function handlers(
  view: MemoView = memo,
  extra: { history?: HistoryRound[]; attachments?: AttachmentView[]; stamps?: StampView[] } = {},
) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: false }),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(extra.history ?? [])),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json<StampView[]>(extra.stamps ?? [])),
    http.get(`${API}/memos/m1/attachments`, () => HttpResponse.json<AttachmentView[]>(extra.attachments ?? [])),
    http.get(`${API}/memos/m1/forum-submissions`, () => HttpResponse.json<SubmissionResponse[]>([paper])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
    http.post(`${API}/memos/m1/visits`, () => HttpResponse.json({})),
  ]
}

const heading = () => screen.findByRole('heading', { level: 1, name: 'Credit line renewal for Meghna Agro' })

function region(name: string) {
  return screen.getByRole('region', { name })
}

describe('Your decision (redesign E05 T11, design §6)', () => {
  it('shows the step, the due badge, Approve, Return and Reject, and only the allowed hand-ons in More decisions', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()

    const card = region('Your decision')
    expect(within(card).getByText('Head of Credit review · step 3 of 5')).toBeInTheDocument()
    expect(within(card).getByText('Overdue 2 days')).toHaveClass('bg-status-danger-bg')
    const bar = within(card).getByRole('toolbar', { name: 'Your decision' })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent || b.getAttribute('aria-label')),
    ).toEqual(['Approve', 'Return', 'Reject', 'More decisions'])
    await expectNoA11yViolations(container)

    // The arrow keys move between the toolbar's buttons.
    within(bar).getByRole('button', { name: 'Approve' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(within(bar).getByRole('button', { name: 'Return' })).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(within(bar).getByRole('button', { name: 'More decisions' })).toHaveFocus()

    await user.click(within(bar).getByRole('button', { name: 'More decisions' }))
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'Send back To an earlier approver in this round',
      'Forward Hand the decision to someone else',
      'Declare an interest You can no longer approve this memo',
    ])
    await user.click(screen.getByRole('menuitem', { name: /^Declare an interest/ }))
    expect(await screen.findByRole('dialog', { name: /^Stand aside from/ })).toBeInTheDocument()
  }, 20_000)

  it('says why a blocked task waits and who has claimed a shared one', async () => {
    server.use(
      ...handlers({
        ...memo,
        myTask: { ...memo.myTask!, shared: true, claimedBy: { id: 'u7', name: 'Imran Hossain' }, blocked: 'INACTIVE' },
        allowedActions: ['APPROVE'],
      }),
    )
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    // In review the task's state is in the banner above the tabs (the `Memo` board).
    const banner = region('Waiting for your decision')
    expect(within(banner).getByText(/its holder cannot sign in at the moment/)).toBeInTheDocument()
    expect(within(banner).getByText('Claimed by Imran Hossain')).toBeInTheDocument()
    const card = region('Your decision')
    expect(within(card).queryByRole('button', { name: 'More decisions' })).not.toBeInTheDocument()
  })

  it('a copy sees no task card, whatever the memo allows', async () => {
    server.use(...handlers({ ...memo, readingAs: 'COPY' }))
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your decision' })).not.toBeInTheDocument()
    expect(screen.queryByRole('toolbar', { name: 'Your decision' })).not.toBeInTheDocument()
  })

  it('on a phone, the decisions are in the bottom bar: Return and Approve, Reject in More decisions', async () => {
    const user = userEvent.setup()
    media.phone = true
    server.use(...handlers())
    const { container } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()

    // The banner says what is asked; the decisions are in the bar, with what they do next above them (the `Memo` board).
    const banner = region('Waiting for your decision')
    expect(within(banner).getByText(/^Head of Credit review · step 3 of 5/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your decision' })).not.toBeInTheDocument()
    const bar = screen.getByRole('toolbar', { name: 'Your decision' })
    expect(bar.closest('[data-slot="decision-bar"]')).toHaveClass('fixed')
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent || b.getAttribute('aria-label')),
    ).toEqual(['More decisions', 'Return', 'Approve'])
    await expectNoA11yViolations(container)

    await user.click(within(bar).getByRole('button', { name: 'More decisions' }))
    const sheet = await screen.findByRole('dialog', { name: 'More decisions' })
    expect(within(sheet).getByRole('button', { name: 'Reject Ends the memo' })).toBeInTheDocument()
  }, 20_000)
})

describe('DecisionBar outside the memo page (E04 T13, design §8.1)', () => {
  const offer: NextTaskOffer = { on: true, onChange: () => undefined, target: null }

  it('a decision calls onDecided with the task, the memo and the decision; hideNextTask hides the box', async () => {
    const user = userEvent.setup()
    const after: MemoView = { ...memo, version: 5, myTask: null, allowedActions: [] }
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>([])),
      http.post(`${API}/tasks/k1/return`, () => HttpResponse.json<MemoView>(after)),
    )
    const onDecided = vi.fn()
    const { container } = renderWithProviders(
      <ToastProvider>
        <StepUpProvider>
          <DecisionBar view={memo} onDecided={onDecided} nextTask={offer} hideNextTask />
        </StepUpProvider>
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Return' }))
    const dialog = await screen.findByRole('dialog', { name: /^Return .*CR\/2026\/0142.* to its author\?$/ })
    expect(within(dialog).queryByRole('checkbox', { name: /next task/ })).not.toBeInTheDocument()
    await user.type(await within(dialog).findByRole('textbox', { name: 'Remark' }), 'Add the valuation.')
    await user.click(within(dialog).getByRole('button', { name: 'Return' }))
    await waitFor(() => {
      expect(onDecided).toHaveBeenCalledWith('k1', after, 'return')
    })
    await expectNoA11yViolations(container)
  }, 20_000)

  it('on the memo page, a decision that leaves the task offers the next task (T13)', async () => {
    const user = userEvent.setup()
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/memos/m1/history`, () => HttpResponse.json([])),
    )
    renderWithProviders(
      <ToastProvider>
        <StepUpProvider>
          <DecisionBar view={memo} nextTask={offer} />
        </StepUpProvider>
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Return' }))
    const dialog = await screen.findByRole('dialog', { name: /^Return / })
    expect(within(dialog).getByRole('checkbox', { name: 'Open my next task after this' })).toBeChecked()
    expect(within(dialog).getByText('This is the last memo waiting for you.')).toBeInTheDocument()
  }, 20_000)

  it('draws nothing when the reader has no task', () => {
    renderWithProviders(<DecisionBar view={{ ...memo, myTask: null }} />)
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
  })
})

describe('Your opinion and Your answer', () => {
  it('offers Give your opinion and says a question waits', async () => {
    server.use(
      ...handlers({
        ...memo,
        myTask: { id: 'k1', role: 'OPINION', waiting: true, shared: false },
        allowedActions: ['OPINION'],
      }),
    )
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const card = region('Your opinion')
    expect(within(card).getByText('Your opinion is asked for')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Give your opinion' })).toBeInTheDocument()
  })
})

describe('your memo in review (the Sent board)', () => {
  const initiator: MemoView = {
    ...memo,
    readingAs: 'INITIATOR',
    myTask: null,
    holders: [{ id: 'u8', name: 'Farhana Rahman' }],
    progress: progress.map((s) => (s.ordinal === 3 ? { ...s, who: [{ id: 'u8', name: 'Farhana Rahman' }] } : s)),
  }
  const resubmitted: HistoryRound[] = [
    {
      round: 2,
      current: true,
      reminders: [],
      actions: [
        {
          seq: 5,
          kind: 'RESUBMIT',
          actor: { id: 'u1', name: 'Tanvir Ahmed' },
          remark: 'Valuation attached.',
          documentNumber: 3,
          occurredAt: '2026-11-14T09:00:00Z',
          to: [],
          details: {},
        },
        {
          seq: 6,
          kind: 'RECOMMEND',
          actor: { id: 'u5', name: 'Mahmud Karim' },
          remark: 'Collateral is adequate.',
          documentNumber: 3,
          occurredAt: '2026-11-15T10:22:00Z',
          to: [],
          details: {},
        },
      ],
    },
  ]

  it('says where it is, draws the round as a timeline, and offers Recall while nobody has acted', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...initiator, allowedActions: ['RECALL', 'WITHDRAW'] }, { history: resubmitted }))
    const { container } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const where = region('Where it is now')
    expect(within(where).getByText('With Farhana Rahman, Head of Credit')).toBeInTheDocument()
    expect(within(where).getByText(/^Step 3 of 5 · has it since /)).toBeInTheDocument()
    expect(within(where).getByRole('button', { name: 'Recall to change it' })).toBeInTheDocument()
    // No waiting card and no Watch: the initiator follows their own memo already.
    expect(screen.queryByRole('region', { name: 'Waiting for approval' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Watch/ })).not.toBeInTheDocument()

    const steps = await screen.findByRole('list', { name: 'Steps of this round' })
    expect(await within(steps).findByText('Tanvir Ahmed resubmitted it')).toBeInTheDocument()
    expect(within(steps).getByText('Valuation attached.')).toBeInTheDocument()
    expect(within(steps).getByText('Collateral is adequate.')).toBeInTheDocument()
    expect(within(steps).getByText('Managing Director')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: /^More options for / }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual([
      'Recall to change it Nobody has acted yet. It comes back to you to change.',
      'Withdraw Ends the approval for good.',
    ])
  })

  it('once someone has acted, Recall is greyed with its reason, and Withdraw asks first', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...initiator, allowedActions: ['WITHDRAW'] }))
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    expect(within(region('Where it is now')).queryByRole('button', { name: 'Recall to change it' })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^More options for / }))
    const recall = await screen.findByRole('menuitem', { name: /^Recall to change it/ })
    expect(recall).toHaveAttribute('aria-disabled', 'true')
    expect(recall).toHaveTextContent('Not now: approvers have acted in this round.')
    await user.click(screen.getByRole('menuitem', { name: /^Withdraw/ }))
    expect(await screen.findByRole('dialog', { name: /^Withdraw/ })).toBeInTheDocument()
  })
})

describe('Back with you', () => {
  const returned: MemoView = {
    ...memo,
    status: 'RETURNED',
    readingAs: 'INITIATOR',
    myTask: null,
    dueAt: null,
    holders: [],
    allowedActions: ['RESUBMIT', 'WITHDRAW', 'EDIT_ROUTE'],
    updatedAt: '2026-11-12T08:00:00.500Z',
    // Version 3 was uploaded after the return: an upload alone is not a change of the details (E11 T1).
    changedSinceReturn: false,
    progress: progress.map((s) =>
      s.ordinal === 3
        ? { ...s, state: 'RETURNED', actedAt: '2026-11-10T09:00:00Z', dueAt: null }
        : s.ordinal > 3
          ? { ...s, state: 'NOT_REACHED' }
          : s,
    ),
  }
  const history: HistoryRound[] = [
    {
      round: 2,
      current: true,
      reminders: [],
      actions: [
        {
          seq: 9,
          kind: 'RETURN',
          actor: { id: 'u8', name: 'Farhana Rahman' },
          remark: 'Attach the valuation.',
          documentNumber: 2,
          occurredAt: '2026-11-10T09:00:00Z',
          to: [],
          details: {},
        },
      ],
    },
  ]

  it('ticks the document "(changed)" with version 3 uploaded since, and resubmits into the next round', async () => {
    server.use(...handlers(returned, { history }))
    const { container } = renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const card = region('Back with you')
    const lines = await within(card).findAllByRole('listitem')
    expect(lines.map((l) => l.textContent)).toEqual([
      'Document (changed)Version 3 uploaded',
      'Attachments (not changed)No new files',
      'Details and approvers (not changed)Unchanged (that’s fine if nothing was asked)',
    ])
    expect(within(card).queryByRole('note')).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Resubmit' })).toBeInTheDocument()
    expect(within(card).getByText('Starts round 3 with Mahmud Karim.')).toBeInTheDocument()
    // Withdraw is in the memo's menu (the `Returned` board), not in the card.
    expect(within(card).queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument()

    // Approvers, in the Overview: the round as it went, the returning step pointing at the remark above, and Edit.
    const route = region('Approvers')
    expect(within(route).getByText('Round 2, as it went')).toBeInTheDocument()
    expect(within(route).getByText('The remark is at the top of the page.')).toBeInTheDocument()
    expect(within(route).getByText(/^When you resubmit, round 3 starts again with Mahmud Karim\./)).toBeInTheDocument()
    expect(within(route).getByRole('button', { name: 'Edit approvers' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await userEvent.click(screen.getByRole('button', { name: /^More options for / }))
    expect(await screen.findByRole('menuitem', { name: /^Withdraw/ })).toHaveTextContent(
      'Ends the approval for good, instead of resubmitting.',
    )
    expect(screen.queryByRole('menuitem', { name: /^Recall/ })).not.toBeInTheDocument()
  })

  it('says when nothing has changed yet', async () => {
    server.use(
      ...handlers(
        { ...returned, document: { ...returned.document!, number: 2 }, updatedAt: '2026-11-10T09:00:00Z' },
        { history },
      ),
    )
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const card = region('Back with you')
    expect(await within(card).findByText('Still version 2, as returned')).toBeInTheDocument()
    expect(within(card).getByRole('note')).toHaveTextContent(/Nothing has changed yet/)
  })

  it('reads what changed: attachments after the return, details from the server’s changedSinceReturn', () => {
    const at = (iso: string): AttachmentView => ({ id: iso, position: 1, restricted: false, addedAt: iso })
    expect(
      sinceReturn({ document: returned.document, changedSinceReturn: true }, history, [
        at('2026-11-09T08:00:00Z'),
        at('2026-11-11T08:00:00Z'),
      ]),
    ).toEqual({ document: { changed: true, returned: 2, now: 3 }, attachments: 1, details: true })
    // An upload only: the server says the details did not change, whatever the memo row's time.
    expect(sinceReturn({ document: returned.document, changedSinceReturn: false }, history, [])).toEqual({
      document: { changed: true, returned: 2, now: 3 },
      attachments: 0,
      details: false,
    })
    // Absent (not RETURNED, or an older server): not ticked.
    expect(sinceReturn({ document: returned.document }, history, [])?.details).toBe(false)
    expect(sinceReturn(returned, [], [])).toBeUndefined()
  })

  it('ticks "Details and approvers" when the server says they changed since the return', async () => {
    server.use(...handlers({ ...returned, changedSinceReturn: true }, { history }))
    renderRoute('/memos/m1')
    expect(await heading()).toBeInTheDocument()
    const card = region('Back with you')
    const lines = await within(card).findAllByRole('listitem')
    expect(lines.at(-1)).toHaveTextContent('Details and approvers (changed)Changed')
  })
})

describe('RouteProgress (design §6’s table)', () => {
  function route(view: MemoView) {
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/memos/m1/forum-submissions`, () => HttpResponse.json<SubmissionResponse[]>([paper])),
    )
    return renderWithProviders(<RouteProgress view={view} me={ME} />)
  }

  it('in review: done with whom, the reader’s step, and the committee step with its meeting', async () => {
    const { container } = route(memo)
    const list = screen.getByRole('list', { name: 'Steps' })
    const lines = within(list).getAllByRole('listitem')
    expect(screen.getByText('In order · round 2')).toBeInTheDocument()
    expect(lines[0]).toHaveTextContent(/^Head of Corporate BankingMahmud KarimRecommended · 15 Nov, /)
    expect(lines[1]).toHaveTextContent(/Recommended by Sadia Islam · 16 Nov, /)
    expect(lines[2]).toHaveTextContent('Head of Credit (current step)Nadia Karim (you)Waiting for you · Overdue 2 days')
    expect(await within(lines[3]!).findByText('Not yet · meeting of 18 Nov')).toBeInTheDocument()
    expect(lines[3]).toHaveTextContent('Waits for the committee’s decision')
    expect(lines[4]).toHaveTextContent('Managing DirectorPosition holderNot yet')
    await expectNoA11yViolations(container)
  })

  it('someone else’s current step says who has it and when it is due', () => {
    route({
      ...memo,
      progress: [
        step({
          ordinal: 1,
          title: 'Head of Credit',
          who: [{ id: 'u8', name: 'Farhana Rahman' }],
          state: 'CURRENT',
          dueAt: inTwoWeeks,
        }),
      ],
    })
    expect(screen.getByRole('listitem')).toHaveTextContent(/Farhana RahmanHas it · Due /)
  })

  it('rejected, withdrawn and cancelled say where it stopped', () => {
    const ended = (status: MemoView['status'], state: StepProgressView['state']) => ({
      ...memo,
      status,
      progress: [
        progress[0]!,
        step({ ordinal: 2, title: 'Chief Financial Officer', state, actedAt: '2026-11-17T14:32:00Z' }),
        step({ ordinal: 3, title: 'Managing Director', state: 'NOT_REACHED' }),
      ],
    })
    const { unmount } = route(ended('REJECTED', 'REJECTED'))
    expect(screen.getByText('Stopped at step 2')).toBeInTheDocument()
    expect(screen.getByText(/^Rejected · 17 Nov, /)).toBeInTheDocument()
    expect(screen.getByText('Not reached')).toBeInTheDocument()
    unmount()
    const second = route(ended('WITHDRAWN', 'STOPPED'))
    expect(screen.getByText(/^Was waiting · withdrawn 17 Nov, /)).toBeInTheDocument()
    second.unmount()
    route(ended('CANCELLED', 'STOPPED'))
    expect(screen.getByText(/^Was waiting · cancelled 17 Nov, /)).toBeInTheDocument()
  })

  it('a discarded draft: Planned approvers, never submitted', () => {
    route({
      ...memo,
      status: 'DISCARDED',
      progress: [
        step({
          ordinal: 1,
          title: 'Head of Retail Banking',
          state: 'PLANNED',
          who: [{ id: 'u5', name: 'Rashed Khan' }],
        }),
      ],
    })
    expect(screen.getByRole('heading', { name: 'Planned approvers' })).toBeInTheDocument()
    expect(screen.getByText('Never submitted')).toBeInTheDocument()
    expect(screen.getByText('Planned')).toBeInTheDocument()
  })

  it('a current committee step with a meeting says its date', async () => {
    route({
      ...memo,
      progress: [
        step({
          ordinal: 4,
          title: 'Management Credit Committee',
          state: 'CURRENT',
          forum: { id: 'f1', key: 'mcc', name: 'Management Credit Committee', waits: true },
        }),
      ],
    })
    expect(await screen.findByText('Meeting of 18 Nov')).toBeInTheDocument()
  })
})
