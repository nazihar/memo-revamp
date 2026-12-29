import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type {
  AnalyticsSummaryResponse,
  CommitteeDetailResponse,
  CommitteeSummaryResponse,
  MemberAttendanceResponse,
  MyAccess,
  MyForumResponse,
  ReportLimitsView,
} from '@/api/generated/types.gen'
import { navigationGroups } from '@/app/navigation'
import { holdsCommitteeSeat, viewerOf } from '@/features/auth/session'
import { API_ORIGIN, myForumsHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { presetRange } from './period'
import { sortMembers } from './words'

const BRC = '01900000-0000-7000-8000-00000000b0c1'
const MCC = '01900000-0000-7000-8000-00000000b0c2'

const brc: CommitteeSummaryResponse = {
  forumId: BRC,
  code: 'BRC',
  name: 'Board Risk Committee',
  shortName: 'BRC',
  access: 'FULL',
  attendance: { heldMeetings: 12, expected: 60, attended: 55, ratePercent: 92 },
  actions: {
    overdue: 3,
    overdue1To30: 1,
    overdue31To90: 1,
    overdueOver90: 1,
    overdueOverLimit: 1,
    overdueRevised: 2,
    closed: 18,
    closedByOriginalDate: 12,
    closedByAgreedDate: 16,
    closedByOriginalPercent: 67,
    closedByAgreedPercent: 89,
  },
  timeToDecision: {
    decisions: 24,
    medianDays: 18,
    p90Days: 41,
    medianWorkingDays: 13,
    p90WorkingDays: 29,
    enough: true,
  },
  deferrals: { decisions: 27, deferred: 3, deferredPercent: 11, deferredTwice: 1 },
  papers: { meetings: 12, withDeadline: 12, onTime: 10, onTimePercent: 83, lateItems: 2, latePapers: 4 },
}

const mcc: CommitteeSummaryResponse = {
  ...brc,
  forumId: MCC,
  code: 'MCC',
  name: 'Management Credit Committee',
  shortName: 'MCC',
  access: 'MEMBER',
  attendance: { heldMeetings: 0, expected: 0, attended: 0, ratePercent: null },
  timeToDecision: {
    decisions: 3,
    medianDays: null,
    p90Days: null,
    medianWorkingDays: null,
    p90WorkingDays: null,
    enough: false,
  },
  actions: { ...brc.actions, overdue: 0, overdue1To30: 0, overdue31To90: 0, overdueOver90: 0, overdueOverLimit: 0 },
  papers: { meetings: 0, withDeadline: 0, onTime: 0, onTimePercent: null, lateItems: null, latePapers: null },
}

const limits = { attendancePercent: 75, papersPercent: 75, overdueDays: 90 }

const summary: AnalyticsSummaryResponse = { from: '2025-11-23', to: '2026-11-22', limits, committees: [mcc, brc] }

const member = (over: Partial<MemberAttendanceResponse>): MemberAttendanceResponse => ({
  userId: 'u1',
  name: 'Dr F. Karim',
  role: 'CHAIR',
  seatFrom: '2025-11-23',
  seatTo: '2026-11-22',
  expected: 12,
  attended: 12,
  inPerson: 11,
  remote: 1,
  joinedLate: 0,
  leftEarly: 0,
  apologies: 0,
  absent: 0,
  byAlternate: 0,
  ratePercent: 100,
  meetings: [],
  ...over,
})

const haque = member({
  userId: 'u2',
  name: 'Ms N. Haque',
  role: 'MEMBER',
  attended: 10,
  inPerson: 7,
  remote: 3,
  apologies: 1,
  absent: 1,
  byAlternate: 1,
  ratePercent: 83,
  meetings: [
    {
      meetingId: 'm1',
      date: '2026-01-15',
      attendance: 'IN_PERSON',
      byAlternate: false,
      joinedLate: true,
      leftEarly: false,
    },
    {
      meetingId: 'm2',
      date: '2026-02-12',
      attendance: 'APOLOGIES',
      byAlternate: true,
      joinedLate: false,
      leftEarly: false,
    },
    {
      meetingId: 'm3',
      date: '2026-03-12',
      attendance: 'ABSENT',
      byAlternate: false,
      joinedLate: false,
      leftEarly: false,
    },
  ],
})

const ahmed = member({
  userId: 'u3',
  name: 'Mr R. Ahmed',
  role: 'MEMBER',
  seatFrom: '2026-07-01',
  expected: 6,
  attended: 6,
  inPerson: 6,
  remote: 0,
  ratePercent: 100,
})

const detail: CommitteeDetailResponse = {
  forumId: BRC,
  code: 'BRC',
  name: 'Board Risk Committee',
  shortName: 'BRC',
  access: 'FULL',
  from: '2025-11-23',
  to: '2026-11-22',
  attendance: {
    summary: brc.attendance,
    members: [haque, member({}), ahmed],
    ownRowOnly: false,
    membersOmitted: false,
  },
  actions: {
    summary: brc.actions,
    owners: [
      {
        ownerUserId: null,
        ownerPositionId: 'p1',
        holderUserId: 'h1',
        ownerName: 'Head of Treasury',
        holderName: 'A. Karim',
        overdue: 2,
        days1To30: 1,
        days31To90: 1,
        over90: 0,
        revised: 1,
      },
    ],
  },
  timeToDecision: {
    overall: { decisions: 46, medianDays: 18, p90Days: 41, medianWorkingDays: 13, p90WorkingDays: 29, enough: true },
    byQuarter: [
      {
        quarter: '2026-Q1',
        timing: { decisions: 11, medianDays: 21, p90Days: 44, medianWorkingDays: 15, p90WorkingDays: 31, enough: true },
      },
      {
        quarter: '2026-Q2',
        timing: { decisions: 3, medianDays: 16, p90Days: 20, medianWorkingDays: 12, p90WorkingDays: 14, enough: false },
      },
    ],
    byMemoType: [
      {
        memoTypeId: 't1',
        memoTypeName: 'Credit proposal',
        timing: { decisions: 19, medianDays: 22, p90Days: 40, medianWorkingDays: 16, p90WorkingDays: 28, enough: true },
      },
    ],
  },
  deferrals: {
    overall: { decisions: 46, deferred: 5, deferredPercent: 11, deferredTwice: 1 },
    byQuarter: [
      { quarter: '2026-Q1', deferrals: { decisions: 11, deferred: 2, deferredPercent: 18, deferredTwice: 0 } },
    ],
  },
  papers: {
    summary: brc.papers,
    meetings: [
      {
        meetingId: 'm1',
        label: 'BRC 1/2026',
        date: '2026-01-15',
        onTime: true,
        lateItems: 0,
        latePapers: 0,
        expected: 5,
        attended: 5,
      },
      {
        meetingId: 'm2',
        label: null,
        date: '2026-02-12',
        onTime: false,
        lateItems: 1,
        latePapers: 2,
        expected: 5,
        attended: 4,
      },
    ],
  },
}

/** `GET /analytics/committees`, keeping each request's query. */
function summaryHandler(answer: AnalyticsSummaryResponse | number = summary) {
  const queries: URLSearchParams[] = []
  server.use(
    http.get(`${API_ORIGIN}/api/v1/analytics/committees`, ({ request }) => {
      queries.push(new URL(request.url).searchParams)
      if (typeof answer === 'number') {
        return HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            title: 'Refused',
            status: answer,
            errors: answer === 422 ? [{ field: 'from', code: 'RANGE', message: 'A period of at most 10 years.' }] : [],
          },
          { status: answer },
        )
      }
      return HttpResponse.json<AnalyticsSummaryResponse>(answer)
    }),
  )
  return queries
}

function detailHandler(answer: CommitteeDetailResponse = detail) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/analytics/committees/:forumId`, ({ params }) =>
      params.forumId === answer.forumId
        ? HttpResponse.json<CommitteeDetailResponse>(answer)
        : HttpResponse.json({ title: 'Not found', status: 404 }, { status: 404 }),
    ),
  )
}

const rows = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((r) => r.textContent)

const overviewTable = () => screen.findByRole('table', { name: 'Committee reports' })
const row = (table: HTMLElement, name: RegExp) => within(table).getByRole('row', { name })

beforeEach(() => {
  server.use(sessionHandler(signedInSession()))
})

describe('committee analytics overview (flow AU)', () => {
  it('says what needs attention, then lists the committees with four figures, problems first and marked', async () => {
    const queries = summaryHandler()
    const { container } = renderRoute('/analytics/committees?period=2y')

    const table = await overviewTable()
    expect(queries[0]?.get('from')).toBe(presetRange('2y').from)
    expect(
      screen.getByText('How your committees are doing: attendance, papers, decisions and actions.'),
    ).toBeInTheDocument()
    expect(screen.getByText('2 committees · 23 Nov 2025 – 22 Nov 2026')).toBeInTheDocument()

    const box = screen.getByRole('region', { name: 'Needs attention' })
    expect(
      within(box)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Board Risk Committee: 1 action is overdue for more than 90 days.See actions (Board Risk Committee)'])
    expect(within(box).getByRole('link')).toHaveAttribute('href', `/analytics/committees/${BRC}?period=2y&tab=actions`)

    expect(rows(table)).toEqual([
      'CommitteeAttendancePapers on timeDecisions usually takeOverdue actions',
      'Board Risk Committee12 meetings held92%10 of 1218 days3, of which 1 for over 90 days (needs attention)',
      'Management Credit CommitteeNo meeting heldNoneNoneToo few to showNone',
    ])
    expect(within(table).getByRole('link', { name: 'Board Risk Committee' })).toHaveAttribute(
      'href',
      `/analytics/committees/${BRC}?period=2y`,
    )
    expect(
      screen.getByText(
        'Counts only the meetings, decisions and actions you can see. Deferred items and actions closed on time are on each committee’s own page.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Marked when attendance is below 75%, papers on time are below 75%, or an action is overdue for more than 90 days.',
      ),
    ).toBeInTheDocument()
    // The limits are the organisation's: a member reads them, and only forums.manage changes them.
    expect(screen.queryByRole('button', { name: 'Change the limits' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('names low attendance and late papers, by the limits the organisation set', async () => {
    const low = (name: string, rate: number, onTime: number, over: Partial<CommitteeSummaryResponse> = {}) => ({
      ...brc,
      forumId: `f-${name}`,
      name,
      attendance: { ...brc.attendance, ratePercent: rate },
      actions: { ...brc.actions, overdue: 2, overdueOverLimit: 0 },
      papers: { ...brc.papers, withDeadline: 10, onTime, onTimePercent: onTime * 10 },
      ...over,
    })
    summaryHandler({
      ...summary,
      limits: { attendancePercent: 80, papersPercent: 60, overdueDays: 30 },
      committees: [
        low('Audit', 80, 6),
        low('Credit', 79, 6),
        low('Estates', 90, 5),
        low('Risk', 65, 4, { actions: { ...brc.actions, overdue: 3, overdueOverLimit: 3 } }),
      ],
    })
    renderRoute('/analytics/committees')
    const table = await overviewTable()
    const box = screen.getByRole('region', { name: 'Needs attention' })
    expect(
      within(box)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Risk: 3 actions are overdue for more than 30 days.See actions (Risk)',
      'Risk: attendance is 65%, and papers were late for 6 of 10 meetings.See meetings (Risk)',
      'Credit: attendance is 79%.See attendance (Credit)',
      'Estates: papers were late for 5 of 10 meetings.See meetings (Estates)',
    ])
    // At a limit is not past it.
    expect(rows(table).slice(1)).toEqual([
      'Risk12 meetings held65% (needs attention)4 of 10 (needs attention)18 days3, all for over 30 days (needs attention)',
      'Credit12 meetings held79% (needs attention)6 of 1018 days2',
      'Estates12 meetings held90%5 of 10 (needs attention)18 days2',
      'Audit12 meetings held80%6 of 1018 days2',
    ])
  })

  it('says so when nothing needs attention', async () => {
    summaryHandler({ ...summary, committees: [mcc] })
    renderRoute('/analytics/committees')
    expect(await screen.findByText('Nothing needs attention.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Needs attention' })).not.toBeInTheDocument()
  })

  it('lets forums.manage change the limits, checking them and refusing a change made meanwhile', async () => {
    const user = userEvent.setup()
    const queries = summaryHandler()
    const saves: { version: string | null; body: unknown }[] = []
    let stale = true
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
        HttpResponse.json<MyAccess>({
          permissions: [{ key: 'forums.manage', tenantWide: true, scopeUnitIds: [] }],
          clearance: { rank: 0, name: 'Public' },
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/admin/report-limits`, () =>
        HttpResponse.json<ReportLimitsView>({ limits, version: 4 }),
      ),
      http.put(`${API_ORIGIN}/api/v1/admin/report-limits`, async ({ request }) => {
        saves.push({ version: request.headers.get('If-Match'), body: await request.json() })
        return stale
          ? HttpResponse.json({ type: 'about:blank', title: 'Conflict', status: 409 }, { status: 409 })
          : HttpResponse.json<ReportLimitsView>({ limits, version: 5 })
      }),
    )
    renderRoute('/analytics/committees')
    await user.click(await screen.findByRole('button', { name: 'Change the limits' }))
    const dialog = await screen.findByRole('dialog', { name: 'When a figure needs attention' })
    const days = await within(dialog).findByRole('textbox', { name: /^Actions overdue for more than/ })
    expect(days).toHaveValue('90')
    await user.clear(days)
    await user.type(days, '400')
    await user.click(within(dialog).getByRole('button', { name: 'Save the limits' }))
    expect(await within(dialog).findByText('Between 1 and 365.')).toBeInTheDocument()
    expect(saves).toEqual([])

    await user.clear(days)
    await user.type(days, '60')
    await user.click(within(dialog).getByRole('button', { name: 'Save the limits' }))
    expect(await within(dialog).findByText(/^Someone else changed the limits meanwhile/)).toBeInTheDocument()

    stale = false
    const asked = queries.length
    await user.click(within(dialog).getByRole('button', { name: 'Save the limits' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(saves.at(-1)).toEqual({
      version: '"4"',
      body: { attendancePercent: 75, papersPercent: 75, overdueDays: 60 },
    })
    expect(queries.length).toBeGreaterThan(asked)
  })

  it('narrows to one committee and changes the period, keeping both in the address', async () => {
    const user = userEvent.setup()
    const queries = summaryHandler()
    const { router } = renderRoute('/analytics/committees')
    await overviewTable()
    const toolbar = screen.getByRole('search', { name: 'The period and the committee' })
    await user.click(within(toolbar).getByRole('button', { name: 'Committee' }))
    await user.click(await screen.findByRole('radio', { name: 'Management Credit Committee' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ committee: MCC })
    })
    await user.keyboard('{Escape}')
    expect(rows(await overviewTable())).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Period: Last 12 months' }))
    await user.click(await screen.findByRole('radio', { name: 'Last 2 years' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ period: '2y', committee: MCC })
    })
    const range = presetRange('2y')
    await waitFor(() => {
      expect([queries.at(-1)?.get('from'), queries.at(-1)?.get('to')]).toEqual([range.from, range.to])
    })

    await user.click(screen.getByRole('button', { name: 'Period: Last 2 years' }))
    await user.click(await screen.findByRole('radio', { name: 'Choose dates' }))
    // Show with no date says so under the dates (owner feedback 2026-12-19), and the period stays as it was.
    await user.click(screen.getByRole('button', { name: 'Show' }))
    expect(await screen.findByText('Required.')).toBeInTheDocument()
    expect(router.state.location.search).toEqual({ period: '2y', committee: MCC })
    await user.type(screen.getByLabelText('Dates'), '2026-01-01 – 2026-12-31')
    await user.click(screen.getByRole('button', { name: 'Show' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ from: '2026-01-01', to: '2026-12-31', committee: MCC })
    })
  })

  it('says who analytics are for, and why a period is refused', async () => {
    summaryHandler(403)
    renderRoute('/analytics/committees')
    expect(
      await screen.findByText('Committee reports are for committee members, officers and oversight.'),
    ).toBeInTheDocument()
  })

  it('says a period longer than ten years is refused', async () => {
    summaryHandler(422)
    renderRoute('/analytics/committees?from=2000-01-01')
    expect(await screen.findByText('A period can be at most 10 years. Choose a shorter one.')).toBeInTheDocument()
  })

  it('on a phone, puts every figure on its own labelled line', async () => {
    media.phone = true
    summaryHandler()
    const { container } = renderRoute('/analytics/committees')
    const list = await screen.findByRole('list', { name: 'Committee reports' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const cards = within(list).getAllByRole('listitem')
    expect(cards).toHaveLength(2)
    expect(within(cards[0]!).getByRole('link', { name: 'Board Risk Committee' })).toHaveAttribute(
      'href',
      `/analytics/committees/${BRC}`,
    )
    const lines = (card: HTMLElement) => [...card.querySelectorAll('dl > div')].map((l) => l.textContent)
    expect(cards[0]).toHaveTextContent('12 meetings held')
    expect(lines(cards[0]!)).toEqual([
      'Attendance92%',
      'Papers on time10 of 12',
      'Decisions usually take18 days',
      'Overdue actions3 · 1 over 90 days (needs attention)',
    ])
    await expectNoA11yViolations(container)
  })
})

describe("a committee's detail (flow AW)", () => {
  it('leads back to the overview, says the period, and keeps its tab in the address', async () => {
    const user = userEvent.setup()
    detailHandler()
    const { container, router } = renderRoute(`/analytics/committees/${BRC}?period=2y`)

    await screen.findByRole('table', { name: 'Board Risk Committee — attendance' })
    expect(screen.getByRole('heading', { level: 1, name: 'Board Risk Committee' })).toBeInTheDocument()
    const back = screen.getByRole('link', { name: 'Back to Committee reports' })
    expect(back).toHaveAttribute('href', '/analytics/committees?period=2y')
    expect(screen.getByText('23 Nov 2025 – 22 Nov 2026 · 12 meetings held · attendance 92%')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')

    await user.click(screen.getByRole('tab', { name: 'Decisions' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ period: '2y', tab: 'decisions' })
    })
    expect(await screen.findByRole('heading', { level: 2, name: 'How long decisions take' })).toBeVisible()
    await expectNoA11yViolations(container)
  })

  it('shows the actions overdue by owner, with a link to the committee’s actions', async () => {
    detailHandler()
    renderRoute(`/analytics/committees/${BRC}?tab=actions`)
    const table = await screen.findByRole('table', { name: 'Actions overdue by owner' })
    expect(screen.getByText('3 actions are overdue; 1 for over 90 days.')).toBeInTheDocument()
    expect(
      screen.getByText('18 closed in the period: 12 by the original date, 16 by the agreed date.'),
    ).toBeInTheDocument()
    expect(rows(table)).toEqual([
      'OwnerOverdue1–30 days31–90 daysOver 90 daysDate changed',
      'Head of Treasury (A. Karim)21101',
    ])
    expect(screen.getByRole('link', { name: 'The committee’s actions' })).toHaveAttribute(
      'href',
      `/committees/${BRC}?tab=actions`,
    )
  })

  it('shows time to decision and items deferred by quarter, counting working days on request', async () => {
    const user = userEvent.setup()
    detailHandler()
    const { container } = renderRoute(`/analytics/committees/${BRC}?tab=decisions`)

    const quarters = await screen.findByRole('table', { name: 'How long decisions take' })
    expect(screen.getByText('Decisions usually take 18 days. Most (9 in 10) take 41 days or less.')).toBeInTheDocument()
    expect(screen.getByText('Based on 46 decisions you can see in full.')).toBeInTheDocument()
    expect(rows(quarters)).toEqual([
      'QuarterDecisionsUsuallyMost within (9 in 10)',
      'Q1 20261121 days44 days',
      'Q2 20263Too few to showToo few to show',
    ])
    expect(screen.getByText('By memo type: Credit proposal: 22 days (19)')).toBeInTheDocument()
    quarters.querySelectorAll('[data-bar]').forEach((bar) => {
      expect(bar).toHaveAttribute('aria-hidden', 'true')
    })

    const working = screen.getByRole('button', { name: 'Count working days' })
    expect(working).toHaveAttribute('aria-pressed', 'false')
    await user.click(working)
    expect(working).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Decisions usually take 13 days. Most (9 in 10) take 29 days or less.')).toBeInTheDocument()
    expect(rows(quarters)[1]).toBe('Q1 20261115 days31 days')

    const deferred = screen.getByRole('table', { name: 'Items deferred' })
    expect(screen.getByText('Items deferred: 5 of 46 (11%); 1 item deferred twice.')).toBeInTheDocument()
    expect(rows(deferred)).toEqual(['QuarterDecisionsDeferredShare', 'Q1 202611218%'])
    // The decisions behind both figures open in the register (design §2.6, E08 T6).
    expect(screen.getByRole('link', { name: 'Open these decisions' })).toHaveAttribute(
      'href',
      `/decisions?committee=${BRC}&from=2025-11-23&to=2026-11-22`,
    )
    expect(screen.getByRole('link', { name: 'Open deferred items' })).toHaveAttribute(
      'href',
      `/decisions?committee=${BRC}&from=2025-11-23&to=2026-11-22&outcome=DEFERRED`,
    )
    await expectNoA11yViolations(container)
  })

  it('lists the meetings latest first, with papers on time in a word and late counts for officers', async () => {
    detailHandler()
    renderRoute(`/analytics/committees/${BRC}?tab=meetings`)
    const table = await screen.findByRole('table', { name: 'Papers on time' })
    expect(screen.getByText('Papers on time: 10 of 12 meetings with a deadline.')).toBeInTheDocument()
    expect(rows(table)).toEqual([
      'MeetingDateAgenda and papersLate itemsLate papersAttendance',
      'Meeting of 12 Feb 202612 Feb 2026Late124 of 5',
      'BRC 1/202615 Jan 2026On time005 of 5',
    ])
    expect(within(table).getByRole('link', { name: 'BRC 1/2026' })).toHaveAttribute('href', '/meetings/m1')
    expect(screen.getByRole('link', { name: 'Meetings of this committee' })).toHaveAttribute(
      'href',
      `/committees/${BRC}?tab=meetings`,
    )
  })

  it('leaves late counts out for a member', async () => {
    detailHandler({
      ...detail,
      access: 'MEMBER',
      attendance: { ...detail.attendance, members: [haque], ownRowOnly: true },
      papers: {
        summary: { ...brc.papers, lateItems: null, latePapers: null },
        meetings: detail.papers.meetings.map((m) => ({ ...m, lateItems: null, latePapers: null })),
      },
    })
    renderRoute(`/analytics/committees/${BRC}?tab=meetings`)
    const table = await screen.findByRole('table', { name: 'Papers on time' })
    expect(rows(table)[0]).toBe('MeetingDateAgenda and papersAttendance')
    expect(screen.queryByText(/late papers/)).not.toBeInTheDocument()
  })

  it('says a committee outside the viewer’s analytics is not theirs', async () => {
    detailHandler()
    renderRoute('/analytics/committees/someone-else')
    expect(
      await screen.findByText('This committee is not in your analytics. Choose one from the overview.'),
    ).toBeInTheDocument()
  })

  it('sends the old attendance address to the Attendance tab', async () => {
    detailHandler()
    const { router } = renderRoute(`/analytics/committees/${BRC}/attendance?sort=rate`)
    await screen.findByRole('table', { name: 'Board Risk Committee — attendance' })
    expect(router.state.location.pathname).toBe(`/analytics/committees/${BRC}`)
    expect(router.state.location.search).toEqual({ sort: 'rate' })
  })
})

describe('attendance per member (flow AV)', () => {
  it('lists every seat holder by name, with alternates in words, sorting by rate on request', async () => {
    const user = userEvent.setup()
    detailHandler()
    const { container, router } = renderRoute(`/analytics/committees/${BRC}`)

    const table = await screen.findByRole('table', { name: 'Board Risk Committee — attendance' })
    expect(screen.getByText('3 members · by name')).toBeInTheDocument()
    expect(rows(table)).toEqual([
      'MemberRoleExpectedAttendedOf which remoteApologiesAbsentRate',
      'Dr F. KarimChair1212100100%',
      'Mr R. AhmedMember6 (from 1 Jul)6000100%',
      'Ms N. HaqueMember121031 (1 by alternate)183%',
    ])
    expect(
      screen.getByText(
        '“By alternate”: an alternate attended in the member’s place; this is not counted as the member’s attendance.',
      ),
    ).toBeInTheDocument()
    table.querySelectorAll('[data-bar]').forEach((bar) => {
      expect(bar).toHaveAttribute('aria-hidden', 'true')
    })
    expect(within(table).getByRole('link', { name: 'Ms N. Haque' })).toHaveAttribute(
      'href',
      `/analytics/committees/${BRC}/attendance/u2`,
    )
    expect(screen.getByRole('button', { name: 'Export for the annual report' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: /^Sort/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'By rate, highest first' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ sort: 'rate' })
    })
    expect(screen.getByText('3 members · by rate, highest first')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('says “(to {date})” for a seat that ended in the period, and puts the rate’s bar before its value', async () => {
    detailHandler({
      ...detail,
      attendance: {
        ...detail.attendance,
        members: [
          member({
            userId: 'u4',
            name: 'Mr K. Reza',
            role: 'MEMBER',
            seatTo: '2026-06-30',
            expected: 6,
            ratePercent: 83,
          }),
          member({
            userId: 'u5',
            name: 'Ms S. Akter',
            role: 'MEMBER',
            seatFrom: '2026-01-10',
            seatTo: '2026-06-30',
            expected: 5,
          }),
        ],
      },
    })
    renderRoute(`/analytics/committees/${BRC}`)
    const table = await screen.findByRole('table', { name: 'Board Risk Committee — attendance' })
    const reza = row(table, /Mr K. Reza/)
    expect(reza).toHaveTextContent('6 (to 30 Jun)')
    expect(row(table, /Ms S. Akter/)).toHaveTextContent('5 (from 10 Jan to 30 Jun)')
    const rate = within(reza).getAllByRole('cell').at(-1)
    const [bar, value] = Array.from(rate?.firstElementChild?.children ?? [])
    expect(bar).toHaveAttribute('data-bar')
    expect(bar).toHaveAttribute('aria-hidden', 'true')
    expect(value).toHaveTextContent('83%')
  })

  it('shows a member their own row and the committee’s total, without an export', async () => {
    detailHandler({
      ...detail,
      access: 'MEMBER',
      attendance: { ...detail.attendance, members: [haque], ownRowOnly: true },
    })
    renderRoute(`/analytics/committees/${BRC}`)
    expect(
      await screen.findByText('Your attendance: 10 of 12 meetings (83%). The committee’s overall attendance: 92%.'),
    ).toBeInTheDocument()
    expect(rows(screen.getByRole('table'))).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Export for the annual report' })).not.toBeInTheDocument()
  })

  it('leaves member rows out above five years and says so', async () => {
    detailHandler({ ...detail, attendance: { ...detail.attendance, members: [], membersOmitted: true } })
    renderRoute(`/analytics/committees/${BRC}?period=5y`)
    expect(await screen.findByText(/Attendance per member covers at most 5 years/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export for the annual report' })).not.toBeInTheDocument()
  })

  it('on a phone, each member is a card', async () => {
    media.phone = true
    detailHandler()
    renderRoute(`/analytics/committees/${BRC}`)
    const list = await screen.findByRole('list', { name: 'Board Risk Committee — attendance' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const cards = within(list).getAllByRole('listitem')
    expect(cards.map((c) => within(c).getByRole('link').textContent)).toEqual([
      'Dr F. Karim',
      'Mr R. Ahmed',
      'Ms N. Haque',
    ])
    expect(cards[1]).toHaveTextContent('attended 6 of 6 (from 1 Jul)')
    expect(cards[2]).toHaveTextContent('Member83%')
    expect(cards[2]).toHaveTextContent('apologies 1 (1 by alternate)')
  })

  it("lists a member's meetings latest first, their attendance as a word, each linking to its meeting", async () => {
    detailHandler()
    const { container } = renderRoute(`/analytics/committees/${BRC}/attendance/u2`)
    const table = await screen.findByRole('table', { name: 'Meetings and attendance' })
    expect(screen.getByRole('heading', { level: 1, name: 'Ms N. Haque' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Board Risk Committee' })).toHaveAttribute(
      'href',
      `/analytics/committees/${BRC}`,
    )
    expect(screen.getByText('Attended 10 of 12 meetings (83%).')).toBeInTheDocument()
    expect(rows(table)).toEqual([
      'MeetingDateAttendance',
      'Meeting of 12 Mar 202612 Mar 2026Absent',
      'Meeting of 12 Feb 202612 Feb 2026Apologiesrepresented by their alternate',
      'BRC 1/202615 Jan 2026In personjoined late',
    ])
    expect(within(table).getByRole('link', { name: 'BRC 1/2026' })).toHaveAttribute('href', '/meetings/m1')
    await expectNoA11yViolations(container)
  })
})

describe('in Arabic', () => {
  it('reads the overview right to left, with Arabic words', async () => {
    summaryHandler()
    const { container } = renderRoute('/analytics/committees', { locale: 'ar' })
    await screen.findAllByRole('row')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('تقارير')
    await expectNoA11yViolations(container)
  })

  it('reads a committee’s detail in Arabic', async () => {
    detailHandler()
    const { container } = renderRoute(`/analytics/committees/${BRC}?tab=decisions`, { locale: 'ar' })
    expect(await screen.findByRole('heading', { level: 2, name: 'كم تستغرق القرارات' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })
})

describe('the analytics menu entry', () => {
  const forum = (over: Partial<MyForumResponse>): MyForumResponse => ({
    attributes: [],
    canOpen: true,
    code: 'BRC',
    forumId: BRC,
    name: 'Board Risk Committee',
    role: 'MEMBER',
    startsOn: '2026-01-01',
    state: 'IN_OFFICE',
    status: 'ACTIVE',
    termNumber: 1,
    voting: true,
    ...over,
  })
  const access = (keys: string[]): MyAccess => ({
    permissions: keys.map((key) => ({ key, tenantWide: true, scopeUnitIds: [] })),
    clearance: { rank: 0, name: 'Public' },
  })
  const entries = (viewer: ReturnType<typeof viewerOf>) =>
    navigationGroups(viewer).flatMap((g) => g.items.map((i) => i.id))

  it('shows to members and officers in office and to oversight, not to observers or former members', () => {
    const session = signedInSession()
    expect(holdsCommitteeSeat([forum({ role: 'SECRETARY' })])).toBe(true)
    expect(holdsCommitteeSeat([forum({ role: 'OBSERVER' }), forum({ role: 'STANDING_INVITEE' })])).toBe(false)
    expect(holdsCommitteeSeat([forum({ state: 'TERM_ENDED' })])).toBe(false)
    expect(entries(viewerOf(session, access([]), [forum({})]))).toContain('analytics')
    expect(entries(viewerOf(session, access(['forum.read']), []))).toContain('analytics')
    expect(entries(viewerOf(session, access([]), [forum({ role: 'OBSERVER' })]))).not.toContain('analytics')
    expect(entries(viewerOf(undefined, access(['forum.read']), [forum({})]))).not.toContain('analytics')
  })

  it('appears in the menu for a member, from the committees they sit on', async () => {
    summaryHandler()
    server.use(myForumsHandler([forum({})]))
    renderRoute('/analytics/committees')
    const nav = (await screen.findAllByRole('navigation', { name: 'Main navigation' }))[0]
    expect(await within(nav!).findByRole('link', { name: 'Committee reports' })).toHaveAttribute(
      'href',
      '/analytics/committees',
    )
  })
})

describe('sorting members', () => {
  it('sorts by name, or by rate with the name after, never ranking', () => {
    const list = [haque, member({}), ahmed]
    expect(sortMembers(list, undefined, 'en').map((m) => m.name)).toEqual(['Dr F. Karim', 'Mr R. Ahmed', 'Ms N. Haque'])
    expect(sortMembers(list, 'rate', 'en').map((m) => m.name)).toEqual(['Dr F. Karim', 'Mr R. Ahmed', 'Ms N. Haque'])
    expect(sortMembers([member({ ratePercent: null, name: 'Z' }), haque], 'rate', 'en').map((m) => m.name)).toEqual([
      'Ms N. Haque',
      'Z',
    ])
  })
})
