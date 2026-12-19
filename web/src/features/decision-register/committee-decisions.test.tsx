import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  DecisionRowView,
  DecisionSearchRequest,
  DecisionSearchView,
  ForumPolicyResponse,
  ForumResponse,
  ResolutionCheckResponse,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

const brc: ForumResponse = {
  id: 'f1',
  key: 'board-risk',
  code: 'BRC',
  codeLocked: true,
  name: 'Board Risk Committee',
  shortName: 'Risk',
  typeId: 't1',
  typeName: 'Board committee',
  status: 'ACTIVE',
  secretaries: [{ id: 'u9', name: 'K. Secretary' }],
  memberCount: 7,
  termWarnings: 0,
  canManageMembers: false,
  canManage: false,
  myRole: 'MEMBER',
  version: 3,
}

const policy: ForumPolicyResponse = {
  typeId: 't1',
  typeName: 'Board committee',
  version: 2,
  memberAttributes: [],
  quorum: { counts: 'VOTING', basis: 'IN_OFFICE' },
  outcomes: [],
  termPolicy: {},
  submissionPolicy: {},
  quorumBasis: 7,
  quorumNeeded: 4,
  quorumOverride: 'NEVER',
  memoResumes: 'AT_MEETING_END',
}

const resolved: DecisionRowView = {
  level: 'FULL',
  decisionId: 'd13',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  meetingId: 'm3',
  meetingLabel: 'BRC 3/2026',
  meetingDate: '2026-12-12',
  itemId: 'i4',
  itemNumber: '4',
  state: 'FINAL',
  resolutionId: 'r13',
  resolutionNumber: 'BRC/2026/013',
  resolutionState: 'IN_FORCE',
  title: 'Liquidity contingency plan, annual review',
  outcomeKind: 'APPROVED',
  outcomeLabel: 'Approved',
  resolution: true,
}

const noted: DecisionRowView = {
  level: 'FULL',
  decisionId: 'd20',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  meetingId: 'm2',
  meetingLabel: 'BRC 2/2026',
  meetingDate: '2026-11-02',
  itemId: 'i9',
  itemNumber: '2',
  state: 'RECORDED',
  title: 'Quarterly risk report',
  outcomeKind: 'NOTED',
  outcomeLabel: 'Noted',
  resolution: false,
}

const page = (rows: DecisionRowView[], over: Partial<DecisionSearchView> = {}): DecisionSearchView => ({
  rows,
  total: rows.length,
  capped: false,
  facets: {
    forums: [{ forumId: 'f1', name: 'Board Risk Committee', count: rows.length }],
    outcomes: [],
    years: [
      { year: 2026, count: 2 },
      { year: 2025, count: 0 },
    ],
  },
  nextCursor: null,
  ...over,
})

/** The committee page with its Decisions tab; [answer] decides each register search, whose bodies are kept. */
function committee(
  forum: ForumResponse = brc,
  permissions: string[] = [],
  answer: (body: DecisionSearchRequest) => DecisionSearchView = () => page([resolved, noted]),
) {
  const bodies: DecisionSearchRequest[] = []
  server.use(
    sessionHandler(signedInSession()),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API}/forums/f1`, () => HttpResponse.json<ForumResponse>(forum)),
    http.get(`${API}/forums/f1/members`, () => HttpResponse.json([])),
    http.get(`${API}/forums/f1/policy`, () => HttpResponse.json<ForumPolicyResponse>(policy)),
    http.get(`${API}/forums/f1/submissions`, () => HttpResponse.json([])),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([])),
    http.post(`${API}/decision-register/search`, async ({ request }) => {
      const body = (await request.json()) as DecisionSearchRequest
      bodies.push(body)
      return HttpResponse.json<DecisionSearchView>(answer(body))
    }),
    http.get(`${API}/forums/f1/resolutions/check`, () =>
      HttpResponse.json<ResolutionCheckResponse>({
        forumId: 'f1',
        period: '2026',
        complete: true,
        firstNumber: 1,
        lastNumber: 16,
        inForce: 15,
        void: 1,
        missing: [],
        missingCount: 0,
        duplicates: [],
        outOfRange: [],
      }),
    ),
  )
  return bodies
}

describe('A committee’s Decisions tab (2026-12-15: the register filtered to the committee)', () => {
  it('a member reads the committee’s decisions, the latest first, and searches them by words and year', async () => {
    const user = userEvent.setup()
    const bodies = committee()
    const { container } = renderRoute('/committees/f1?tab=resolutions')
    // Its words load with the committee page.
    expect(partsForPath('/committees/f1')).toEqual(expect.arrayContaining(['decisionRegister', 'listKit']))
    const table = await screen.findByRole('table', { name: 'Decisions' }, { timeout: 5000 })
    expect(
      await within(table).findByText('Liquidity contingency plan, annual review', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(within(table).getByText('Quarterly risk report')).toBeInTheDocument()
    // The tab is the committee's: its decisions do not name it again.
    expect(within(table).queryByText('Board Risk Committee')).not.toBeInTheDocument()
    expect(
      screen.getByText('The latest first. Resolutions are numbered in order; a void number is never given again.'),
    ).toBeInTheDocument()
    expect(bodies[0]).toEqual({ forumIds: ['f1'], sort: 'NEWEST', limit: 50 })
    // Members neither check the numbers nor set the starting number.
    expect(screen.queryByRole('button', { name: 'Check the numbers' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set the starting resolution number' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    const search = within(screen.getByRole('search', { name: 'Search and filter the decisions' }))
    await user.type(search.getByRole('searchbox', { name: 'Search decisions' }), 'liquidity')
    await waitFor(() => {
      expect(bodies.at(-1)).toMatchObject({ forumIds: ['f1'], text: 'liquidity', sort: 'NEWEST' })
    })
    await user.click(search.getByRole('button', { name: 'Year' }))
    await user.click(await screen.findByRole('radio', { name: '2026' }))
    await waitFor(() => {
      expect(bodies.at(-1)).toMatchObject({ text: 'liquidity', from: '2026-01-01', to: '2026-12-31' })
    })
    expect(search.getByRole('button', { name: 'Year: 2026' })).toBeInTheDocument()
  }, 30_000)

  it('says when nothing is recorded, and clears the filters when they find nothing', async () => {
    const user = userEvent.setup()
    const bodies = committee(brc, [], () => page([]))
    renderRoute('/committees/f1?tab=resolutions')
    expect(
      await screen.findByText('No decision of this committee has been recorded yet.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Search decisions' }), 'nothing')
    expect(await screen.findByText('No decisions match.')).toBeInTheDocument()
    await waitFor(() => {
      expect(bodies.at(-1)).toMatchObject({ text: 'nothing' })
    })
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    // The search without words again (the first answer, kept): the field is empty and the committee's empty state is back.
    expect(await screen.findByText('No decision of this committee has been recorded yet.')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search decisions' })).toHaveValue('')
  }, 30_000)

  it('a secretary checks the numbers; the sentence is said under the toolbar', async () => {
    const user = userEvent.setup()
    committee({ ...brc, myRole: 'SECRETARY' })
    renderRoute('/committees/f1?tab=resolutions')
    await user.click(await screen.findByRole('button', { name: 'Check the numbers' }, { timeout: 5000 }))
    expect(
      await screen.findByText('2026: resolutions 1 to 16 are all accounted for (15 in force, 1 void).'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set the starting resolution number' })).not.toBeInTheDocument()
  }, 30_000)

  it('an administrator sets the starting number with a step-up; ALREADY_STARTED is said in words', async () => {
    const user = userEvent.setup()
    committee({ ...brc, canManage: true, myRole: undefined }, ['forums.manage'])
    let steppedUp = false
    const sent: { period: string; body: unknown }[] = []
    server.use(
      http.put(`${API}/forums/f1/resolution-counters/:period`, async ({ request, params }) => {
        if (!steppedUp) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          )
        }
        sent.push({ period: String(params.period), body: await request.json() })
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'ALREADY_STARTED' },
          { status: 409 },
        )
      }),
      http.post(`${API}/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/committees/f1?tab=resolutions')
    await user.click(
      await screen.findByRole('button', { name: 'Set the starting resolution number' }, { timeout: 5000 }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Set the starting resolution number' })
    expect(within(dialog).getByLabelText(/^Numbering period/)).toHaveValue(String(new Date().getFullYear()))
    // No number yet: said under the field, which takes focus; nothing is sent (redesign E02 T6c, the kit's form).
    await user.click(within(dialog).getByRole('button', { name: 'Confirm with your authenticator' }))
    const next = within(dialog).getByLabelText(/^The next number to give/)
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    await waitFor(() => {
      expect(next).toHaveFocus()
    })
    expect(sent).toEqual([])
    // Re-checked as it is typed: anything but a whole number from 1 says so.
    await user.type(next, '0')
    expect(await within(dialog).findByText('Must be a whole number of 1 or more.')).toBeInTheDocument()
    await user.clear(next)
    const period = within(dialog).getByLabelText(/^Numbering period/)
    await user.clear(period)
    await user.type(period, '2026')
    await user.type(next, '120')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm with your authenticator' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
    expect(
      await screen.findByText('Numbers have already been given in this period, so its starting number cannot be set.'),
    ).toBeInTheDocument()
    expect(sent).toEqual([{ period: '2026', body: { next: 120 } }])
  }, 30_000)
})
