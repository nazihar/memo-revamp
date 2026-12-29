import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ActionSummary,
  DirectorMode,
  DirectorModeRequest,
  InboxItem,
  MeetingResponse,
  MeetingSummaryResponse,
  Me,
  MySession,
  MyBookResponse,
  MySignaturesPage,
  MyVotesResponse,
} from '@/api/generated/types.gen'
import {
  API_ORIGIN,
  directorModeHandler,
  myActionsHandler,
  myMeetingsHandler,
  myTasksHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

vi.mock('@/features/meetings/time', async (original) => ({
  ...(await original<typeof import('@/features/meetings/time')>()),
  viewerZone: () => 'Asia/Dhaka',
}))

const director: DirectorMode = { choice: 'AUTO', on: true, available: true, byDefault: true }

const summary = (over: Partial<MeetingSummaryResponse>): MeetingSummaryResponse => ({
  id: 'm1',
  forumId: 'f1',
  forumCode: 'BRD',
  forumName: 'Board of Directors',
  kind: 'ORDINARY',
  label: 'BRD 12/2026',
  status: 'SCHEDULED',
  relation: 'MEMBER',
  timeZone: 'Asia/Dhaka',
  startsAt: '2026-11-30T04:00:00Z',
  endsAt: '2026-11-30T07:00:00Z',
  localStartsAt: '2026-11-30T10:00:00',
  localEndsAt: '2026-11-30T13:00:00',
  mode: 'IN_PERSON',
  agendaRevision: 2,
  ...over,
})

const action = (over: Partial<ActionSummary>): ActionSummary => ({
  id: 'a1',
  committee: 'Board of Directors',
  forumId: 'f1',
  dueRevisions: 0,
  priority: 'NORMAL',
  rag: { colour: 'GREEN', word: 'ON_TRACK' },
  reference: 'BRD-A-7',
  sourceKind: 'DECISION',
  sourceLabel: 'BRD 10/2026',
  status: 'OPEN',
  title: 'Send the revised credit policy',
  version: 1,
  dueDate: '2026-11-27',
  ...over,
})

/** A circulation that waits for the reader's vote, as `GET /me/votes` and the meeting's read give it. */
const circulation: MeetingResponse = {
  ...summary({ id: 'c1', kind: 'CIRCULATION', form: 'APPROVAL', label: 'BRD C3/2026', title: 'Year-end limits' }),
  canManage: false,
  classificationId: 'k1',
  guests: [],
  typeVersion: 1,
  version: 3,
  endsAt: '2026-11-26T11:00:00Z',
}
const votes: MyVotesResponse = {
  items: [
    {
      voteId: 'v1',
      meetingId: 'c1',
      itemId: 'i1',
      forumId: 'f1',
      kind: 'CIRCULATION',
      form: 'APPROVAL',
      openedAt: '2026-11-21T05:00:00Z',
      deadlineAt: '2026-11-26T11:00:00Z',
    },
  ],
}
const signatures: MySignaturesPage = {
  items: [
    {
      meetingId: 'm0',
      openedAt: '2026-11-20T05:00:00Z',
      requestId: 'r1',
      role: 'CHAIR',
      slotId: 's1',
      subject: { id: 'x1', kind: 'MINUTES_RECORD', label: 'BRD 10/2026' },
    },
  ],
}

const ready: MyBookResponse = {
  state: 'READY',
  copy: { copyId: 'cp1', revision: 2, pages: 64, issuedAt: '2026-11-22T06:00:00Z', current: true, items: [] },
  versions: [],
  policy: { members: 'READ_ONLY', idleMinutes: 15 },
}

function reads(
  over: {
    meetings?: MeetingSummaryResponse[]
    votes?: MyVotesResponse
    signatures?: MySignaturesPage | 'fail'
    actions?: ActionSummary[]
  } = {},
) {
  server.use(
    myMeetingsHandler(over.meetings ?? []),
    myActionsHandler({ items: over.actions ?? [] }),
    http.get(`${API}/me/votes`, () => HttpResponse.json<MyVotesResponse>(over.votes ?? { items: [] })),
    http.get(`${API}/meetings/c1`, () => HttpResponse.json<MeetingResponse>(circulation)),
    http.get(`${API}/me/signatures`, () =>
      over.signatures === 'fail'
        ? HttpResponse.json({ status: 500, title: 'Server error' }, { status: 500 })
        : HttpResponse.json<MySignaturesPage>(over.signatures ?? { items: [] }),
    ),
    http.get(`${API}/meetings/:meetingId/book/mine`, ({ params }) =>
      HttpResponse.json<MyBookResponse>(params.meetingId === 'm9' ? { state: 'NONE' } : ready),
    ),
  )
}

/** My account's own reads: the person and their devices. */
function account() {
  server.use(
    http.get(`${API}/me`, () =>
      HttpResponse.json<Me>({
        id: 'u1',
        displayName: 'Nadia Karim',
        email: 'nadia@bank.example',
        mfaEnrolled: true,
        tenantAdmin: false,
      }),
    ),
    http.get(`${API}/me/sessions`, () => HttpResponse.json<MySession[]>([])),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-24T05:00:00Z'))
  server.use(sessionHandler({ ...signedInSession(), today: '2026-11-24' }), directorModeHandler(director))
})

afterEach(() => {
  vi.useRealTimers()
  document.documentElement.removeAttribute('data-mode')
})

const waiting = () => screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })

describe('director Home (E08 T4, board D2)', () => {
  it('lists what waits most pressing first: votes, signatures, replies, minutes, then actions', async () => {
    reads({
      votes,
      signatures,
      actions: [action({ dueDate: '2026-11-20', rag: { colour: 'RED', word: 'OVERDUE' } })],
      meetings: [
        summary({ id: 'm2', rsvp: { canAnswer: true, stale: false, alternateAttends: false, capacity: 'MEMBER' } }),
        summary({
          id: 'm0',
          label: 'BRD 10/2026',
          status: 'HELD',
          startsAt: '2026-10-20T04:00:00Z',
          endsAt: '2026-10-20T07:00:00Z',
          minutes: { myAction: 'CONFIRM', state: 'CIRCULATED' },
        }),
      ],
    })
    const { container } = renderRoute('/')
    const list = await waiting()
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(5)
      // The approval's reference and committee come with a read of their own.
      expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(
        /^Vote.*Vote on the approval BRD C3\/2026 of Board of Directors by Thu, 26 Nov/,
      )
    })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[1]).toHaveTextContent('Sign the minutes: BRD 10/2026')
    expect(within(rows[1]!).getByRole('link', { name: 'Sign BRD 10/2026' })).toHaveAttribute(
      'href',
      '/meetings/m0/minutes',
    )
    expect(rows[2]).toHaveTextContent('Will you attend')
    // The chair's minutes row: approve, with Open to the minutes page.
    expect(rows[3]).toHaveTextContent('Approve the minutes of')
    expect(within(rows[3]!).getByRole('link', { name: /The minutes of/ })).toHaveAttribute(
      'href',
      '/meetings/m0/minutes',
    )
    expect(rows[4]).toHaveTextContent('1 of your actions is overdue')
    expect(within(rows[4]!).getByRole('link', { name: 'My actions' })).toHaveAttribute('href', '/director/actions')

    const next = await screen.findByRole('list', { name: 'Your next meetings' })
    expect(await within(next).findByText(/^Revision 2 · 64 pages · issued/)).toBeInTheDocument()
    expect(within(next).getByRole('link', { name: /Open the book of/ })).toHaveAttribute(
      'href',
      '/meetings/m2?copy=mine',
    )
    await expectNoA11yViolations(container)
  })

  it('lists the memos to decide after the votes: what is asked, when it is due, and Open to the memo (item 34)', async () => {
    reads({ votes, signatures })
    const task = (id: string, over: Partial<InboxItem> = {}): InboxItem => ({
      taskId: id,
      action: 'APPROVE',
      assignedAt: '2026-11-20T05:00:00Z',
      kind: 'DECIDE',
      memo: {
        id: `memo-${id}`,
        reference: 'CR-12/2026',
        restricted: false,
        subject: 'Term loan for Karnaphuli Shipping',
      },
      round: 1,
      shared: false,
      unread: true,
      watching: false,
      ...over,
    })
    server.use(
      myTasksHandler({
        items: [
          task('t1', { dueAt: '2026-11-25T11:00:00Z', actingFor: { id: 'u9', name: 'Abdul Kader' } }),
          task('t2', { action: 'ANSWER', kind: 'CLARIFY', memo: { id: 'x2', restricted: false, subject: 'Rent' } }),
          task('t3', { memo: { id: 'x3', restricted: true } }),
        ],
        total: 5,
      }),
    )
    const { container } = renderRoute('/')
    const list = await waiting()
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[1]).toHaveTextContent('Approve the memo: Term loan for Karnaphuli Shipping')
    expect(rows[1]).toHaveTextContent(/CR-12\/2026.? · Due tomorrow · Acting for Abdul Kader/)
    expect(
      within(rows[1]!).getByRole('link', { name: 'Open the memo Term loan for Karnaphuli Shipping' }),
    ).toHaveAttribute('href', '/memos/memo-t1')
    expect(rows[2]).toHaveTextContent('Answer a question on the memo: Rent')
    // A memo the reader may no longer see: no name, no way in.
    expect(rows[3]).toHaveTextContent('Restricted memo')
    expect(within(rows[3]!).queryByRole('link')).toBeNull()
    expect(rows[4]).toHaveTextContent('2 more memos are waiting for you')
    expect(within(rows[4]!).getByRole('link', { name: 'All memos' })).toHaveAttribute('href', '/inbox')
    expect(rows[5]).toHaveTextContent('Sign the minutes: BRD 10/2026')
    await expectNoA11yViolations(container)
  })

  it('says that something could not be loaded when the memos fail, and shows the rest', async () => {
    reads({ votes })
    server.use(
      http.post(`${API}/inbox/tasks/query`, () =>
        HttpResponse.json({ status: 500, title: 'Server error' }, { status: 500 }),
      ),
    )
    renderRoute('/')
    const section = await screen.findByRole('region', { name: 'Waiting for you' }, { timeout: 10_000 })
    expect(await within(section).findByText('What is waiting for you could not be loaded.')).toBeInTheDocument()
    expect(await within(section).findByText(/Vote on the approval BRD C3\/2026/)).toBeInTheDocument()
  })

  it('says when nothing waits and no meeting is coming up', async () => {
    reads()
    renderRoute('/')
    expect(await screen.findByText('Nothing is waiting for you.', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(await screen.findByText('No meetings are coming up.')).toBeInTheDocument()
  })

  it('shows a failed read as the section’s error with Try again, and the other sections still show', async () => {
    reads({ signatures: 'fail', votes, meetings: [summary({ id: 'm2' })] })
    renderRoute('/')
    const section = await screen.findByRole('region', { name: 'Waiting for you' }, { timeout: 10_000 })
    expect(await within(section).findByText('What is waiting for you could not be loaded.')).toBeInTheDocument()
    expect(within(section).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    // What the other reads gave still shows under the error (review S1).
    const list = await within(section).findByRole('list', { name: 'Waiting for you' })
    expect(await within(list).findByText(/Vote on the approval BRD C3\/2026/)).toBeInTheDocument()
    expect(await screen.findByRole('list', { name: 'Your next meetings' })).toBeInTheDocument()
  })

  it('reads the meetings again on Try again when they alone failed (review S1)', async () => {
    let fail = true
    reads({ votes })
    server.use(
      http.get(`${API}/me/meetings`, () =>
        fail
          ? HttpResponse.json({ status: 500, title: 'Server error' }, { status: 500 })
          : HttpResponse.json<MeetingSummaryResponse[]>([summary({ id: 'm2' })]),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/')
    const section = await screen.findByRole('region', { name: 'Waiting for you' }, { timeout: 10_000 })
    expect(
      await within(section).findByText('What is waiting for you could not be loaded.', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    fail = false
    await user.click(within(section).getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(within(section).queryByText('What is waiting for you could not be loaded.')).toBeNull()
    })
    expect(await screen.findByRole('list', { name: 'Your next meetings' })).toBeInTheDocument()
  })

  it('leaves circulations out of Your next meetings (review N11)', async () => {
    reads({ meetings: [summary({ id: 'c9', kind: 'CIRCULATION', label: 'BRD C4/2026' })] })
    renderRoute('/')
    expect(await screen.findByText('No meetings are coming up.', {}, { timeout: 10_000 })).toBeInTheDocument()
  })
})

describe('Board books (E08 T4, board D3)', () => {
  it('lists the books coming up and in the past 30 days; Show earlier meetings moves from back 90 days', async () => {
    const froms: (string | null)[] = []
    reads()
    server.use(
      http.get(`${API}/me/meetings`, ({ request }) => {
        froms.push(new URL(request.url).searchParams.get('from'))
        return HttpResponse.json<MeetingSummaryResponse[]>([
          summary({ id: 'm1', label: 'BRD 12/2026' }),
          summary({ id: 'm9', label: 'BRD 13/2026' }),
          summary({
            id: 'm0',
            label: 'BRD 11/2026',
            status: 'HELD',
            startsAt: '2026-11-10T04:00:00Z',
            endsAt: '2026-11-10T07:00:00Z',
          }),
        ])
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/director/books')
    const coming = await screen.findByRole('list', { name: 'Coming up' }, { timeout: 10_000 })
    expect(
      await within(coming).findByRole('link', { name: 'Open the book of Board of Directors — BRD 12/2026' }),
    ).toHaveAttribute('href', '/meetings/m1?copy=mine')
    // No book for this reader: no row.
    expect(within(coming).getAllByRole('listitem')).toHaveLength(1)
    const past = screen.getByRole('list', { name: 'Past 30 days' })
    expect(
      await within(past).findByRole('link', { name: 'Open the book of Board of Directors — BRD 11/2026' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Showing meetings since 25 October 2026.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Show earlier meetings' }))
    expect(await screen.findByRole('heading', { name: 'Past 120 days' })).toBeInTheDocument()
    expect(froms.at(-1)).toBe('2026-07-27')
    expect(froms[0]).toBeNull()
  })
})

describe('Board books: empty lines and the bound on book/mine (review S5)', () => {
  it('says so when no meeting listed has a book for the reader, and reads at most 3 books at once', async () => {
    let reading = 0
    let most = 0
    const asked: string[] = []
    reads()
    const held = Array.from({ length: 7 }, (_, n) =>
      summary({
        id: `p${n}`,
        label: `BRD ${n + 1}/2026`,
        status: 'HELD',
        startsAt: `2026-11-${String(10 + n).padStart(2, '0')}T04:00:00Z`,
        endsAt: `2026-11-${String(10 + n).padStart(2, '0')}T07:00:00Z`,
      }),
    )
    server.use(
      myMeetingsHandler([summary({ id: 'm9', label: 'BRD 13/2026' }), ...held]),
      http.get(`${API}/meetings/:meetingId/book/mine`, async ({ params }) => {
        reading += 1
        most = Math.max(most, reading)
        asked.push(String(params.meetingId))
        await new Promise((resolve) => setTimeout(resolve, 30))
        reading -= 1
        return HttpResponse.json<MyBookResponse>({ state: 'NONE' })
      }),
    )
    renderRoute('/director/books')
    // The meeting coming up has no book for this reader: the empty line, not an empty list.
    expect(
      await screen.findByText('No book is ready for a meeting coming up.', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(await screen.findByText('No books in this period.', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Coming up' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Past 30 days' })).toBeNull()
    expect(new Set(asked).size).toBe(8)
    expect(most).toBeLessThanOrEqual(3)
  })
})

describe('Votes and signatures (E08 T4, board D4)', () => {
  it('says when nothing waits', async () => {
    reads()
    renderRoute('/director/votes')
    expect(
      await screen.findByText('No votes or signatures are waiting for you.', {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
  })

  it('holds the votes’ place while they load, so the signatures do not show alone (review N3)', async () => {
    reads({ signatures })
    server.use(
      http.get(`${API}/me/votes`, async () => {
        await delay('infinite')
        return HttpResponse.json<MyVotesResponse>({ items: [] })
      }),
    )
    renderRoute('/director/votes')
    const signs = await screen.findByRole('list', { name: 'Signatures waiting' }, { timeout: 10_000 })
    expect(signs).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('shows the votes card and the signatures waiting', async () => {
    reads({ votes, signatures })
    const { container } = renderRoute('/director/votes')
    expect(
      await screen.findByRole('region', { name: 'Votes waiting for you' }, { timeout: 10_000 }),
    ).toBeInTheDocument()
    // The circulation's title, once its meeting is read (the row's link is named by it).
    expect(await screen.findByRole('link', { name: 'Year-end limits' })).toBeInTheDocument()
    const signs = await screen.findByRole('list', { name: 'Signatures waiting' })
    expect(within(signs).getByRole('link', { name: 'Sign BRD 10/2026' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})

describe('My actions (E08 T4, board D5)', () => {
  it('lists open actions as cards and those marked done under Done', async () => {
    reads({
      actions: [
        action({}),
        action({
          id: 'a2',
          title: 'Brief the auditors',
          status: 'DONE_PENDING',
          rag: { colour: 'BLUE', word: 'TO_VERIFY' },
        }),
      ],
    })
    const user = userEvent.setup()
    const { container } = renderRoute('/director/actions')
    const open = await screen.findByRole('list', { name: 'Open' }, { timeout: 10_000 })
    expect(within(open).getAllByRole('listitem')).toHaveLength(1)
    expect(within(open).getByRole('link', { name: 'Open Send the revised credit policy' })).toHaveAttribute(
      'href',
      '/actions/a1',
    )
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('tab', { name: 'Done' }))
    const done = await screen.findByRole('list', { name: 'Done' })
    expect(within(done).getByText('Brief the auditors')).toBeInTheDocument()
  })
})

describe('My account (E08 T4, board D6)', () => {
  it('selects with the radios and saves on Save my choice, says so, and the frame switches', async () => {
    const puts: DirectorModeRequest['choice'][] = []
    reads()
    account()
    server.use(
      http.put(`${API}/me/director-mode`, async ({ request }) => {
        const { choice } = (await request.json()) as DirectorModeRequest
        puts.push(choice)
        return HttpResponse.json<DirectorMode>({ ...director, choice, on: choice !== 'OFF' })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/director/account')
    const looks = await screen.findByRole('group', { name: 'How memo looks for you' }, { timeout: 10_000 })
    expect(within(looks).getByRole('radio', { name: /Let memo choose/ })).toBeChecked()
    await expectNoA11yViolations(container)
    expect(screen.getByRole('navigation', { name: 'Places' })).toBeInTheDocument()
    // Arrowing through the radios only selects (WCAG 3.2.2, review S3): nothing is saved, the frame stays.
    within(looks)
      .getByRole('radio', { name: /Let memo choose/ })
      .focus()
    await user.keyboard('{ArrowUp}')
    expect(within(looks).getByRole('radio', { name: /^Full view/ })).toBeChecked()
    await user.keyboard('{ArrowDown}')
    await user.click(within(looks).getByRole('radio', { name: /^Full view/ }))
    expect(puts).toEqual([])
    expect(screen.getByRole('navigation', { name: 'Places' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save my choice' }))
    // The place mounts again in the full frame; the line and the focus come with it.
    await waitFor(() => {
      expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
    })
    expect(puts).toEqual(['OFF'])
    expect(await screen.findByText('Saved. memo now shows Full view.')).toHaveAttribute('role', 'status')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save my choice' })).toHaveFocus()
    })
  })

  it('does not offer Simple view to someone who may not choose it, and shows what they have (review N1)', async () => {
    reads()
    account()
    // Chose ON, then the last seat ended: the full view is what they have.
    server.use(directorModeHandler({ choice: 'ON', on: false, available: false, byDefault: false }))
    renderRoute('/director/account')
    const looks = await screen.findByRole('group', { name: 'How memo looks for you' }, { timeout: 10_000 })
    expect(within(looks).queryByRole('radio', { name: /^Simple view/ })).toBeNull()
    expect(within(looks).getByRole('radio', { name: /^Full view/ })).toBeChecked()
    expect(screen.queryByRole('button', { name: 'Save my choice' })).toBeNull()
  })

  it('changes the language only on Save language and theme', async () => {
    reads()
    account()
    const user = userEvent.setup()
    renderRoute('/director/account')
    const language = await screen.findByRole('radiogroup', { name: 'Language' }, { timeout: 10_000 })
    await user.click(within(language).getByRole('radio', { name: 'العربية' }))
    expect(document.documentElement.dir).not.toBe('rtl')
    await user.click(screen.getByRole('button', { name: 'Save language and theme' }))
    await waitFor(() => {
      expect(document.documentElement.dir).toBe('rtl')
    })
  })

  it('does not offer Let memo choose to someone memo would show Full view', async () => {
    reads()
    account()
    server.use(directorModeHandler({ choice: 'ON', on: true, available: true, byDefault: false }))
    renderRoute('/director/account')
    const looks = await screen.findByRole('group', { name: 'How memo looks for you' }, { timeout: 10_000 })
    expect(within(looks).getAllByRole('radio')).toHaveLength(2)
    expect(within(looks).getByRole('radio', { name: /^Simple view/ })).toBeChecked()
  })
})
