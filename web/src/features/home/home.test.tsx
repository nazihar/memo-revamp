import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ActionSummary,
  ApprovalsDashboard,
  BoxItem,
  BoxPage,
  CommitteeWorkCounts,
  InboxItem,
  InboxPage,
  MeetingSummaryResponse,
  MyActionsResponse,
  MyForumResponse,
  TeamPage,
} from '@/api/generated/types.gen'
import { ENGLISH_FORMATS } from '@/lib/day'
import { orgToday } from '@/lib/org-today'
import {
  API_ORIGIN,
  committeeRequestsHandler,
  inboxSummaryHandler,
  myActionsQueryHandler,
  myCommitteeWorkHandler,
  myForumsHandler,
  myMeetingsHandler,
  myMemosHandler,
  myTasksHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { closesWords, dueWords } from './due'
import { dayPart, firstName, longDay } from './greeting'
import { boxMeetings } from './meetings'

const ME = signedInSession().user!.id
const MINUTE = 60_000
const DAY = 86_400_000
const from = (ms: number) => new Date(Date.now() + ms).toISOString()

const task = (id: string, subject: string, over: Partial<InboxItem> = {}): InboxItem => ({
  taskId: id,
  assignedAt: '2026-11-10T09:00:00Z',
  kind: 'DECIDE',
  memo: { id: `memo-${id}`, reference: 'CR/2026/0142', subject, restricted: false },
  round: 1,
  shared: false,
  stepName: 'Approve',
  action: 'APPROVE',
  watching: false,
  unread: false,
  ...over,
})

const memo = (id: string, subject: string, over: Partial<BoxItem> = {}): BoxItem => ({
  id,
  subject,
  reference: 'RSK/2026/0044',
  round: 1,
  status: 'IN_REVIEW',
  holders: [],
  updatedAt: from(-DAY),
  ...over,
})

const meeting = (over: Partial<MeetingSummaryResponse> = {}): MeetingSummaryResponse => ({
  id: 'g1',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  forumCode: 'BRC',
  kind: 'ORDINARY',
  label: 'BRC 4/2026',
  startsAt: from(2 * DAY),
  endsAt: from(2 * DAY + 60 * MINUTE),
  localStartsAt: '2026-11-12T10:00:00',
  localEndsAt: '2026-11-12T11:00:00',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  mode: 'IN_PERSON',
  location: 'Board room, 9th floor',
  status: 'SCHEDULED',
  relation: 'MEMBER',
  rsvp: null,
  ...over,
})

const report = (over: Partial<ApprovalsDashboard> = {}): ApprovalsDashboard => ({
  scope: 'me',
  from: '2026-08-24',
  to: '2026-11-17',
  overdue: 0,
  pendingByAge: [],
  pendingByPerson: [],
  cycleTimes: [],
  throughput: [],
  ...over,
})

const seat: MyForumResponse = {
  forumId: 'f1',
  name: 'Board Risk Committee',
  code: 'BRC',
  status: 'ACTIVE',
  role: 'MEMBER',
  voting: true,
  attributes: [],
  state: 'IN_OFFICE',
  startsOn: '2024-01-01',
  termNumber: 1,
  canOpen: true,
}

/** The person's own memos, by status. */
const boxHandler = (boxes: Record<string, BoxItem[]>) =>
  http.get(`${API_ORIGIN}/api/v1/memos`, ({ request }) =>
    HttpResponse.json<BoxPage>({ items: boxes[new URL(request.url).searchParams.get('status') ?? ''] ?? [] }),
  )

const reportHandler = (answer: (scope: string | null) => ApprovalsDashboard) =>
  http.get(`${API_ORIGIN}/api/v1/dashboards/approvals`, ({ request }) =>
    HttpResponse.json<ApprovalsDashboard>(answer(new URL(request.url).searchParams.get('scope'))),
  )

const failing = (path: string, method: 'get' | 'post' = 'get') =>
  http[method](`${API_ORIGIN}/api/v1${path}`, () =>
    HttpResponse.json({ type: 'about:blank', title: 'Error', status: 500, correlationId: 'ref-1' }, { status: 500 }),
  )

const figure = async (name: RegExp) =>
  within(await screen.findByRole('list', { name: 'Your figures' })).findByRole('link', { name })

/** The lines of Waiting for you, each as its cells' text. */
const lines = async () => {
  const list = await screen.findByRole('list', { name: 'Waiting for you' })
  return within(list)
    .getAllByRole('listitem')
    .map((li) => [...li.children].map((cell) => cell.textContent).join(' | '))
}

const sections = () =>
  within(screen.getByRole('main'))
    .getAllByRole('heading', { level: 2 })
    .map((h) => h.textContent)

beforeEach(() => {
  server.use(sessionHandler({ ...signedInSession(), today: orgToday() }), inboxSummaryHandler())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Home’s words', () => {
  const intl = createIntl({ locale: ENGLISH_FORMATS })
  const now = new Date(2026, 10, 17, 9, 0)
  const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString()

  it('greets by the hour and by the first word of the name, keeping a name whose first word ends in “.”', () => {
    expect([8, 13, 19].map((h) => dayPart(new Date(2026, 10, 17, h)))).toEqual(['morning', 'afternoon', 'evening'])
    expect(firstName('Farhana Akter')).toBe('Farhana')
    expect(firstName('Md. Abdul Karim')).toBe('Md. Abdul Karim')
    expect(longDay(intl, '2026-11-17')).toMatch(/^Tuesday,? 17 November 2026$/)
  })

  it('words what is due by the day', () => {
    expect(dueWords(intl, at(16, 15), now)).toBe('Overdue 1 day')
    expect(dueWords(intl, at(17, 8, 30), now)).toMatch(/^Overdue since 0?8:30/)
    expect(dueWords(intl, at(17, 17), now)).toMatch(/^Due today, (17:00|0?5:00 PM)$/)
    expect(dueWords(intl, at(18, 10), now)).toBe('Due tomorrow')
    expect(dueWords(intl, at(20, 10), now)).toBe('Due in 3 days')
    expect(dueWords(intl, at(28, 10), now)).toBe('Due 28 Nov')
  })

  it('words what closes by the day, and never as overdue', () => {
    expect(closesWords(intl, at(17, 8), now)).toBe('Closing now')
    expect(closesWords(intl, at(17, 17), now)).toMatch(/^Closes today, (17:00|0?5:00 PM)$/)
    expect(closesWords(intl, at(18, 10), now)).toBe('Closes tomorrow')
    expect(closesWords(intl, at(20, 10), now)).toBe('Closes in 3 days')
    expect(closesWords(intl, at(28, 10), now)).toBe('Closes 28 Nov')
  })
})

describe('Waiting for you', () => {
  it('is one list of everything, most urgent first, and the figure counts the same list', async () => {
    const action = (id: string, title: string, over: Partial<ActionSummary>): ActionSummary => ({
      id,
      title,
      dueRevisions: 0,
      priority: 'NORMAL',
      rag: { colour: 'GREEN', word: 'ON_TRACK' },
      sourceKind: 'MEMO',
      sourceLabel: 'M-1',
      status: 'OPEN',
      version: 1,
      ...over,
    })
    const counts: CommitteeWorkCounts = {
      triage: 3,
      unpublishedAgenda: 1,
      suggestionsToAnswer: 0,
      invitationsUndelivered: 0,
      actionsToVerify: 4,
      lateAwaitingChair: 0,
      draftActions: 0,
      minutesToCirculate: 0,
    }
    const actions: Partial<MyActionsResponse> = {
      items: [
        action('a1', 'Send the revised policy', { dueDate: '2020-01-01' }),
        action('a2', 'Check the ledger', { status: 'DONE_PENDING', dueDate: '2020-01-01' }),
        action('a3', 'Marked done by me', { status: 'DONE_PENDING' }),
      ],
      parts: { a1: 'MINE', a2: 'TO_VERIFY', a3: 'MINE' },
      total: 3,
    }
    server.use(
      myTasksHandler({
        items: [
          task('t1', 'Office lease extension', { action: 'RECOMMEND', dueAt: from(DAY) }),
          task('t2', 'Branch generator replacement', { dueAt: from(-2 * DAY) }),
          task('t3', 'Unit budget', { dueAt: from(30 * DAY), actingFor: { id: 'p9', name: 'N. Jahan' } }),
          task('t4', '', {
            memo: { id: 'x', reference: null, subject: null, restricted: true },
            dueAt: from(31 * DAY),
          }),
        ],
        nextCursor: null,
        total: 4,
        dueSoonBefore: from(2 * DAY),
      }),
      boxHandler({
        RETURNED: [
          memo('b1', 'Branch network risk review', {
            status: 'RETURNED',
            returned: { at: from(-DAY), by: { id: 'p1', name: 'Demo Director' }, remark: 'Add the Sylhet figures.' },
          }),
        ],
      }),
      http.get(`${API_ORIGIN}/api/v1/me/votes`, () =>
        HttpResponse.json({
          items: [
            {
              voteId: 'v1',
              meetingId: 'c1',
              itemId: 'i1',
              forumId: 'f1',
              kind: 'CIRCULATION',
              form: 'CIRCULAR_RESOLUTION',
              openedAt: from(-DAY),
              deadlineAt: from(1.01 * DAY),
            },
          ],
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/meetings/c1`, () =>
        HttpResponse.json({ ...meeting({ id: 'c1', kind: 'CIRCULATION' }), title: 'Credit line renewal' }),
      ),
      http.get(`${API_ORIGIN}/api/v1/me/review-rooms`, () =>
        HttpResponse.json({
          rooms: [
            {
              meetingId: 'rr1',
              title: 'Policy pack',
              committee: 'Board Risk Committee',
              pending: 2,
              closesAt: from(3 * DAY),
              timeZone: 'Asia/Dhaka',
            },
          ],
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/me/signatures`, () =>
        HttpResponse.json({
          items: [
            {
              slotId: 's1',
              requestId: 'q1',
              meetingId: 'g9',
              role: 'CHAIR',
              openedAt: from(-DAY),
              subject: { id: 'z', kind: 'MINUTES_RECORD', label: 'BRC 3/2026' },
            },
          ],
        }),
      ),
      myActionsQueryHandler(actions),
      myMeetingsHandler([
        meeting({
          id: 'g5',
          startsAt: from(5 * DAY),
          endsAt: from(5 * DAY + MINUTE),
          rsvp: { alternateAttends: false, canAnswer: true, capacity: 'MEMBER', stale: false },
        }),
        meeting({
          id: 'g8',
          status: 'HELD',
          startsAt: from(-6 * DAY),
          endsAt: from(-6 * DAY + MINUTE),
          minutes: { myAction: 'READ', state: 'CIRCULATED' },
        }),
      ]),
      myCommitteeWorkHandler({
        committees: [
          {
            forum: { id: 'f1', name: 'Board Risk Committee', code: 'BRC' },
            nextMeeting: { id: 'g1', startsAt: from(2 * DAY), timeZone: 'Asia/Dhaka' },
            counts,
          },
        ],
      }),
      committeeRequestsHandler([
        {
          id: 'cr1',
          version: 1,
          classificationId: 'c',
          committee: 'Board Risk Committee',
          forumId: 'f1',
          from: 'Demo Officer',
          title: 'Budget review',
          guests: [],
          items: 1,
          papers: 0,
          kind: 'BECOME',
          startsAt: from(4 * DAY),
          endsAt: from(4 * DAY + MINUTE),
          timeZone: 'Asia/Dhaka',
        },
      ]),
    )
    renderRoute('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Show all 15' }))
    const shown = await lines()
    const expected = [
      /^Complete \| Send the revised policy \| Overdue [\d,]+ days$/,
      /^Approve \| Branch generator replacement \| Overdue 2 days$/,
      /^Recommend \| Office lease extension \| Due tomorrow$/,
      /^Vote \| Credit line renewal \| Closes tomorrow$/,
      /^Publish the agenda \| Board Risk Committee, \d+ \w+ \| Meeting in 2 days$/,
      /^Review \| Policy packBoard Risk Committee \| Closes in 3 days$/,
      /^Answer a request \| Budget reviewDemo Officer asks Board Risk Committee to hold a meeting \| Meeting in 4 days$/,
      /^Will you attend\? \| Board Risk Committee, \d+ \w+ \| Meeting in 5 days$/,
      /^Sort papers \| Board Risk Committee: 3 new papers$/,
      /^Sign the minutes \| BRC 3\/2026 \| Since yesterday$/,
      /^Change and resubmit \| Branch network risk reviewDemo Director: “Add the Sylhet figures.” \| Sent back yesterday$/,
      /^Verify \| Check the ledger$/,
      /^Approve \| Unit budgetActing for N. Jahan \| Due \d+ \w+$/,
      /^Approve \| Restricted memo \| Due \d+ \w+$/,
      /^Read the minutes \| Board Risk Committee, \d+ \w+$/,
    ]
    expect(shown).toHaveLength(expected.length)
    expected.forEach((line, i) => {
      expect(shown[i]).toMatch(line)
    })
    expect(await figure(/^Waiting for you 15 2 overdue$/)).toHaveAttribute('href', '/#home-waiting')

    const list = screen.getByRole('list', { name: 'Waiting for you' })
    const href = (name: RegExp) => within(list).getByRole('link', { name }).getAttribute('href')
    expect(href(/^Branch generator/)).toBe('/memos/memo-t2')
    expect(href(/^Credit line/)).toBe('/meetings/c1')
    expect(href(/3 new papers/)).toBe('/committees/f1?tab=submissions')
    expect(href(/^Check the ledger/)).toBe('/actions/a2')
    expect(href(/^BRC 3/)).toBe('/meetings/g9/minutes')
    expect(within(list).queryByRole('link', { name: 'Restricted memo' })).toBeNull()
  })

  it('shows the first six, then all of them and back; the figure’s address opens them all', async () => {
    const items = Array.from({ length: 8 }, (_, i) => task(`t${String(i)}`, `Memo ${String(i)}`))
    server.use(myTasksHandler({ items, nextCursor: null, total: 8 }))
    const { unmount } = renderRoute('/')
    const all = await screen.findByRole('button', { name: 'Show all 8' })
    expect(await lines()).toHaveLength(6)
    expect(all).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(all)
    expect(await lines()).toHaveLength(8)
    await userEvent.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(await lines()).toHaveLength(6)
    unmount()

    renderRoute('/#home-waiting')
    expect(await screen.findByRole('button', { name: 'Show fewer' })).toBeVisible()
    expect(await lines()).toHaveLength(8)
  })

  it('counts the memos past those it reads, and says where they are', async () => {
    const items = Array.from({ length: 7 }, (_, i) => task(`t${String(i)}`, `Memo ${String(i)}`))
    server.use(myTasksHandler({ items, nextCursor: 'more', total: 120 }))
    renderRoute('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Show all 120' }))
    expect(screen.getByRole('link', { name: '113 more in Memos' })).toHaveAttribute('href', '/inbox')
  })

  it('says when nothing waits, with New memo filled, and leaves out the sections with nothing in them', async () => {
    renderRoute('/')
    expect(await screen.findByText('Nothing is waiting for you.')).toBeVisible()
    expect(await figure(/^Waiting for you 0 Nothing overdue$/)).toBeVisible()
    expect(await figure(/^Your memos in progress 0 Nothing in review$/)).toBeVisible()
    expect(await figure(/^Meetings this week 0 None planned$/)).toBeVisible()
    expect(sections()).toEqual(['Waiting for you', 'Go to'])
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'New memo' }).className).toContain('bg-primary')
    const goTo = screen.getByRole('navigation', { name: 'Go to' })
    expect(
      within(goTo)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Your drafts', 'Saved searches'])
    await expectNoA11yViolations(document.body)
  })

  it('says a read failed instead of counting without it, keeps the rest, and tries again', async () => {
    server.use(
      myTasksHandler({ items: [task('t1', 'Office lease extension')], nextCursor: null, total: 1 }),
      failing('/me/signatures'),
    )
    renderRoute('/')
    expect(await screen.findByText('Some of what waits for you could not be loaded.')).toBeVisible()
    expect(await lines()).toEqual(['Approve | Office lease extension'])
    expect(await figure(/^Waiting for you – Could not be loaded$/)).toBeVisible()
    server.use(http.get(`${API_ORIGIN}/api/v1/me/signatures`, () => HttpResponse.json({ items: [] })))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await figure(/^Waiting for you 1 Nothing overdue$/)).toBeVisible()
  })

  it('never says that nothing waits when the memos could not be read', async () => {
    server.use(failing('/inbox/tasks/query', 'post'))
    renderRoute('/')
    expect(await screen.findByText('Some of what waits for you could not be loaded.')).toBeVisible()
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull()
  })

  it('asks for the memos due first', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(`${API_ORIGIN}/api/v1/inbox/tasks/query`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<InboxPage>({ items: [task('t', 'Shared', { claimedBy: { id: ME, name: 'Me' } })] })
      }),
    )
    renderRoute('/')
    expect(await screen.findByText('Claimed by you')).toBeVisible()
    expect(bodies).toContainEqual({ sort: 'DUE', limit: 100 })
  })
})

describe('The figures and sections', () => {
  it('names the memos in progress, the longest wait first, with who has each', async () => {
    server.use(
      boxHandler({
        IN_REVIEW: [
          memo('v1', 'Credit policy update', {
            holders: [{ id: 'p', name: 'Demo Director' }],
            waitingSince: from(-2 * DAY),
          }),
          memo('v2', 'Risk appetite statement', {
            withForum: 'Management Credit Committee',
            waitingSince: from(-6 * DAY),
          }),
        ],
      }),
    )
    renderRoute('/')
    const section = await screen.findByRole('region', { name: 'Your memos in progress' })
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Risk appetite statementWith the Management Credit Committee for 6 days',
      'Credit policy updateWith Demo Director for 2 days',
    ])
    const target = '/inbox?tab=progress&part=wrote&status=review'
    expect(within(section).getByRole('link', { name: 'All 2' })).toHaveAttribute('href', target)
    expect(await figure(/^Your memos in progress 2 Longest wait: 6 days$/)).toHaveAttribute('href', target)
  })

  it('counts the meetings to come before the working week ends, and names the next ones', async () => {
    server.use(
      inboxSummaryHandler({ weekEndsAt: from(3 * DAY) }),
      myForumsHandler([seat]),
      myMeetingsHandler([
        meeting(),
        meeting({
          id: 'g2',
          forumId: null,
          forumName: null,
          label: null,
          title: 'Budget review with Finance',
          mode: 'ONLINE',
          location: null,
          startsAt: from(4 * DAY),
          endsAt: from(4 * DAY + MINUTE),
        }),
        meeting({ id: 'g3', status: 'CANCELLED' }),
        meeting({ id: 'g4', kind: 'CIRCULATION' }),
      ]),
    )
    renderRoute('/')
    expect(await figure(/^Meetings this week 1 Next: \w+day, \d+:\d\d/)).toHaveAttribute('href', '/me/meetings')
    const section = await screen.findByRole('region', { name: 'Coming up' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Board Risk CommitteeBoard room, 9th floor')
    expect(rows[1]).toHaveTextContent('Budget review with FinanceOnline')
    expect(await screen.findByRole('link', { name: 'Your committees' })).toHaveAttribute('href', '/committees')
  })

  it('shows a head what is overdue in their first unit, and everyone else how long decisions take', async () => {
    const scopes: (string | null)[] = []
    const answer = reportHandler((scope) => {
      scopes.push(scope)
      return scope === 'me'
        ? report({ decisionTime: { decided: 9, medianDays: 3 } })
        : report({ scope: scope ?? '', overdue: 7, unit: { id: 'u1', name: 'Credit Division' } })
    })
    server.use(
      answer,
      http.get(`${API_ORIGIN}/api/v1/inbox/team`, () =>
        HttpResponse.json<TeamPage>({ items: [], units: [{ id: 'u1', name: 'Credit Division' }] }),
      ),
    )
    const { unmount } = renderRoute('/')
    expect(await figure(/^Overdue in your team 7 Credit Division$/)).toHaveAttribute(
      'href',
      '/dashboards/approvals?scope=unit%3Au1',
    )
    expect(scopes).toEqual(['unit:u1'])
    unmount()

    server.resetHandlers()
    server.use(sessionHandler(signedInSession()), inboxSummaryHandler(), answer)
    renderRoute('/')
    expect(await figure(/^Decisions usually take 3 days Memos you’re part of, last 12 weeks$/)).toHaveAttribute(
      'href',
      '/dashboards/approvals?scope=me',
    )
  })

  it('says when there were no decisions, or that the report could not be read', async () => {
    const { unmount } = renderRoute('/')
    expect(await figure(/^Decisions usually take – No decisions in the last 12 weeks$/)).toBeVisible()
    unmount()
    server.use(failing('/dashboards/approvals'))
    renderRoute('/')
    expect(await figure(/^Decisions usually take – Could not be loaded$/)).toBeVisible()
  })

  it('counts the drafts beside their link', async () => {
    server.use(myMemosHandler({ items: [], nextCursor: null, total: 3 }))
    renderRoute('/')
    expect(await screen.findByRole('link', { name: 'Your drafts (3)' })).toHaveAttribute('href', '/inbox?tab=drafts')
  })

  it('on a phone, puts the figures after the list, with New memo at the top', async () => {
    media.phone = true
    server.use(myMeetingsHandler([meeting()]), boxHandler({ IN_REVIEW: [memo('v1', 'Credit policy update')] }))
    renderRoute('/')
    await screen.findByRole('region', { name: 'Coming up' })
    await screen.findByRole('region', { name: 'Your memos in progress' })
    expect(sections()).toEqual(['Waiting for you', 'Coming up', 'Your memos in progress', 'Go to'])
    const list = screen.getByRole('region', { name: 'Waiting for you' })
    const figures = screen.getByRole('list', { name: 'Your figures' })
    expect(list.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'New memo' })).toBeVisible()
    expect(await screen.findByRole('link', { name: 'See it in Memos' })).toBeVisible()
  })
})

describe('The meeting box', () => {
  const live = (over: Partial<MeetingSummaryResponse> = {}) =>
    meeting({ status: 'IN_PROGRESS', startsAt: from(-30 * MINUTE), endsAt: from(30 * MINUTE), ...over })

  it('is for the meetings under way the person is part of, and those about to start', () => {
    const now = Date.now()
    const ids = (...meetings: MeetingSummaryResponse[]) => boxMeetings(meetings, now).map((m) => m.id)
    expect(ids(live())).toEqual(['g1'])
    expect(ids(live({ endsAt: from(-60 * MINUTE) }))).toEqual(['g1'])
    expect(ids(live({ endsAt: from(-13 * 60 * MINUTE) }))).toEqual([])
    expect(ids(live({ relation: 'READER' }))).toEqual([])
    expect(ids(live({ kind: 'REVIEW' }))).toEqual([])
    expect(ids(meeting({ startsAt: from(16 * MINUTE) }))).toEqual([])
    expect(ids(meeting({ startsAt: from(14 * MINUTE) }), live({ id: 'now' }))).toEqual(['now', 'g1'])
    expect(ids(meeting({ startsAt: from(-10 * MINUTE), endsAt: from(20 * MINUTE) }))).toEqual(['g1'])
    expect(ids(meeting({ startsAt: from(14 * MINUTE), status: 'CANCELLED' }))).toEqual([])
  })

  it('says what is happening now and which item it is on, and leaves it out of Coming up', async () => {
    server.use(
      myMeetingsHandler([live()]),
      http.get(`${API_ORIGIN}/api/v1/meetings/g1/attendance`, () =>
        HttpResponse.json({ meetingId: 'g1', itemInProgress: { itemId: 'i3', seq: 3, startedAt: from(0) } }),
      ),
      http.get(`${API_ORIGIN}/api/v1/meetings/g1/agenda`, () =>
        HttpResponse.json({
          sections: [
            {
              items: [{ id: 'i1', subItems: [{ id: 'i3', number: '3', title: 'Credit line renewal', subItems: [] }] }],
            },
          ],
        }),
      ),
    )
    renderRoute('/')
    const box = await screen.findByRole('region', { name: 'Board Risk Committee' })
    expect(within(box).getByText('Happening now')).toBeVisible()
    expect(await within(box).findByText(/^Started at .+\. Now on item 3: Credit line renewal$/)).toBeVisible()
    const join = within(box).getByRole('link', { name: 'Join the meeting: Board Risk Committee' })
    expect(join).toHaveAttribute('href', '/meetings/g1')
    expect(screen.queryByRole('region', { name: 'Coming up' })).toBeNull()
    // Something needs the person: New memo steps back.
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'New memo' }).className).not.toContain(
      'bg-primary',
    )
  })

  it('says only when it started when the item is not on the reader’s agenda, or there is no committee', async () => {
    server.use(myMeetingsHandler([live({ forumId: null, forumName: null, title: 'Budget review' })]))
    renderRoute('/')
    const box = await screen.findByRole('region', { name: 'Budget review' })
    expect(within(box).getByText(/^Started at \d+:\d\d( [AP]M)?$/)).toBeVisible()
  })

  it('counts down to a meeting about to start, with its papers once they are out', async () => {
    server.use(
      myMeetingsHandler([
        meeting({ startsAt: from(9.5 * MINUTE), endsAt: from(60 * MINUTE), agendaRevision: 1 }),
        meeting({ id: 'g2', forumName: 'Audit Committee', startsAt: from(12.5 * MINUTE), endsAt: from(60 * MINUTE) }),
      ]),
    )
    renderRoute('/')
    const box = await screen.findByRole('region', { name: 'Board Risk Committee' })
    expect(within(box).getByText('Starts in 10 minutes')).toBeVisible()
    expect(within(box).getByText(/ to .+, Board room, 9th floor$/)).toBeVisible()
    expect(within(box).getByRole('link', { name: 'Open the papers: Board Risk Committee' })).toBeVisible()
    const other = screen.getByRole('region', { name: 'Audit Committee' })
    expect(within(other).getByRole('link', { name: 'Open the meeting: Audit Committee' })).toBeVisible()
  })

  it('comes by itself as the time passes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    server.use(myMeetingsHandler([meeting({ startsAt: from(15 * MINUTE + 5_000), endsAt: from(60 * MINUTE) })]))
    renderRoute('/')
    await screen.findByRole('region', { name: 'Coming up' })
    expect(screen.queryByText(/^Starts in/)).toBeNull()
    await vi.advanceTimersByTimeAsync(16_000)
    await waitFor(() => {
      expect(screen.getByText('Starts in 15 minutes')).toBeVisible()
    })
  })
})
