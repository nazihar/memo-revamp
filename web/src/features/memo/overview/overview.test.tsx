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
 * The Overview by state (redesign E05 T12, design §3 and §5): why it came back on a returned memo, and on each ended
 * memo how it ended, the round as it went and what next (the ended boards, 2026-12-13).
 */

const ME = signedInSession().user!.id
const alice = { id: ME, name: 'Alice Author' }
const bob = { id: 'u2', name: 'Bob Approver' }
const carol = { id: 'u3', name: 'Carol Approver' }
const dan = { id: 'u4', name: 'Dan Admin' }

const base: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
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

/** A step [by] decided, as `progress` says it once decided. */
function decided(
  s: StepProgressView,
  by: { id: string; name: string },
  outcome: StepProgressView['outcome'],
  at: string,
): StepProgressView {
  return { ...s, who: [by], actedBy: by, actedAt: at, outcome }
}

function action(
  seq: number,
  kind: HistoryAction['kind'],
  actor: { id: string; name: string },
  more = {},
): HistoryAction {
  return { seq, kind, actor, occurredAt: `2026-11-1${String(seq)}T10:00:00Z`, to: [], details: {}, ...more }
}

function stamp(
  decision: string,
  person: { id: string; name: string },
  position: string,
  more: Partial<StampView> = {},
): StampView {
  return {
    id: `s-${person.id}`,
    decision,
    person,
    position,
    round: 1,
    decidedAt: '2026-11-17T15:00:00Z',
    factors: [],
    stepUpRequired: false,
    ...more,
  }
}

function handlers(view: MemoView, actions: HistoryAction[], stamps: StampView[] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () =>
      HttpResponse.json<HistoryRound[]>([{ round: 1, current: true, reminders: [], actions }]),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json<StampView[]>(stamps)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json([])),
  ]
}

/** How it ended, once the history has named who ended it ([title]). */
async function howItEnded(title: string | RegExp) {
  await screen.findByRole('heading', { level: 1, name: 'Credit line for Delta Traders' }, { timeout: 10_000 })
  const card = await screen.findByRole('region', { name: 'How it ended' }, { timeout: 10_000 })
  await within(card).findByText(title, {}, { timeout: 10_000 })
  return card
}

/** The round as it went: Approvals, Approvers or Planned approvers. */
function round(name: string) {
  return screen.getByRole('region', { name })
}

describe('the Overview by state (redesign E05 T12)', () => {
  it('a rejected memo: how it ended in red with the reason, the round with the steps it never reached, Trying again', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'REJECTED',
          readingAs: 'INITIATOR',
          endedAt: '2026-11-17T15:00:00Z',
          progress: [
            decided(step(1, 3, 'DONE', 'Head of Credit'), bob, 'APPROVED', '2026-11-12T10:00:00Z'),
            decided(step(2, 3, 'REJECTED', 'Chief Risk Officer'), carol, 'REJECTED', '2026-11-17T10:00:00Z'),
            { ...step(3, 3, 'NOT_REACHED', 'Managing Director'), who: [dan] },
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

    const how = await howItEnded('Rejected by Carol Approver, Chief Risk Officer')
    expect(how).toHaveAttribute('data-outcome', 'danger')
    expect(within(how).getByText(/^Step 2 of 3 · .+ · on document version 2$/)).toBeInTheDocument()
    expect(within(how).getByText('Collateral covers half the line.')).toBeInTheDocument()
    expect(how).toHaveTextContent('A rejected memo can’t be resubmitted. Nobody can act on it again.')

    // The round as it went: the rejecting step points at the reason instead of repeating it.
    const approvers = round('Approvers')
    expect(within(approvers).getByText('Round 1, as it went')).toBeInTheDocument()
    expect(within(approvers).getByText('The reason is at the top of the page.')).toBeInTheDocument()
    expect(within(approvers).queryByText('Collateral covers half the line.')).not.toBeInTheDocument()
    expect(within(approvers).getByText('Not reached')).toBeInTheDocument()
    // It replaces the History tab.
    expect(screen.queryByRole('tab', { name: /^History/ })).not.toBeInTheDocument()

    const again = screen.getByRole('region', { name: 'Trying again' })
    expect(within(again).getByText(/A rejected memo cannot be resubmitted\..*CR\/2026\/0142/)).toBeInTheDocument()
    expect(within(again).getByRole('link', { name: 'Start a follow-up memo' })).toHaveAttribute(
      'href',
      '/memos/new?followsUp=m1',
    )
    // The document is the version that was rejected.
    const document = screen.getByRole('region', { name: 'Document' })
    expect(within(document).getByText('Version 2 · the version that was rejected')).toBeInTheDocument()
    // No menu and no Watch on an ended memo.
    expect(screen.queryByRole('button', { name: /^More options for / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Watch/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a memo returned to its author: why it came back, and the document changed since return with Compare', async () => {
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

    // The `Returned` board: why it came back leads the page, in place of the outcome bar and What to change.
    const why = await screen.findByRole('region', { name: 'Why it came back' })
    expect(within(why).getByText('Returned to you by Bob Approver, Head of Credit')).toBeInTheDocument()
    expect(within(why).getByText(/^Step 1 of 2 · .+ · on document version 2$/)).toBeInTheDocument()
    expect(within(why).getByText('Annex B is missing.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'What to change' })).not.toBeInTheDocument()

    const document = screen.getByRole('region', { name: 'Document' })
    expect(await within(document).findByText('Changed')).toBeInTheDocument()
    expect(within(document).getByRole('button', { name: 'Compare with version 2' })).toBeInTheDocument()
    expect(within(document).getByLabelText('Upload a new version')).toBeInTheDocument()
    // The details can be edited while it is back with its author.
    const details = screen.getByRole('region', { name: 'Details' })
    expect(within(details).getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  }, 20_000)

  describe('an approved memo', () => {
    const approved: MemoView = {
      ...base,
      status: 'APPROVED',
      readingAs: 'INITIATOR',
      endedAt: '2026-11-14T15:00:00Z',
      rendition: 'PENDING',
      progress: [
        decided(step(1, 2, 'DONE', 'Head of Credit'), bob, 'RECOMMENDED', '2026-11-12T10:00:00Z'),
        decided(step(2, 2, 'DONE', 'Managing Director'), carol, 'APPROVED', '2026-11-14T15:00:00Z'),
      ],
    }
    const actions = [
      action(1, 'SUBMIT', alice, { documentNumber: 2 }),
      action(2, 'RECOMMEND', bob, { step: 'Head of Credit' }),
      action(4, 'APPROVE', carol, { step: 'Managing Director', remark: 'Approved as proposed.', documentNumber: 2 }),
    ]
    const stamps = [
      stamp('RECOMMEND', bob, 'Head of Credit', { factors: ['PASSWORD', 'TOTP'] }),
      stamp('APPROVE', carol, 'Managing Director', {
        factors: ['PASSWORD'],
        actingFor: { id: 'u9', name: 'Shirin Akter' },
      }),
    ]
    const rendition = http.get(`${API_ORIGIN}/api/v1/memos/m1/rendition`, () =>
      HttpResponse.json<RenditionView>({ state: 'PENDING', versions: [] }),
    )

    it('its initiator: how it ended in green, the stamped approvals, the final record and When the work is done', async () => {
      server.use(...handlers({ ...approved, allowedActions: ['CLOSE'] }, actions, stamps), rendition)
      const { container } = renderRoute('/memos/m1')

      const how = await howItEnded('Approved by Carol Approver, Managing Director')
      expect(how).toHaveAttribute('data-outcome', 'ok')
      expect(how).toHaveTextContent(/on document version 2 · 2 of 2 approvers · 1 round · 3 days from first submission/)
      expect(within(how).getByText('Approved as proposed.')).toBeInTheDocument()

      // Each decision with how its decider signed in and whom they acted for; the final one points at the top.
      const approvals = round('Approvals')
      expect(within(approvals).getByText('Password + authenticator')).toBeInTheDocument()
      expect(within(approvals).getByText('Password')).toBeInTheDocument()
      expect(within(approvals).getByText('Acting for Shirin Akter')).toBeInTheDocument()
      expect(within(approvals).getByText('The final decision is at the top of the page.')).toBeInTheDocument()
      expect(within(approvals).getByText(/The stamps cannot be changed/)).toBeInTheDocument()

      // The right column: the final record, then Close memo once the work is done; not in the header.
      const record = await screen.findByRole('region', { name: 'Final record' })
      expect(within(record).getByRole('status')).toHaveTextContent(/^Being prepared…/)
      const done = screen.getByRole('region', { name: 'When the work is done' })
      expect(record.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.getAllByRole('button', { name: 'Close memo' })).toHaveLength(1)
      // The initiator gets its updates anyway: no Watch.
      expect(screen.queryByRole('button', { name: /^Watch/ })).not.toBeInTheDocument()
      const document = screen.getByRole('region', { name: 'Document' })
      expect(within(document).getByText('Approved document: credit-line.docx')).toBeInTheDocument()
      await expectNoA11yViolations(container)
    }, 20_000)

    it('an approver: Watch, since closing can still come, and nothing to do', async () => {
      server.use(...handlers({ ...approved, readingAs: 'APPROVER', initiator: dan }, actions, stamps), rendition)
      renderRoute('/memos/m1')
      await howItEnded('Approved by Carol Approver, Managing Director')
      expect(await screen.findByRole('button', { name: /^Watch/ })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'When the work is done' })).not.toBeInTheDocument()
      // Once it has ended, only its authors share it.
      expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    }, 20_000)
  })

  describe('a closed memo (E11 T6)', () => {
    const closed: MemoView = {
      ...base,
      status: 'CLOSED',
      readingAs: 'INITIATOR',
      endedAt: '2026-11-14T15:00:00Z',
      closedAt: '2026-11-18T10:40:00Z',
      rendition: 'PENDING',
      progress: [
        decided(step(1, 2, 'DONE', 'Head of Credit'), bob, 'APPROVED', '2026-11-12T10:00:00Z'),
        decided(step(2, 2, 'DONE', 'Managing Director'), carol, 'APPROVED', '2026-11-14T15:00:00Z'),
      ],
    }
    const actions = [
      action(1, 'SUBMIT', alice, { documentNumber: 2 }),
      action(2, 'APPROVE', bob, { step: 'Head of Credit' }),
      action(4, 'APPROVE', carol, { step: 'Managing Director', remark: 'Approved as proposed.', documentNumber: 2 }),
    ]
    const rendition = http.get(`${API_ORIGIN}/api/v1/memos/m1/rendition`, () =>
      HttpResponse.json<RenditionView>({ state: 'PENDING', versions: [] }),
    )

    it('closed by its initiator with a remark: "Closed by you", the remark, and the round ending with it', async () => {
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

      const how = await howItEnded('Closed by you, Alice Author')
      expect(how).toHaveAttribute('data-outcome', 'neutral')
      expect(how).toHaveTextContent(/approved .* by Carol Approver, Managing Director/)
      expect(within(how).getByText(/Facility set up in core banking\./)).toBeInTheDocument()
      expect(how).toHaveTextContent('Its work is done; nobody can act on it again.')

      const approvals = round('Approvals')
      expect(within(approvals).getByText('You closed it')).toBeInTheDocument()
      expect(within(approvals).getByText('The closing remark is at the top of the page.')).toBeInTheDocument()
      // The final approval's remark stays with its step: the closing remark leads.
      expect(within(approvals).getByText('Approved as proposed.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Close memo' })).not.toBeInTheDocument()
      await expectNoA11yViolations(container)
    }, 20_000)

    it('closed by someone else, without a remark: their name, and no remark', async () => {
      server.use(
        ...handlers({ ...closed, closing: { by: bob, automatic: false, at: '2026-11-18T10:40:00Z' } }, actions),
        rendition,
      )
      renderRoute('/memos/m1')
      const how = await howItEnded('Closed by Bob Approver')
      expect(within(how).queryByRole('blockquote')).not.toBeInTheDocument()
      expect(within(round('Approvals')).getByText('Bob Approver closed it')).toBeInTheDocument()
      expect(screen.queryByText('The closing remark is at the top of the page.')).not.toBeInTheDocument()
    }, 20_000)

    it('closed automatically: says so, with no person', async () => {
      server.use(
        ...handlers({ ...closed, closing: { automatic: true, at: '2026-11-18T10:40:00Z' } }, actions),
        rendition,
      )
      renderRoute('/memos/m1')
      const how = await howItEnded('Closed automatically')
      expect(how).not.toHaveTextContent('Closed by')
      expect(within(round('Approvals')).getByText('It was closed automatically')).toBeInTheDocument()
    }, 20_000)
  })

  it('a withdrawn memo: where it waited, the row that ended it, and Trying again', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'WITHDRAWN',
          readingAs: 'INITIATOR',
          endedAt: '2026-11-15T10:00:00Z',
          progress: [
            { ...step(1, 2, 'STOPPED', 'Head of Credit'), who: [bob], since: '2026-11-11T09:00:00Z' },
            { ...step(2, 2, 'NOT_REACHED', 'Managing Director'), who: [carol] },
          ],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(5, 'WITHDRAW', alice, { remark: 'Client withdrew.', step: 'Head of Credit', documentNumber: 2 }),
        ],
      ),
    )
    renderRoute('/memos/m1')

    // The step it waited at is not the withdrawer's position.
    const how = await howItEnded('Withdrawn by you, Alice Author')
    expect(how).toHaveAttribute('data-outcome', 'neutral')
    expect(within(how).getByText(/^While it waited at step 1 of 2 · .+ · on document version 2$/)).toBeInTheDocument()
    expect(within(how).getByText('Client withdrew.')).toBeInTheDocument()
    const approvers = round('Approvers')
    expect(within(approvers).getByText(/^Was waiting here since /)).toBeInTheDocument()
    expect(within(approvers).getByText('You withdrew it')).toBeInTheDocument()
    expect(within(approvers).getByText('The reason is at the top of the page.')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Trying again' })).getByRole('link', {
        name: 'Start a follow-up memo',
      }),
    ).toBeInTheDocument()
  }, 20_000)

  it('a cancelled memo: who cancelled it, as an administrator, and If the request still stands', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'CANCELLED',
          readingAs: 'INITIATOR',
          endedAt: '2026-11-16T17:45:00Z',
          progress: [{ ...step(1, 1, 'STOPPED', 'Head of Credit'), who: [bob] }],
        },
        [
          action(1, 'SUBMIT', alice, { documentNumber: 2 }),
          action(6, 'CANCEL', dan, { remark: 'Duplicate of CR/2026/0140.' }),
        ],
      ),
    )
    renderRoute('/memos/m1')
    const how = await howItEnded('Cancelled by Dan Admin, administrator')
    expect(how).toHaveTextContent('A cancelled memo can’t be resubmitted. Nobody can act on it again.')
    expect(within(round('Approvers')).getByText('Dan Admin cancelled it')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'If the request still stands' })).getByRole('link', {
        name: 'Start a follow-up memo',
      }),
    ).toBeInTheDocument()
  }, 20_000)

  it('a discarded draft: never submitted, its planned approvers, who can see it, and Restore for its author', async () => {
    server.use(
      ...handlers(
        {
          ...base,
          status: 'DISCARDED',
          allowedActions: ['RESTORE'],
          reference: null,
          readingAs: 'INITIATOR',
          submittedAt: null,
          endedAt: '2026-11-13T16:10:00Z',
          route: [{ ordinal: 1, approver: bob }],
          progress: [{ ...step(1, 1, 'PLANNED', 'Head of Credit'), who: [bob] }],
        },
        [],
      ),
    )
    const { container } = renderRoute('/memos/m1')
    const how = await howItEnded('Discarded by you, Alice Author')
    expect(how).toHaveTextContent('never submitted, so it has no number and no approvals')
    const planned = round('Planned approvers')
    expect(within(planned).getByText('Never submitted')).toBeInTheDocument()
    expect(within(planned).getByText('Planned')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'If you still need it' })).getByRole('button', {
        name: 'Restore the draft',
      }),
    ).toBeInTheDocument()
    const people = screen.getByRole('region', { name: 'People with access' })
    expect(
      within(people).getByText(
        'A discarded draft can be seen by its author, its co-authors and people who may read all of the unit’s memos.',
      ),
    ).toBeInTheDocument()
    expect(within(people).queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)
})
