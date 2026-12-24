// What an author can do with a memo that was sent, ended or discarded (owner's updates 25, 26 and 29): remind whoever has
// it, start a new draft from it, and bring a discarded draft back.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { HistoryRound, MemoTypeOption, MemoView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession().user?.id ?? ''
const bob = { id: 'u2', name: 'Bob Approver' }

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: true,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'GM/2026/0142',
  subject: 'Office lease extension',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'APPROVED',
  readingAs: 'INITIATOR',
  initiator: { id: ME, name: 'Nadia Karim' },
  document: {
    fileId: 'f1',
    fileVersion: 1,
    versionId: 'v1',
    number: 1,
    name: 'Lease.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-12-01T09:00:00Z',
  },
  route: [{ ordinal: 1, approver: bob }],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: ['VIEW_DOCUMENT'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  submittedAt: '2026-11-09T09:00:00Z',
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

const general: MemoTypeOption = {
  id: 't1',
  name: 'General memo',
  numberingMoment: 'ON_SUBMIT',
  template: false,
  hasFields: false,
  stepUpOnApprove: false,
}

function handlers(view: () => MemoView, history: HistoryRound[] = []) {
  const reads = ['m1', 'm9'].flatMap((id) => [
    http.get(`${API}/memos/${id}/history`, () => HttpResponse.json<HistoryRound[]>(history)),
    http.get(`${API}/memos/${id}/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API}/memos/${id}/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/${id}/attachments`, () => HttpResponse.json([])),
    http.get(`${API}/memos/${id}/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: 1 }),
    ),
    http.get(`${API}/memos/${id}/shares`, () => HttpResponse.json([])),
    http.post(`${API}/memos/${id}/visits`, () => HttpResponse.json({})),
  ])
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: true, reason: 'INITIATED' }),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view())),
    http.get(`${API}/memo-types`, () => HttpResponse.json<MemoTypeOption[]>([general])),
    http.get(`${API}/memo-types/:id/form`, () =>
      HttpResponse.json({ id: 't1', name: 'General memo', numberingMoment: 'ON_SUBMIT', version: 1, fields: [] }),
    ),
    http.post(`${API}/memos/:id/doa-preview`, () =>
      HttpResponse.json({ version: 1, ruleName: null, enforced: false, groups: [] }),
    ),
    ...reads,
  ]
}

const newDraft: MemoView = {
  ...memo,
  id: 'm9',
  reference: null,
  status: 'DRAFT',
  canCopy: false,
  submittedAt: null,
  allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'EDIT_ROUTE', 'SUBMIT', 'DISCARD', 'VIEW_DOCUMENT'],
}

async function openCopy(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^More options for/ }))
  await user.click(await screen.findByRole('menuitem', { name: /^Use as a starting point/ }))
  return screen.findByRole('dialog', { name: 'Use as a starting point?' })
}

describe('Use as a starting point (owner’s update 26)', () => {
  it('makes a draft, with the document when asked, and the draft says who and what could not be copied', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    server.use(
      ...handlers(() => memo),
      http.get(`${API}/memos/m9`, () => HttpResponse.json<MemoView>(newDraft)),
      http.post(`${API}/memos/m1/copy`, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json({
          memoId: 'm9',
          approversLeftOut: ['Rahim Uddin'],
          detailsLeftOut: ['Tenor'],
          documentCopied: true,
        })
      }),
    )
    const { router } = renderRoute('/memos/m1')
    const dialog = await openCopy(user)
    expect(dialog).toHaveTextContent('A new draft starts with this memo’s subject, details and approvers.')
    expect(within(dialog).queryByText('What kind of memo is it?')).not.toBeInTheDocument()
    const document = within(dialog).getByRole('checkbox', { name: 'Copy the document too' })
    expect(document).toHaveAccessibleDescription('Its text stays as it is: check it for old dates and memo numbers.')
    expect(document).not.toBeChecked()
    await expectNoA11yViolations(dialog)
    await user.click(document)
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m9')
    })
    expect(sent).toEqual([{ copyDocument: true }])
    const notice = (await screen.findByText(/^Started from GM\/2026\/0142$/)).closest('[role=status]')!
    expect(notice).toHaveTextContent('Rahim Uddin is not on this draft, because that approver cannot approve it now.')
    expect(notice).toHaveTextContent('Left out, because this memo type does not ask for it: Tenor.')
    expect(notice).toHaveTextContent('check it for old dates and memo numbers')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/^Started from/)).not.toBeInTheDocument()
  }, 20_000)

  it('asks for another type when the memo’s own is switched off', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    server.use(
      ...handlers(() => ({ ...memo, type: { id: 't0', name: 'Old memo' } })),
      http.get(`${API}/memos/m9`, () => HttpResponse.json<MemoView>(newDraft)),
      http.post(`${API}/memos/m1/copy`, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json({ memoId: 'm9', approversLeftOut: [], detailsLeftOut: [], documentCopied: false })
      }),
    )
    const { router } = renderRoute('/memos/m1')
    const dialog = await openCopy(user)
    expect(within(dialog).getByRole('note')).toHaveTextContent('You cannot start new memos of the type Old memo now.')
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(sent).toEqual([])
    await user.click(within(dialog).getByRole('radio', { name: /^General memo/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m9')
    })
    expect(sent).toEqual([{ typeId: 't1', copyDocument: false }])
    // Nothing was left out: nothing to say.
    await screen.findByRole('button', { name: 'Submit for approval' })
    expect(screen.queryByText(/^Started from/)).not.toBeInTheDocument()
  }, 20_000)

  it('is not offered on a memo that cannot be copied', async () => {
    server.use(...handlers(() => ({ ...memo, canCopy: false })))
    renderRoute('/memos/m1')
    await screen.findByRole('heading', { level: 1, name: 'Office lease extension' })
    expect(screen.queryByRole('button', { name: /^More options for/ })).not.toBeInTheDocument()
  })
})

describe('discarding a draft (owner’s update 29)', () => {
  it('says where it goes, and Undo brings it back', async () => {
    const user = userEvent.setup()
    let view: MemoView = { ...newDraft, id: 'm1' }
    server.use(
      ...handlers(() => view),
      http.post(`${API}/memos/m1/discard`, () => {
        view = { ...view, status: 'DISCARDED', allowedActions: ['RESTORE'], endedAt: '2026-12-10T09:00:00Z' }
        return HttpResponse.json<MemoView>(view)
      }),
      http.post(`${API}/memos/m1/restore`, () => {
        view = { ...newDraft, id: 'm1' }
        return HttpResponse.json<MemoView>(view)
      }),
    )
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Discard draft' }))
    const dialog = await screen.findByRole('dialog', { name: 'Discard this draft?' })
    expect(dialog).toHaveTextContent('It moves to Discarded drafts, on your Drafts tab. You can restore it from there.')
    await user.click(within(dialog).getByRole('button', { name: 'Discard draft' }))
    expect(await screen.findByText('Draft discarded.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Restore the draft' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Restored. It is in your drafts again.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Submit for approval' })).toBeInTheDocument()
  }, 20_000)
})

describe('Send a reminder (owner’s update 25)', () => {
  const waiting: MemoView = {
    ...memo,
    status: 'IN_REVIEW',
    holders: [bob],
    progress: [
      {
        ordinal: 1,
        of: 1,
        round: 1,
        title: 'Head of Credit',
        state: 'CURRENT',
        who: [bob],
        since: '2026-12-08T10:00:00Z',
      },
    ],
    allowedActions: ['VIEW_DOCUMENT', 'REMIND'],
    reminder: { lastSentAt: null, sentToday: false },
  }

  it('is sent with one click, once a day, and is in the memo’s history', async () => {
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
    const user = userEvent.setup()
    let view = waiting
    let sent = 0
    server.use(
      ...handlers(
        () => view,
        [
          {
            round: 1,
            current: true,
            actions: [],
            reminders: [{ by: { id: ME, name: 'Nadia Karim' }, at: '2026-12-10T10:00:00Z', recipients: 1 }],
          },
        ],
      ),
      http.post(`${API}/memos/m1/remind`, () => {
        sent += 1
        view = {
          ...waiting,
          allowedActions: ['VIEW_DOCUMENT'],
          reminder: { lastSentAt: '2026-12-10T10:00:00Z', sentToday: true },
        }
        return HttpResponse.json<MemoView>(view)
      }),
    )
    renderRoute('/memos/m1')
    const where = await screen.findByRole('region', { name: 'Where it is now' })
    await user.click(within(where).getByRole('button', { name: 'Send a reminder' }))
    expect(await screen.findByText('Reminder sent.')).toBeInTheDocument()
    expect(
      await within(where).findByText(/^Reminder sent today at .* You can send the next one tomorrow\.$/),
    ).toBeInTheDocument()
    expect(within(where).queryByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument()
    expect(sent).toBe(1)

    const steps = screen.getByRole('list', { name: 'Steps of this round' })
    expect(await within(steps).findByText(/^Reminder sent by Nadia Karim \(you\) · /)).toBeInTheDocument()
    vi.useRealTimers()
  }, 20_000)

  it('is not offered to others, or while nobody can be reminded', async () => {
    server.use(...handlers(() => ({ ...waiting, allowedActions: ['VIEW_DOCUMENT'] })))
    renderRoute('/memos/m1')
    const where = await screen.findByRole('region', { name: 'Where it is now' })
    expect(within(where).queryByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument()
  })
})
