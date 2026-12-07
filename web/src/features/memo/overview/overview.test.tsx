import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  HistoryAction,
  HistoryRound,
  MemoView,
  RenditionView,
  StampView,
  StepProgressView,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/*
 * The Overview by state (redesign E05 T12, design §3 and §5): the outcome bar, the lead cards, the document card and the
 * final record of each ended or returned memo.
 */

const ME = signedInSession().user!.id
const alice = { id: ME, name: 'Alice Author' }
const bob = { id: 'u2', name: 'Bob Approver' }
const carol = { id: 'u3', name: 'Carol Approver' }

const base: MemoView = {
  origin: 'NATIVE',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 3, noteRounds: 1, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'CR/2026/0142',
  subject: 'Credit line for Delta Traders',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: alice,
  document: {
    fileId: 'f1',
    fileVersion: 2,
    versionId: 'v2',
    number: 2,
    name: 'credit-line.docx',
    sizeBytes: 1_887_437,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-11-10T08:00:00Z',
  },
  route: [],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: [],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-17T15:00:00Z',
  submittedAt: '2026-11-11T09:00:00Z',
  version: 6,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

function step(ordinal: number, of: number, state: StepProgressView['state'], title: string): StepProgressView {
  return { ordinal, of, round: 1, title, who: [], state }
}

function action(
  seq: number,
  kind: HistoryAction['kind'],
  actor: { id: string; name: string },
  more = {},
): HistoryAction {
  return { seq, kind, actor, occurredAt: `2026-11-1${String(seq)}T10:00:00Z`, to: [], details: {}, ...more }
}

function stamp(decision: string, person: { id: string; name: string }, position: string): StampView {
  return {
    id: `s-${person.id}`,
    decision,
    person,
    position,
    round: 1,
    decidedAt: '2026-11-17T15:00:00Z',
    factors: [],
    stepUpRequired: false,
  }
}

function handlers(view: MemoView, actions: HistoryAction[], stamps: StampView[] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () =>
      HttpResponse.json<HistoryRound[]>([{ round: 1, current: true, actions }]),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json<StampView[]>(stamps)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json([])),
  ]
}

async function outcome() {
  await screen.findByRole('heading', { level: 1, name: 'Credit line for Delta Traders' }, { timeout: 10_000 })
  const bar = await screen.findByText(/ on (Nov|November) /, { selector: '[data-outcome] *' }, { timeout: 10_000 })
  return bar.closest<HTMLElement>('[data-outcome]')!
}

describe('the Overview by state (redesign E05 T12)', () => {
  it('a rejected memo: a red bar naming who rejected it at which step, the reason, and Start a follow-up memo', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'REJECTED',
          endedAt: '2026-11-17T15:00:00Z',
          progress: [
            step(1, 3, 'DONE', 'Head of Credit'),
            step(2, 3, 'REJECTED', 'Chief Risk Officer'),
            step(3, 3, 'NOT_REACHED', 'Managing Director'),
          ],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(2, 'APPROVE', bob, { step: 'Head of Credit' }),
          action(7, 'REJECT', carol, {
            step: 'Chief Risk Officer',
            remark: 'Collateral covers half the line.',
            documentNumber: 2,
          }),
        ],
        [stamp('REJECT', carol, 'Chief Risk Officer')],
      ),
    )
    const { container } = renderRoute('/memos/m1')

    const bar = await outcome()
    expect(bar).toHaveAttribute('data-outcome', 'danger')
    expect(bar).toHaveTextContent(/^Rejected on .*by Carol Approver, Chief Risk Officer, at step 2 of 3/)
    expect(bar).toHaveTextContent('Nobody can act on it again.')

    const reason = screen.getByRole('region', { name: 'Reason for rejecting' })
    expect(within(reason).getByText('Collateral covers half the line.')).toBeInTheDocument()
    const again = screen.getByRole('region', { name: 'Trying again' })
    expect(within(again).getByText(/A rejected memo cannot be resubmitted\..*CR\/2026\/0142/)).toBeInTheDocument()
    expect(within(again).getByRole('link', { name: 'Start a follow-up memo' })).toHaveAttribute(
      'href',
      '/memos/new?followsUp=m1',
    )
    // The document is the version that was rejected.
    const document = screen.getByRole('region', { name: 'Document' })
    expect(within(document).getByText('Version 2 · the version that was rejected')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a memo returned to its author: what to change, and the document changed since return with Compare', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'RETURNED',
          document: { ...base.document!, number: 3, versionId: 'v3', fileVersion: 3 },
          allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'VIEW_DOCUMENT', 'RESUBMIT'],
          details: [{ key: 'amount', label: 'Facility amount', type: 'TEXT', value: '6,000,000' }],
          progress: [step(1, 2, 'RETURNED', 'Head of Credit'), step(2, 2, 'NOT_REACHED', 'Managing Director')],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(3, 'RETURN', bob, { step: 'Head of Credit', remark: 'Annex B is missing.', documentNumber: 2 }),
        ],
        [stamp('RETURN', bob, 'Head of Credit')],
      ),
    )
    renderRoute('/memos/m1')

    const bar = await outcome()
    expect(bar).toHaveAttribute('data-outcome', 'warn')
    expect(bar).toHaveTextContent(/^Returned to you on .*by Bob Approver, Head of Credit, at step 1 of 2/)
    expect(bar).toHaveTextContent('Change it and resubmit. Approvals in this round will need to be given again.')

    const change = screen.getByRole('region', { name: 'What to change' })
    expect(within(change).getByText('Annex B is missing.')).toBeInTheDocument()
    const document = screen.getByRole('region', { name: 'Document' })
    expect(await within(document).findByText('Changed since return')).toBeInTheDocument()
    expect(within(document).getByRole('button', { name: 'Compare with version 2' })).toBeInTheDocument()
    expect(within(document).getByLabelText('Upload a new version')).toBeInTheDocument()
    // The details can be edited while it is back with its author.
    const details = screen.getByRole('region', { name: 'Details' })
    expect(within(details).getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  }, 20_000)

  it('an approved memo: the final record first, then the final decision and the approved document', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'APPROVED',
          endedAt: '2026-11-14T15:00:00Z',
          rendition: 'PENDING',
          progress: [step(1, 2, 'DONE', 'Head of Credit'), step(2, 2, 'DONE', 'Managing Director')],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(2, 'APPROVE', bob, { step: 'Head of Credit' }),
          action(4, 'APPROVE', carol, {
            step: 'Managing Director',
            remark: 'Approved as proposed.',
            documentNumber: 2,
          }),
        ],
        [stamp('APPROVE', carol, 'Managing Director')],
      ),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/rendition`, () =>
        HttpResponse.json<RenditionView>({ state: 'PENDING', versions: [] }),
      ),
    )
    renderRoute('/memos/m1')

    const bar = await outcome()
    expect(bar).toHaveAttribute('data-outcome', 'ok')
    expect(bar).toHaveTextContent(/^Approved on .*Final decision by Carol Approver, Managing Director/)
    expect(bar).toHaveTextContent('2 of 2 approvers · 1 round · 3 days from first submission')

    const record = await screen.findByRole('region', { name: 'Final record' })
    const decision = screen.getByRole('region', { name: 'Final decision' })
    const document = screen.getByRole('region', { name: 'Document' })
    // The final record leads (§4.4).
    expect(record.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(record).getByRole('status')).toHaveTextContent(/^Being prepared…/)
    expect(within(decision).getByText('Approved as proposed.')).toBeInTheDocument()
    expect(within(document).getByText('Approved document: credit-line.docx')).toBeInTheDocument()
  }, 20_000)

  describe('a closed memo (E11 T6)', () => {
    const closed: MemoView = {
      ...base,
      status: 'CLOSED',
      endedAt: '2026-11-14T15:00:00Z',
      closedAt: '2026-11-18T10:40:00Z',
      rendition: 'PENDING',
      progress: [step(1, 2, 'DONE', 'Head of Credit'), step(2, 2, 'DONE', 'Managing Director')],
    }
    const actions = [
      action(1, 'SUBMIT', alice, { documentNumber: 2 }),
      action(2, 'APPROVE', bob, { step: 'Head of Credit' }),
      action(4, 'APPROVE', carol, { step: 'Managing Director', documentNumber: 2 }),
    ]
    const rendition = http.get(`${API_ORIGIN}/api/v1/memos/m1/rendition`, () =>
      HttpResponse.json<RenditionView>({ state: 'PENDING', versions: [] }),
    )

    it('closed by its initiator with a remark: "Closed by you", then the Closing remark card before the decision', async () => {
      const remark = 'Facility set up in core banking.\nNothing left to do on this memo.'
      server.use(
        ...handlers(
          { ...closed, closing: { by: alice, automatic: false, remark, at: '2026-11-18T10:40:00Z' } },
          actions,
          [stamp('APPROVE', carol, 'Managing Director')],
        ),
        rendition,
      )
      const { container } = renderRoute('/memos/m1')

      const bar = await outcome()
      expect(bar).toHaveAttribute('data-outcome', 'neutral')
      expect(bar).toHaveTextContent(/^Closed on .*Closed by you, Alice Author/)
      expect(bar).toHaveTextContent(/approved on .* by Carol Approver, Managing Director/)
      const card = await screen.findByRole('region', { name: 'Closing remark' })
      expect(within(card).getByText(/Facility set up in core banking\./)).toBeInTheDocument()
      expect(within(card).getByText('Alice Author')).toBeInTheDocument()
      const decision = screen.getByRole('region', { name: 'Final decision' })
      expect(card.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      await expectNoA11yViolations(container)
    }, 20_000)

    it('closed by someone else, without a remark: their name, and no Closing remark card', async () => {
      server.use(
        ...handlers({ ...closed, closing: { by: bob, automatic: false, at: '2026-11-18T10:40:00Z' } }, actions),
        rendition,
      )
      renderRoute('/memos/m1')
      const bar = await outcome()
      expect(bar).toHaveTextContent('Closed by Bob Approver')
      expect(screen.queryByRole('region', { name: 'Closing remark' })).not.toBeInTheDocument()
    }, 20_000)

    it('closed automatically: says so, with no person and no Closing remark card', async () => {
      server.use(
        ...handlers({ ...closed, closing: { automatic: true, at: '2026-11-18T10:40:00Z' } }, actions),
        rendition,
      )
      renderRoute('/memos/m1')
      const bar = await outcome()
      expect(bar).toHaveTextContent('Closed automatically')
      expect(bar).not.toHaveTextContent('Closed by')
      expect(screen.queryByRole('region', { name: 'Closing remark' })).not.toBeInTheDocument()
    }, 20_000)
  })

  it('a withdrawn memo: a grey bar saying where it waited, and Trying again', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'WITHDRAWN',
          endedAt: '2026-11-15T10:00:00Z',
          progress: [step(1, 2, 'STOPPED', 'Head of Credit'), step(2, 2, 'NOT_REACHED', 'Managing Director')],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(5, 'WITHDRAW', alice, { remark: 'Client withdrew.' }),
        ],
      ),
    )
    renderRoute('/memos/m1')

    const bar = await outcome()
    expect(bar).toHaveAttribute('data-outcome', 'neutral')
    expect(bar).toHaveTextContent(/^Withdrawn on .*by you, Alice Author, while it waited at step 1 of 2/)
    expect(
      within(screen.getByRole('region', { name: 'Reason for withdrawing' })).getByText('Client withdrew.'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Trying again' })).getByRole('link', {
        name: 'Start a follow-up memo',
      }),
    ).toBeInTheDocument()
  }, 20_000)
})
