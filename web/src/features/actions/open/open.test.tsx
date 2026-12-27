import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import type {
  ActionAbilities,
  ActionEntriesResponse,
  ActionResponse,
  ActionSummary,
  GiveActionRequest,
  MemoActionsResponse,
  MemoView,
  MyActionsQuery,
  MyActionsResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  server,
  sessionHandler,
  signedInSession,
  watchStatusHandler,
} from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { givenToOneself, whereFrom } from './where-from'

const API = `${API_ORIGIN}/api/v1`

const directory = http.get(`${API}/directory/search`, () =>
  HttpResponse.json({
    users: [{ person: { id: 'u2', displayName: 'Imran Hossain', email: 'imran@bank.example' } }],
    positions: [],
    units: [],
  }),
)

const NONE: ActionAbilities = {
  acceptRisk: false,
  cancel: false,
  changeDue: false,
  changeOwner: false,
  confidence: false,
  decideDue: false,
  discard: false,
  edit: false,
  issue: false,
  linkMemo: false,
  markDone: false,
  overrideRag: false,
  raiseMemo: false,
  reopen: false,
  requestDue: false,
  start: false,
  update: false,
  updateOnBehalf: false,
  verify: false,
  holdBack: false,
}

const GIVER = { id: 'u1', name: 'Rahim Uddin' }
const OWNER = { id: 'u2', name: 'Imran Hossain' }

/** A14/2026, given by Rahim Uddin from a memo to Imran Hossain. */
const action = (over: Partial<ActionResponse> = {}): ActionResponse => ({
  id: 'a1',
  forumId: null,
  committee: null,
  organiser: GIVER,
  reference: 'A14/2026',
  title: 'Send the revised quote to the supplier',
  context: null,
  description: null,
  classificationId: 'l2',
  contributors: [],
  createdAt: '2026-11-01T09:00:00Z',
  dueChange: 'SECRETARY_AGREES',
  dueDate: '2026-11-28',
  originalDueDate: '2026-11-28',
  dueRevisions: 0,
  issuedAt: '2026-11-01T09:00:00Z',
  memos: [],
  warnings: [],
  viewerRecused: false,
  owner: { kind: 'PERSON', person: OWNER, holder: OWNER },
  priority: 'NORMAL',
  rag: { colour: 'GREEN', word: 'ON_TRACK' },
  reopenCount: 0,
  evidenceRequired: false,
  source: { kind: 'MEMO', label: 'MEMO/2026/0412', memoId: 'm1', itemTitle: 'New printers for the branches' },
  status: 'IN_PROGRESS',
  stepName: 'Owner',
  version: 4,
  can: NONE,
  ...over,
})

const row = (over: Partial<ActionSummary> = {}): ActionSummary => ({
  id: 'a1',
  forumId: null,
  committee: null,
  reference: 'A14/2026',
  title: 'Send the revised quote to the supplier',
  dueDate: '2026-11-28',
  originalDueDate: '2026-11-28',
  dueRevisions: 0,
  priority: 'NORMAL',
  rag: { colour: 'GREEN', word: 'ON_TRACK' },
  sourceKind: 'MEMO',
  sourceLabel: 'MEMO/2026/0412',
  sourceTitle: 'New printers for the branches',
  memoId: 'm1',
  owner: { kind: 'PERSON', person: OWNER, holder: OWNER },
  status: 'IN_PROGRESS',
  version: 4,
  ...over,
})

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'MEMO/2026/0412',
  subject: 'New printers for the branches',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'l2', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: GIVER,
  route: [{ ordinal: 1, approver: OWNER }],
  round: 1,
  holders: [OWNER],
  myTask: null,
  sendBackTargets: [],
  allowedActions: [],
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

function memoCard(answer: Partial<MemoActionsResponse>) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    watchStatusHandler({ watching: false }),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(memo)),
    http.get(`${API}/memos/m1/history`, () =>
      HttpResponse.json([{ round: 1, current: true, reminders: [], actions: [] }]),
    ),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: true })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/attachments`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: memo.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/actions`, () =>
      HttpResponse.json<MemoActionsResponse>({ memoId: 'm1', actions: [], mayGive: false, ...answer }),
    ),
  )
}

function actionPage(view: ActionResponse) {
  let current = view
  const sent: { path: string; body: unknown; ifMatch: string | null }[] = []
  server.use(
    sessionHandler(signedInSession()),
    accessHandler(['memo.create']),
    csrfHandler(),
    http.get(`${API}/actions/a1`, () => HttpResponse.json<ActionResponse>(current)),
    http.get(`${API}/actions/a1/entries`, () =>
      HttpResponse.json<ActionEntriesResponse>({
        actionId: 'a1',
        entries: [
          ...(view.status === 'DONE_PENDING'
            ? [{ seq: 3, kind: 'DONE', at: '2026-11-20T10:30:00Z', actor: OWNER, details: {}, files: [] }]
            : []),
          { seq: 2, kind: 'ISSUED', at: '2026-11-01T09:00:00Z', actor: GIVER, details: {}, files: [] },
          { seq: 1, kind: 'DRAFTED', at: '2026-11-01T09:00:00Z', actor: GIVER, details: {}, files: [] },
        ],
      }),
    ),
  )
  const answer = (path: string, after: ActionResponse) => {
    server.use(
      http.post(`${API}/actions/a1/${path}`, async ({ request }) => {
        sent.push({ path, body: await request.json(), ifMatch: request.headers.get('If-Match') })
        current = after
        return HttpResponse.json<ActionResponse>(after)
      }),
    )
  }
  return { sent, answer }
}

describe('Where an action is from', () => {
  const intl = createIntl({ locale: 'en', messages: {} })

  it('names the committee, the memo or the meeting, and nothing the reader may not open', () => {
    expect(
      whereFrom(
        intl,
        row({ committee: 'Board Risk Committee', sourceKind: 'DECISION', sourceLabel: 'BRC 3/2026, item 7' }),
      ),
    ).toEqual({ name: 'Board Risk Committee', detail: 'BRC 3/2026, item 7' })
    expect(whereFrom(intl, row())).toEqual({
      name: 'Memo MEMO/2026/0412',
      detail: 'New printers for the branches',
    })
    expect(whereFrom(intl, row({ memoId: null, sourceLabel: 'A memo', sourceTitle: null })).name).toBe('A memo')
    expect(whereFrom(intl, row({ sourceKind: 'DIRECT', memoId: null, sourceTitle: null })).name).toBe('A meeting')
    const met = row({ sourceKind: 'ITEM', memoId: null, meetingId: 'g1', sourceLabel: 'Office move' })
    expect(whereFrom(intl, met).name).toBe('Office move')
  })

  it('knows an action given to oneself, never one of a committee', () => {
    expect(givenToOneself(action())).toBe(false)
    expect(givenToOneself(action({ owner: { kind: 'PERSON', person: GIVER, holder: GIVER } }))).toBe(true)
    expect(givenToOneself(action({ organiser: null, owner: null }))).toBe(false)
  })
})

describe('The memo page’s Actions card (board memo-meeting/actions 1 and 2)', () => {
  it('is nothing for a reader with no action to see and none to give', async () => {
    let asked = false
    memoCard({})
    server.events.on('response:mocked', ({ request }) => {
      if (request.url.endsWith('/memos/m1/actions')) asked = true
    })
    renderRoute('/memos/m1')
    await waitFor(() => {
      expect(asked).toBe(true)
    })
    expect(await screen.findByRole('heading', { level: 1, name: memo.subject })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Actions' })).toBeNull()
  })

  it('lists the actions with who, by when and how each is going, without the button for a plain reader', async () => {
    memoCard({ actions: [row()] })
    const { container } = renderRoute('/memos/m1')
    expect(await screen.findByRole('heading', { name: 'Actions (1)' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Send the revised quote to the supplier' })).toHaveAttribute(
      'href',
      '/actions/a1',
    )
    expect(screen.getByText('Imran Hossain · due 28 Nov')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add an action' })).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('sends a new action once, says its number, and says at the field what is missing', async () => {
    const sent: { body: GiveActionRequest; key: string | null }[] = []
    memoCard({ mayGive: true })
    server.use(
      directory,
      http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([])),
      http.post(`${API}/memos/m1/actions`, async ({ request }) => {
        sent.push({
          body: (await request.json()) as GiveActionRequest,
          key: request.headers.get('Idempotency-Key'),
        })
        return HttpResponse.json<ActionResponse>(action())
      }),
    )
    const user = userEvent.setup()
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Add an action' }))
    const dialog = await screen.findByRole('dialog', { name: 'New action' })
    expect(dialog).toHaveTextContent('MEMO/2026/0412, New printers for the branches')
    await user.click(within(dialog).getByRole('button', { name: 'Send to the owner' }))
    expect((await within(dialog).findAllByText('Required.')).length).toBeGreaterThanOrEqual(3)
    expect(sent).toHaveLength(0)

    await user.type(within(dialog).getByRole('textbox', { name: /What is to be done/ }), 'Send the quote')
    await typeInPicker(user, within(dialog).getAllByRole('combobox')[0]!, 'Imran')
    await user.click(await screen.findByRole('option', { name: /Imran Hossain/ }))
    await user.click(within(dialog).getByRole('button', { name: 'In two weeks' }))
    await user.click(within(dialog).getByRole('button', { name: 'Send to the owner' }))
    expect(
      await screen.findByText('Sent to Imran Hossain as action A14/2026.', {
        selector: '[role=status] *, [role=status]',
      }),
    ).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.key).toBeTruthy()
    expect(sent[0]?.body).toMatchObject({
      title: 'Send the quote',
      ownerId: 'u2',
      priority: 'NORMAL',
      contributors: [],
    })
  })
})

describe('The action page without a committee (board memo-meeting/actions 4)', () => {
  const done = (over: Partial<ActionResponse> = {}) =>
    action({
      status: 'DONE_PENDING',
      rag: { colour: 'BLUE', word: 'TO_VERIFY' },
      ...over,
    })

  it('says who gave it and which memo it is from, and has no committee', async () => {
    actionPage(action({ can: { ...NONE, markDone: true, update: true } }))
    const { container } = renderRoute('/actions/a1')
    const about = await screen.findByRole('region', { name: 'About this action' })
    expect(within(about).queryByText('Committee')).toBeNull()
    expect(within(about).getByText('Given by').nextElementSibling).toHaveTextContent(
      'Rahim UddinVerifies it when it is done',
    )
    expect(within(about).getByRole('link', { name: 'Memo MEMO/2026/0412' })).toHaveAttribute('href', '/memos/m1')
    await expectNoA11yViolations(container)
  })

  it('links the meeting it was given at, with the item under it', async () => {
    actionPage(action({ source: { kind: 'ITEM', label: 'Office move', meetingId: 'g1', itemTitle: 'Parking' } }))
    renderRoute('/actions/a1')
    const about = await screen.findByRole('region', { name: 'About this action' })
    expect(within(about).getByRole('link', { name: 'Office move' })).toHaveAttribute('href', '/meetings/g1')
    expect(within(about).getByText('Parking')).toBeInTheDocument()
  })

  it('closes at once from the banner', async () => {
    const { sent, answer } = actionPage(done({ can: { ...NONE, verify: true } }))
    answer('verify', action({ status: 'CLOSED', version: 5, rag: { colour: 'GREY', word: 'CLOSED' } }))
    const user = userEvent.setup()
    renderRoute('/actions/a1')
    const banner = await screen.findByRole('region', { name: 'Where the action stands' })
    // The date is the timeline's: there was no update, and there never was a draft.
    await waitFor(() => {
      expect(banner).toHaveTextContent('Imran Hossain marked it as done on 20 Nov 2026')
    })
    expect(screen.queryByText('Drafted by Rahim Uddin')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Verify' })).toBeNull()
    await user.click(within(banner).getByRole('button', { name: 'Close the action' }))
    await waitFor(() => {
      expect(sent).toEqual([{ path: 'verify', body: { decision: 'CLOSE' }, ifMatch: '"4"' }])
    })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Close the action' })).toBeNull()
    })
  })

  it('sends it back only with what is missing', async () => {
    const { sent, answer } = actionPage(done({ can: { ...NONE, verify: true } }))
    answer('verify', action({ version: 5 }))
    const user = userEvent.setup()
    renderRoute('/actions/a1')
    await user.click(await screen.findByRole('button', { name: 'Send it back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send it back' })
    await user.click(within(dialog).getByRole('button', { name: 'Send it back' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(sent).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /What is missing/ }), 'The signed quote.')
    await user.click(within(dialog).getByRole('button', { name: 'Send it back' }))
    await waitFor(() => {
      expect(sent[0]?.body).toEqual({ decision: 'SEND_BACK', remark: 'The signed quote.' })
    })
  })

  it('has the two answers in the bar at the foot on a phone', async () => {
    media.phone = true
    actionPage(done({ can: { ...NONE, verify: true } }))
    renderRoute('/actions/a1')
    const bar = await screen.findByRole('toolbar', { name: 'Action’s actions' })
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Send it back', 'Close the action'])
    expect(screen.getAllByRole('button', { name: 'Close the action' })).toHaveLength(1)
  })

  it('says who verifies it to everyone else', async () => {
    actionPage(done())
    renderRoute('/actions/a1')
    expect(await screen.findByRole('region', { name: 'Where the action stands' })).toHaveTextContent(
      'Rahim Uddin verifies it.',
    )
  })

  it('says that one’s own action closes at once, and that nobody else verifies it', async () => {
    const own = { kind: 'PERSON', person: GIVER, holder: GIVER } as const
    const { answer } = actionPage(action({ owner: own, can: { ...NONE, markDone: true } }))
    answer('done', action({ owner: own, status: 'CLOSED', version: 5, rag: { colour: 'GREY', word: 'CLOSED' } }))
    const user = userEvent.setup()
    renderRoute('/actions/a1')
    expect(await screen.findByText('Nobody else verifies it')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark as done' }))
    const dialog = await screen.findByRole('dialog', { name: 'Mark as done' })
    expect(dialog).toHaveTextContent('You gave this action yourself, so it closes straight away.')
    await user.type(within(dialog).getByRole('textbox', { name: /What was done/ }), 'Sent.')
    await user.click(within(dialog).getByRole('button', { name: 'Mark as done and close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})

describe('The Actions page (board memo-meeting/actions 3)', () => {
  it('names the memo, and asks for the memos’ actions by origin', async () => {
    const asked: MyActionsQuery[] = []
    const answer: MyActionsResponse = {
      tab: 'MINE',
      counts: { mine: 1, toVerify: 0, contributing: 0 },
      nextCursor: null,
      keys: [],
      items: [row()],
      parts: { a1: 'MINE' },
      total: 1,
      markedDone: {},
    }
    server.use(
      sessionHandler(signedInSession()),
      accessHandler([]),
      csrfHandler(),
      http.get(`${API}/me/actions`, () => HttpResponse.json(answer)),
      http.post(`${API}/me/actions/query`, async ({ request }) => {
        asked.push((await request.json()) as MyActionsQuery)
        return HttpResponse.json(answer)
      }),
    )
    const { router } = renderRoute('/actions?forum=memo')
    const toolbar = await screen.findByRole('search', { name: 'Search and filter actions' })
    expect(await within(toolbar).findByRole('button', { name: 'Where from: Memos' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Actions' })
    expect(await within(table).findByText('Memo MEMO/2026/0412')).toBeInTheDocument()
    expect(within(table).getByText('New printers for the branches')).toBeInTheDocument()
    expect(asked.some((q) => q.origin === 'MEMO' && !q.forumId)).toBe(true)
    expect(router.state.location.search).toMatchObject({ forum: 'memo' })
  })
})
