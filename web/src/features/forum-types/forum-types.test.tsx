import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  ClassificationLevel,
  ForumTypePresetResponse,
  ForumTypeImpactView,
  ForumTypeResponse,
  ForumTypeVersionResponse,
  QuorumPreviewRequest,
  QuorumResult,
  TypeCommitteesView,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const BASE = `${API_ORIGIN}/api/v1/admin/forum-types`

// PDF.js does not run in jsdom: the document viewer loads, and the test reads which address it was given.
const pdf = vi.hoisted(() => ({ urls: [] as string[] }))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: ({ url }: { url: string }) => {
    pdf.urls.push(url)
    return {
      promise: Promise.resolve({ numPages: 2, getPage: () => new Promise(() => undefined) }),
      destroy: () => Promise.resolve(),
    }
  },
  TextLayer: class {
    render() {
      return Promise.resolve()
    }
    cancel() {
      return undefined
    }
  },
}))

const types: ForumTypeResponse[] = [
  {
    id: 't1',
    code: 'BC',
    name: 'Board committee',
    active: true,
    publishedVersion: 2,
    openVersion: 3,
    openState: 'IN_REVIEW',
    openSubmittedBy: { id: 'u2', name: 'Admin Two' },
    committees: 2,
  },
  {
    id: 't2',
    code: 'MC',
    name: 'Management committee',
    active: true,
    publishedVersion: 1,
    openVersion: 2,
    openState: 'DRAFT',
    committees: 1,
  },
  { id: 't3', code: 'BOARD', name: 'Board', active: false, publishedVersion: 1, committees: 0 },
]

const published: ForumTypeVersionResponse = {
  number: 2,
  state: 'PUBLISHED',
  revision: 4,
  name: 'Board committee',
  description: 'Committees of the Board',
  memberAttributes: [
    { key: 'independent', label: 'Independent' },
    { key: 'nonExecutive', label: 'Non-executive' },
  ],
  quorum: {
    counts: 'VOTING',
    basis: 'IN_OFFICE',
    threshold: { kind: 'MAJORITY' },
    minimum: 2,
    required: [['CHAIR', 'VICE_CHAIR']],
    composition: [{ attribute: 'independent', majority: true }],
    alternatesCount: true,
    remoteCounts: true,
    recusedCount: false,
  },
  outcomes: [
    { kind: 'APPROVED', label: 'Approved', resolution: true },
    { kind: 'NOTED', label: 'Noted', resolution: false },
  ],
  termPolicy: { termMonths: 36, maxTerms: 3, reminderDays: [42, 1] },
  submissionPolicy: { deadlineWorkingDays: 5, lateMode: 'CHAIR_APPROVAL', triageWorkingDays: 5 },
  agenda: {
    chairAgreement: true,
    sections: [
      {
        title: 'Opening',
        kind: 'STANDARD',
        membersOnly: false,
        receivesSubmissions: false,
        items: [{ title: 'Welcome and apologies', standingKind: 'APOLOGIES', purpose: 'INFORMATION', minutes: 5 }],
      },
      { title: 'For decision', kind: 'STANDARD', membersOnly: false, receivesSubmissions: true, items: [] },
    ],
  },
  meetings: {
    invitationTitle: 'NAME',
    neutralTitle: 'Committee meeting',
    replyDeadlineWorkingDays: 2,
    replyReminder: true,
    meetingReminder: true,
    quorumOverride: 'NEVER',
  },
  minutes: {
    approval: 'AT_NEXT_MEETING',
    signing: { minutes: ['CHAIR', 'SECRETARY'], extracts: ['ISSUER'] },
    circulationWorkingDays: 5,
    draftWorkingDays: 10,
    memoResumes: 'AT_MEETING_END',
    resolutionNumbering: {
      parts: [
        { kind: 'COMMITTEE_CODE' },
        { kind: 'TEXT', text: '/' },
        { kind: 'YEAR', digits: 4 },
        { kind: 'TEXT', text: '/' },
        { kind: 'SEQUENCE', digits: 3 },
      ],
      reset: 'YEARLY',
      fyStartMonth: 7,
    },
  },
  actions: {
    amberWorkingDays: 10,
    staleWorkingDays: 20,
    dueChange: 'SECRETARY_AGREES',
    verifiedBy: 'SECRETARY',
    evidenceRequired: false,
    defaultDue: 'NEXT_MEETING',
    defaultDueWorkingDays: 20,
    updateRequestWorkingDays: 5,
    definitionKey: 'action-item',
  },
  voting: {
    meeting: { threshold: { kind: 'MAJORITY' }, base: 'VOTES_CAST', abstentionsInBase: false, tie: 'NOT_CARRIED' },
    circular: {
      threshold: { kind: 'MAJORITY' },
      base: 'ELIGIBLE_IN_OFFICE',
      abstentionsInBase: false,
      tie: 'NOT_CARRIED',
    },
    quorumOfVotes: { threshold: { kind: 'MAJORITY' }, minimum: 1 },
    circularResolutions: true,
    approvals: true,
    writtenConsent: false,
    deadlineDays: 7,
    maxDeadlineDays: 30,
    reminderHours: 24,
    stepUpToVote: true,
    onBehalf: true,
    secretBallot: 'NEVER',
  },
  retention: { years: 10, from: 'MEETING' },
  createdAt: '2026-11-18T08:00:00Z',
}

const draft: ForumTypeVersionResponse = { ...published, number: 3, state: 'DRAFT', revision: 5 }
const inReview: ForumTypeVersionResponse = {
  ...draft,
  state: 'IN_REVIEW',
  quorum: { ...published.quorum, threshold: { kind: 'FRACTION', numerator: 2, denominator: 3 } },
  outcomes: [
    { kind: 'APPROVED', label: 'Sanctioned', resolution: true },
    { kind: 'NOTED', label: 'Noted', resolution: false },
  ],
  meetings: { ...published.meetings, invitationTitle: 'NEUTRAL', neutralTitle: 'Board committee meeting' },
  minutes: {
    ...published.minutes,
    approval: 'BY_CIRCULATION',
    resolutionNumbering: { ...published.minutes.resolutionNumbering, reset: 'FINANCIAL_YEAR' },
  },
  actions: { ...published.actions, staleWorkingDays: 0, dueChange: 'OWNER_WITH_REASON', evidenceRequired: true },
  voting: {
    ...published.voting,
    meeting: { ...published.voting.meeting, tie: 'CHAIR_CASTING' },
    secretBallot: 'ALLOWED',
  },
  submittedBy: { id: 'u2', name: 'Admin Two' },
  submittedAt: '2026-11-18T10:20:00Z',
}

const preview: QuorumResult = {
  basis: 7,
  needed: 4,
  present: 4,
  quorate: false,
  unmet: [{ kind: 'COMPOSITION', needed: 3, actual: 2, attribute: 'independent', majority: true }],
}

function handlers(
  given: ForumTypeVersionResponse[] | (() => ForumTypeVersionResponse[]),
  permissions = ['forum.types.manage', 'forum.types.approve'],
  previews: QuorumPreviewRequest[] = [],
) {
  const versions = () => (typeof given === 'function' ? given() : given)
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(BASE, () => HttpResponse.json<ForumTypeResponse[]>(types)),
    http.get(`${BASE}/presets`, () =>
      HttpResponse.json<ForumTypePresetResponse[]>([
        { key: 'BOARD', name: 'Board', settings: {} },
        { key: 'BOARD_COMMITTEE', name: 'Board committee', settings: {} },
        { key: 'MANAGEMENT_COMMITTEE', name: 'Management committee', settings: {} },
      ]),
    ),
    http.get(`${BASE}/:id`, ({ params }) =>
      HttpResponse.json<ForumTypeResponse>(types.find((t) => t.id === params.id) ?? types[0]!),
    ),
    http.get(`${BASE}/:id/versions`, () => HttpResponse.json(versions())),
    http.get(`${BASE}/:id/versions/:number`, ({ params }) =>
      HttpResponse.json(versions().find((v) => String(v.number) === params.number) ?? published),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([{ id: 'l0', name: 'Internal', rank: 0 } as ClassificationLevel]),
    ),
    http.post(`${API_ORIGIN}/api/v1/forums/quorum-preview`, async ({ request }) => {
      previews.push((await request.json()) as QuorumPreviewRequest)
      return HttpResponse.json<QuorumResult>(preview)
    }),
  ]
}

describe('committee types (Phase 4 E01 T4, flow J)', () => {
  it('lists types with their code, published version and the version open for change or review', async () => {
    server.use(...handlers([published]))
    const { container } = renderRoute('/admin/committee-types')

    expect(await screen.findByRole('heading', { level: 1, name: 'Committee types' }, { timeout: 5000 }))
    const row = (await screen.findByRole('link', { name: 'Board committee' })).closest('tr')
    const cells = within(row as HTMLElement)
    expect(cells.getByText('BC')).toBeInTheDocument()
    expect(cells.getByText('v2')).toBeInTheDocument()
    expect(cells.getByText('In review v3 · Admin Two')).toBeInTheDocument()
    expect(screen.getByText('Draft v2')).toBeInTheDocument()
    const board = (await screen.findByRole('link', { name: 'Board' })).closest('tr') as HTMLElement
    expect(within(board).getByText('Switched off')).toBeInTheDocument()
    expect(partsForPath('/admin/committee-types/t1')).toContain('forumAdmin')
    await expectNoA11yViolations(container)
  })

  it('uses the organisation’s word for a committee', async () => {
    server.use(
      ...handlers([published]),
      http.get(`${API_ORIGIN}/api/v1/terms`, () =>
        HttpResponse.json({ locale: 'en', terms: [{ term: 'forum', one: 'board', other: 'boards' }], version: 1 }),
      ),
    )
    renderRoute('/admin/committee-types')
    expect(await screen.findByRole('heading', { level: 1, name: 'Board types' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New board type' })).toBeInTheDocument()
  })

  it('reads in Arabic, right to left, with the quorum sentence translated', async () => {
    const user = userEvent.setup()
    server.use(...handlers([draft, published]))
    const { container } = renderRoute('/admin/committee-types/t1?version=3', { locale: 'ar' })

    await user.click(await screen.findByRole('tab', { name: 'النصاب' }, { timeout: 5000 }))
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByText(/^أكثر من نصف الأعضاء الحاليين ذوي حق التصويت/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('words the changes to the agenda policy in the changes view (flow R)', async () => {
    const user = userEvent.setup()
    const sections = published.agenda.sections ?? []
    const changed: ForumTypeVersionResponse = {
      ...draft,
      agenda: {
        chairAgreement: false,
        sections: [
          ...sections,
          { title: 'Strategy', kind: 'CONSENT', membersOnly: true, receivesSubmissions: false, items: [] },
        ],
      },
    }
    server.use(...handlers([changed, published]))
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: /Changes/ }, { timeout: 5000 }))
    expect(screen.getByText('Agenda: the chair agrees it before it is first published')).toBeInTheDocument()
    expect(screen.getByText('Agenda section “Strategy”')).toBeInTheDocument()
    expect(document.body.textContent).toContain('Consent section, members only')
  }, 20_000)

  it('creates a type from a preset and opens its draft version 1', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers([{ ...draft, number: 1, revision: 0 }]),
      http.post(BASE, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<ForumTypeResponse>(
          {
            id: 't9',
            code: 'ARC',
            name: 'Audit and risk',
            active: true,
            openVersion: 1,
            openState: 'DRAFT',
            committees: 0,
          },
          { status: 201 },
        )
      }),
    )
    const { router } = renderRoute('/admin/committee-types')

    await user.click(await screen.findByRole('button', { name: 'New committee type' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New committee type' })
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Audit and risk')
    await user.type(within(dialog).getByRole('textbox', { name: /Code/ }), 'arc')
    await user.click(await within(dialog).findByRole('radio', { name: 'Board committee' }))
    await user.click(within(dialog).getByRole('button', { name: 'Create draft' }))

    expect(await screen.findByRole('combobox', { name: 'Version' }, { timeout: 5000 })).toHaveTextContent(
      'Version 1 · Draft',
    )
    expect(bodies).toEqual([{ name: 'Audit and risk', code: 'ARC', preset: 'BOARD_COMMITTEE' }])
    expect(router.state.location.pathname).toBe('/admin/committee-types/t9')
  }, 20_000)

  it('a draft is edited on its tabs and saved behind its revision', async () => {
    const user = userEvent.setup()
    const matches: (string | null)[] = []
    const bodies: {
      name: string
      quorum: { threshold: unknown }
      outcomes: { kind: string }[]
      submissionPolicy: unknown
      agenda: unknown
      meetings: unknown
      minutes: unknown
      actions: unknown
      voting: unknown
    }[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push((await request.json()) as (typeof bodies)[number])
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    const name = await screen.findByRole('textbox', { name: /Name/ }, { timeout: 5000 })
    await user.clear(name)
    await user.type(name, 'Board committees')
    await user.click(screen.getByRole('tab', { name: 'Quorum' }))
    await user.click(screen.getByRole('radio', { name: 'A fraction' }))
    await user.click(screen.getByRole('tab', { name: 'Outcomes' }))
    await user.click(screen.getByRole('checkbox', { name: 'Use Deferred' }))
    expect(screen.getByRole('textbox', { name: 'Label for Deferred' })).toHaveValue('Deferred')
    await user.click(screen.getByRole('tab', { name: /Changes/ }))
    expect(screen.getByText('Outcome “Deferred”')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(matches).toEqual(['"5"'])
    expect(bodies[0]?.name).toBe('Board committees')
    expect(bodies[0]?.quorum.threshold).toEqual({ kind: 'FRACTION', numerator: 2, denominator: 3 })
    expect(bodies[0]?.outcomes.map((o) => o.kind)).toEqual(['APPROVED', 'DEFERRED', 'NOTED'])
    // Untouched on the Terms tab, the submission policy (ADR-0059) is saved as loaded.
    expect(bodies[0]?.submissionPolicy).toEqual(draft.submissionPolicy)
    // So is the agenda policy (ADR-0060) until the Agenda tab edits it (E03 T7).
    expect(bodies[0]?.agenda).toEqual(draft.agenda)
    // Likewise the meeting policy (Phase 4 E05), untouched on its Meetings tab (E05 T8).
    expect(bodies[0]?.meetings).toEqual(draft.meetings)
    // And the minutes policy (Phase 4 E06) until its tab comes (E06 T10).
    expect(bodies[0]?.minutes).toEqual(draft.minutes)
    // And the actions policy (Phase 4 E07) until its tab comes (E07 T10).
    expect(bodies[0]?.actions).toEqual(draft.actions)
    // And the voting policy (Phase 5 E05) until its tab comes (E05 T8).
    expect(bodies[0]?.voting).toEqual(draft.voting)
    await expectNoA11yViolations(container)
  }, 20_000)

  it('papers for meetings are set on the Terms tab and listed among the changes (Phase 4 E02 T4)', async () => {
    const user = userEvent.setup()
    const bodies: { submissionPolicy: unknown }[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number])
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Terms' }, { timeout: 5000 }))
    const papers = screen.getByRole('group', { name: 'Papers for meetings' })
    const deadline = within(papers).getByRole('spinbutton', { name: /Papers due/ })
    expect(deadline).toHaveValue(5)
    expect(deadline).toHaveAccessibleDescription(/From 0 \(the day of the meeting\) to 30/)
    await user.clear(deadline)
    await user.type(deadline, '3')
    const late = within(papers).getByRole('radiogroup', { name: /Late papers/ })
    expect(within(late).getByRole('radio', { name: 'Allowed only if the chair agrees' })).toBeChecked()
    await user.click(within(late).getByRole('radio', { name: 'Held for the next meeting' }))
    const triage = within(papers).getByRole('spinbutton', { name: /Remind the secretaries after/ })
    await user.clear(triage)
    await user.type(triage, '7')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: /Changes/ }))
    expect(screen.getByText('Papers due (working days before a meeting)')).toBeInTheDocument()
    expect(screen.getByText('Late papers')).toBeInTheDocument()
    expect(screen.getByText('Held for the next meeting')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(bodies[0]?.submissionPolicy).toEqual({ deadlineWorkingDays: 3, lateMode: 'BLOCK', triageWorkingDays: 7 })
  }, 20_000)

  it('the Meetings tab sets invitations, replies and the quorum override, listed among the changes (Phase 4 E05 T8, flow Z)', async () => {
    const user = userEvent.setup()
    const bodies: { meetings: unknown }[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number])
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Meetings' }, { timeout: 5000 }))
    const invitations = screen.getByRole('group', { name: 'Calendar invitations' })
    expect(invitations).toHaveAccessibleDescription(
      'Use a neutral title for committees whose name should not appear in people’s calendars.',
    )
    expect(
      within(invitations).getByRole('radio', { name: "The meeting's title or the committee's name" }),
    ).toBeChecked()
    await user.click(within(invitations).getByRole('radio', { name: 'A neutral title' }))
    const title = within(invitations).getByRole('textbox', { name: /Neutral title/ })
    expect(title).toHaveValue('Committee meeting')
    await user.clear(title)
    await user.type(title, 'Board committee meeting')
    const deadline = screen.getByRole('spinbutton', { name: /Ask for replies by/ })
    expect(deadline).toHaveValue(2)
    expect(deadline).toHaveAccessibleDescription('From 0 (no deadline) to 10.')
    await user.clear(deadline)
    await user.type(deadline, '3')
    expect(
      screen.getByRole('checkbox', { name: 'Remind those who have not replied, on the deadline day' }),
    ).toBeChecked()
    await user.click(
      screen.getByRole('checkbox', { name: 'Remind everyone attending the working day before the meeting' }),
    )
    const override = screen.getByRole('group', { name: 'Decisions without a quorum' })
    expect(within(override).getByRole('radio', { name: 'Never allowed' })).toBeChecked()
    await user.click(
      within(override).getByRole('radio', {
        name: 'Allowed with a reason, to be ratified at a later quorate meeting',
      }),
    )
    await expectNoA11yViolations(container)

    // The second administrator reads the same lines among the changes.
    await user.click(screen.getByRole('tab', { name: /Changes/ }))
    expect(screen.getByText('Invitation title in calendars')).toBeInTheDocument()
    expect(screen.getByText('A neutral title: Board committee meeting')).toBeInTheDocument()
    expect(screen.getByText('Reply deadline (working days before a meeting)')).toBeInTheDocument()
    expect(screen.getByText('Reminder the working day before')).toBeInTheDocument()
    expect(screen.getByText('Decisions without a quorum')).toBeInTheDocument()
    expect(screen.getByText('With a reason, to be ratified later')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(bodies[0]?.meetings).toEqual({
      invitationTitle: 'NEUTRAL',
      neutralTitle: 'Board committee meeting',
      replyDeadlineWorkingDays: 3,
      replyReminder: true,
      meetingReminder: false,
      quorumOverride: 'WITH_REASON',
    })
  }, 30_000)

  it('the Meetings tab only reads for a reviewer, and the quorum tab says alternates count for the number only', async () => {
    const user = userEvent.setup()
    server.use(...handlers([inReview, published], ['forum.types.approve']))
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Meetings' }, { timeout: 5000 }))
    const neutral = screen.getByRole('radio', { name: 'A neutral title' })
    expect(neutral).toBeChecked()
    // The kit's radios are not form elements: they say they are disabled (and refuse a click).
    expect(neutral).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('textbox', { name: /Neutral title/ })).toHaveValue('Board committee meeting')
    expect(screen.getByRole('radio', { name: 'Never allowed' })).toHaveAttribute('aria-disabled', 'true')

    await user.click(screen.getByRole('tab', { name: 'Quorum' }))
    expect(
      screen.getByText('Alternates count for the member they replace, for the number of members only.'),
    ).toBeInTheDocument()
  }, 20_000)

  it('the quorum tab reads the rule as a sentence, with the server’s example and tester', async () => {
    const user = userEvent.setup()
    const previews: QuorumPreviewRequest[] = []
    server.use(...handlers([draft, published], undefined, previews))
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Quorum' }, { timeout: 5000 }))
    expect(
      screen.getByText(
        'More than half of the voting members in office, and never fewer than 2, including the chair or a vice-chair, with a majority of them independent.',
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByText('With 7 voting members in office, 4 must attend.', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Not quorate')).toBeInTheDocument()
    expect(screen.getByText('Needs 3 independent members, has 2.')).toBeInTheDocument()
    // The sample: 7 in office, 4 present, the chair among them, 2 of them independent.
    const sample = previews.at(-1)?.members ?? []
    expect(sample).toHaveLength(7)
    expect(sample.filter((m) => m.present)).toHaveLength(4)
    expect(sample.find((m) => m.role === 'CHAIR')?.present).toBe(true)
    expect(sample.filter((m) => m.attributes?.includes('independent'))).toHaveLength(2)

    await user.click(screen.getByRole('radio', { name: 'A fixed number' }))
    expect(screen.getByText(/^At least 3 of the voting members in office/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a reviewer sees the changes first; approving asks for a step-up and names the same-person rule', async () => {
    const user = userEvent.setup()
    let steppedUp = false
    const approved: unknown[] = []
    server.use(
      ...handlers([inReview, published]),
      http.post(`${BASE}/t1/versions/3/approve`, async ({ request }) => {
        if (!steppedUp) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          )
        }
        approved.push(await request.json())
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'SAME_PERSON' },
          { status: 409 },
        )
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    expect(await screen.findByText(/^Submitted by Admin Two/, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Changes apply to every committee of this type from its next meeting.')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Changes 10' })).toHaveAttribute('aria-selected', 'true')
    // The voting policy (Phase 5 E05 T1) until its tab comes (E05 T8).
    expect(screen.getByText('Votes in meetings: on a tie')).toBeInTheDocument()
    expect(screen.getByText('The chair has a casting vote')).toBeInTheDocument()
    expect(screen.getByText('Secret ballot')).toBeInTheDocument()
    expect(screen.getByText('Allowed')).toBeInTheDocument()
    expect(screen.getByText('What version 3 changes compared with version 2.')).toBeInTheDocument()
    expect(screen.getByText('Actions: “No recent update” after')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
    expect(screen.getByText('Actions: a new due date needs')).toBeInTheDocument()
    expect(screen.getByText('The secretary’s agreement')).toBeInTheDocument()
    expect(screen.getByText('Only a reason')).toBeInTheDocument()
    expect(screen.getByText('Actions: evidence required when marked as done')).toBeInTheDocument()
    expect(screen.getByText('Invitation title in calendars')).toBeInTheDocument()
    expect(screen.getByText('A neutral title: Board committee meeting')).toBeInTheDocument()
    expect(screen.getByText('How minutes are approved')).toBeInTheDocument()
    expect(screen.getByText('By circulation, then noted at the next meeting')).toBeInTheDocument()
    expect(screen.getByText('Resolution numbers')).toBeInTheDocument()
    expect(screen.getByText('BRC/2026/014, starting again every calendar year')).toBeInTheDocument()
    expect(screen.getByText('BRC/2026/014, starting again every financial year from July')).toBeInTheDocument()
    expect(screen.getByText('Outcome “Approved” label')).toBeInTheDocument()
    expect(screen.getByText('Sanctioned')).toBeInTheDocument()
    expect(screen.getByText(/^Two-thirds of the voting members in office, rounded up/)).toBeInTheDocument()
    // Submitted by someone else: Send back and Approve and publish are in the bar.
    const bar = container.querySelector<HTMLElement>('[data-slot="version-action-bar"]')!
    expect(within(bar).getByRole('button', { name: 'Send back' })).toBeEnabled()
    // Sticky, except in a window under 30rem high (400 % zoom), where it would hide most of the page (E10 T2).
    expect(bar).toHaveClass('sticky', '[@media(max-height:30rem)]:static')
    await expectNoA11yViolations(container)

    await user.click(within(bar).getByRole('button', { name: 'Approve and publish' }))
    const publish = await screen.findByRole('dialog', { name: 'Publish version 3?' })
    await user.click(within(publish).getByRole('button', { name: 'Approve and publish' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    // The refusal stays inside the dialog (Rules §6).
    expect(await within(publish).findByText('Someone other than the submitter has to review it.')).toBeInTheDocument()
    expect(approved).toHaveLength(1)
  }, 20_000)
})

describe('the committee type’s Minutes tab (Phase 4 E06 T10, flow AI)', () => {
  it('edits how minutes are approved and resolution numbers with a live example, and says the template’s problems in words', async () => {
    const user = userEvent.setup()
    const previews: unknown[] = []
    const saved: unknown[] = []
    server.use(
      ...handlers([draft, published], ['forum.types.manage']),
      http.post(`${BASE}/resolution-numbering/preview`, async ({ request }) => {
        previews.push(await request.json())
        return HttpResponse.json({ samples: ['BRC/2026/014', 'BRC/2027/001'], problems: [] })
      }),
      http.get(`${BASE}/t1/versions/3/minutes-template`, () =>
        HttpResponse.json({
          owner: 'v3',
          template: {
            fileId: 'f9',
            versionId: 'fv9',
            name: 'brc-minutes.docx',
            sizeBytes: 40960,
            uploadedAt: '2026-11-19T08:00:00Z',
          },
          tags: ['meeting.label', 'item.discusion', 'item.outcomeLabel'],
          problems: [
            {
              code: 'UNKNOWN_TAG',
              tag: 'item.discusion',
              suggestion: 'item.notes',
              part: 'word/document.xml',
              paragraph: 12,
              excerpt: '{{item.discusion}}',
            },
          ],
          warnings: [
            {
              code: 'DEPRECATED_TAG',
              tag: 'item.outcomeLabel',
              suggestion: 'item.outcome',
              part: 'word/document.xml',
              paragraph: 14,
              excerpt: '{{item.outcomeLabel}}',
            },
          ],
          refusals: [],
          available: [{ tag: 'item.notes', label: 'Key points discussed', kind: 'VALUE' }],
        }),
      ),
      http.post(`${BASE}/t1/versions/3/minutes-template/preview`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'TEMPLATE_PROBLEMS' },
          { status: 409 },
        ),
      ),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        saved.push(await request.json())
        return HttpResponse.json(draft)
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')
    expect(partsForPath('/admin/committee-types/t1')).toContain('forumMinutes')
    await user.click(await screen.findByRole('tab', { name: 'Minutes' }, { timeout: 5000 }))
    expect(
      screen.getByRole('radio', { name: 'At the next meeting (as “Minutes of the previous meeting”)' }),
    ).toBeChecked()
    expect(screen.getByRole('radio', { name: 'When the meeting is marked as held' })).toBeChecked()
    expect(await screen.findByText('BRC/2026/014 — the first of the next period: BRC/2027/001')).toBeInTheDocument()
    expect(screen.getByText('{{item.discusion}} is not a known tag')).toBeInTheDocument()
    expect(screen.getByText(/Did you mean \{\{item\.notes\}\}\?/)).toBeInTheDocument()
    expect(screen.getByText('{{item.outcomeLabel}} still works but has a newer name')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // A template with problems: Preview stays enabled, and the viewer says what to do (decision 3).
    const preview = screen.getByRole('button', { name: 'Preview with a sample meeting' })
    expect(preview).toBeEnabled()
    await user.click(preview)
    const viewer = await screen.findByRole('dialog', { name: 'The minutes template with a sample meeting' })
    expect(
      await within(viewer).findByText('Fix the template’s problems first: the preview needs a template memo can fill.'),
    ).toBeInTheDocument()
    expect(within(viewer).queryByRole('button', { name: /Download/ })).not.toBeInTheDocument()
    await user.click(within(viewer).getByRole('button', { name: 'Back to the committee type' }))
    await waitFor(() => {
      expect(preview).toHaveFocus()
    })

    await user.click(screen.getByRole('radio', { name: 'By circulation, then noted at the next meeting' }))
    await user.click(screen.getByRole('radio', { name: 'When the minutes are approved' }))
    await user.click(screen.getByRole('button', { name: 'Add Meeting number' }))
    expect(await screen.findAllByText('Meeting number')).toHaveLength(2)
    expect(screen.getByText('Save your other changes before uploading.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Done.', {}, { timeout: 5000 }).catch(() => undefined)
    expect(saved[0]).toMatchObject({
      minutes: {
        approval: 'BY_CIRCULATION',
        memoResumes: 'ON_MINUTES_APPROVAL',
        resolutionNumbering: { parts: expect.arrayContaining([{ kind: 'MEETING_NUMBER' }]) as unknown },
      },
    })
    expect(previews.length).toBeGreaterThan(1)
  }, 30_000)
})

/** The minutes template of a version: the built-in one, no problems, one tag to copy. */
const builtInTemplate = http.get(`${BASE}/t1/versions/:number/minutes-template`, () =>
  HttpResponse.json({
    owner: 'v2',
    template: null,
    tags: [],
    problems: [],
    warnings: [],
    refusals: [],
    available: [{ tag: 'item.notes', label: 'Key points discussed', kind: 'VALUE' }],
  }),
)

describe('the preview on every version (E09-b, redesign E11 T6)', () => {
  it('an approver-only holder previews a published version; past the rate limit the viewer says wait, and Try again works', async () => {
    const user = userEvent.setup()
    const asked: string[] = []
    server.use(
      ...handlers([published], ['forum.types.approve']),
      builtInTemplate,
      http.post(`${BASE}/t1/versions/:number/minutes-template/preview`, ({ params }) => {
        asked.push(String(params.number))
        return asked.length === 1
          ? HttpResponse.json(
              { status: 429, title: 'Too many requests', reason: 'RATE_LIMITED' },
              { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
            )
          : HttpResponse.json({ fileId: 'f7', versionId: 'fv7' })
      }),
      http.get(`${API_ORIGIN}/api/v1/files/f7/versions/fv7/renditions`, () => HttpResponse.json({ preview: 'PDF' })),
    )
    const { container } = renderRoute('/admin/committee-types/t1')
    await user.click(await screen.findByRole('tab', { name: 'Minutes' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('button', { name: 'Preview with a sample meeting' }))
    const viewer = await screen.findByRole('dialog', { name: 'The minutes template with a sample meeting' })
    expect(
      await within(viewer).findByText('Too many previews in the last minute. Wait a moment, then try again.'),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(viewer).getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(pdf.urls.at(-1)).toBe('/api/v1/files/f7/versions/fv7/renditions/pdf')
    })
    expect(asked).toEqual(['2', '2'])
  })
})

describe('committee types on the admin kit (redesign E09 T12)', () => {
  it('lists types with tabs, a filter and a row menu whose Switch off asks first', async () => {
    const user = userEvent.setup()
    const switched: string[] = []
    server.use(
      ...handlers([published]),
      http.post(`${BASE}/:id/deactivate`, ({ params }) => {
        switched.push(String(params.id))
        return HttpResponse.json<ForumTypeResponse>({ ...types[0]!, active: false })
      }),
    )
    const { container } = renderRoute('/admin/committee-types')

    expect(await screen.findByRole('tab', { name: 'All 3' }, { timeout: 5000 })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByText(/^3 committee types\. Every change is reviewed/)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Switched off 1' }))
    expect(screen.getByRole('link', { name: 'Board' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Board committee' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'All 3' }))

    await user.type(screen.getByRole('searchbox', { name: 'Search committee types' }), 'zz none')
    expect(screen.getByText('No committee type matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search committee types' }), 'mc')
    expect(screen.getByRole('link', { name: 'Management committee' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Board committee' })).not.toBeInTheDocument()
    await user.clear(screen.getByRole('searchbox', { name: 'Search committee types' }))

    await user.click(screen.getByRole('button', { name: 'Actions for Board committee' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Switch off' }))
    const confirm = await screen.findByRole('dialog', { name: 'Switch off Board committee?' })
    expect(
      within(confirm).getByText('New committees cannot use this type. Those that do keep working.'),
    ).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(confirm).getByRole('button', { name: 'Keep' }))
    expect(switched).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Actions for Board committee' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Switch off' }))
    const again = await screen.findByRole('dialog', { name: 'Switch off Board committee?' })
    await user.click(within(again).getByRole('button', { name: 'Switch off' }))
    await waitFor(() => {
      expect(switched).toEqual(['t1'])
    })
  }, 30_000)

  it('the type’s own Switch off asks first too, and its page says Back to Committee types', async () => {
    const user = userEvent.setup()
    server.use(...handlers([published]))
    renderRoute('/admin/committee-types/t1')

    expect(await screen.findByRole('link', { name: 'Back to Committee types' }, { timeout: 5000 })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Switch off' }, { timeout: 5000 }))
    expect(await screen.findByRole('dialog', { name: 'Switch off Board committee?' })).toHaveTextContent(
      'New committees cannot use this type. Those that do keep working.',
    )
  }, 20_000)

  it('a published version is read-only, yet Try it and the list of tags work; New draft opens a draft with "No changes."', async () => {
    const user = userEvent.setup()
    let versions = [published]
    const tried: QuorumPreviewRequest[] = []
    server.use(
      ...handlers(() => versions, undefined, tried),
      builtInTemplate,
      http.post(`${BASE}/t1/versions`, () => {
        versions = [draft, published]
        return HttpResponse.json<ForumTypeVersionResponse>(draft)
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1')

    expect(await screen.findByRole('combobox', { name: 'Version' }, { timeout: 5000 })).toHaveTextContent(
      'Version 2 · Published',
    )
    // Greyed, not hidden: the fields are disabled in a read-only fieldset; add and remove are gone.
    const name = screen.getByRole('textbox', { name: /Name/ })
    expect(name).toBeDisabled()
    expect(name.closest('fieldset')).toHaveAttribute('data-read-only')
    expect(screen.queryByRole('button', { name: 'Add attribute' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Management' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Quorum' }))
    expect(screen.queryByRole('button', { name: /Remove requirement/ })).not.toBeInTheDocument()
    // Try it still works on a published version.
    const present = screen.getByRole('spinbutton', { name: 'Present' })
    expect(present).toBeEnabled()
    await user.clear(present)
    await user.type(present, '6')
    await waitFor(() => {
      expect(tried.at(-1)?.members?.filter((m) => m.present)).toHaveLength(6)
    })

    await user.click(screen.getByRole('tab', { name: 'Agenda' }))
    for (const title of screen.getAllByRole('textbox', { name: 'Section title' })) expect(title).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Add section' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Actions for the section/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Minutes' }))
    // E09-b (redesign E11 T6): the preview works on a published version too; the "made from a draft" sentence is gone.
    expect(await screen.findByRole('button', { name: 'Preview with a sample meeting' })).toBeEnabled()
    expect(screen.queryByText(/A sample preview is made from a draft/)).not.toBeInTheDocument()
    await user.click(screen.getByText('List of tags'))
    expect(screen.getByRole('button', { name: 'Copy {{item.notes}}' })).toBeEnabled()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'New draft' }))
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Version' })).toHaveTextContent('Version 3 · Draft')
    })
    await user.click(screen.getByRole('tab', { name: 'Policy' }))
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeEnabled()
    await user.click(screen.getByRole('tab', { name: 'Changes' }))
    expect(await screen.findByText('No changes.')).toBeInTheDocument()
  }, 40_000)

  it('names each field the server refuses by its tab in "Fix these before saving:"', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            errors: [
              { field: 'quorum.minimum', message: 'Must be at least 1.' },
              { field: 'memberAttributes[1].label', message: 'Required.' },
              { field: 'minutes/circulationWorkingDays', message: 'From 1 to 20.' },
              { field: 'outcomes[0].label', message: 'Required.' },
            ],
          },
          { status: 400 },
        ),
      ),
    )
    renderRoute('/admin/committee-types/t1?version=3')

    const name = await screen.findByRole('textbox', { name: /Name/ }, { timeout: 5000 })
    await user.type(name, ' 2')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const alert = await screen.findByText('Fix these before saving:')
    const list = alert.closest('[role="alert"]') ?? alert.parentElement!
    expect(list).toHaveTextContent('Quorum, Never fewer than: Must be at least 1.')
    expect(list).toHaveTextContent('Policy, Member attribute “Non-executive”: Required.')
    expect(list).toHaveTextContent('Minutes, Working days members have to comment: From 1 to 20.')
    expect(list).toHaveTextContent('Outcomes, Approved: Required.')
    // Each also shows under its field on its tab, named by the control (owner feedback 2026-12-19).
    await user.click(screen.getByRole('tab', { name: 'Quorum' }))
    const minimum = screen.getByRole('spinbutton', { name: /Never fewer than/ })
    expect(minimum).toHaveAttribute('aria-invalid', 'true')
    expect(minimum).toHaveAccessibleDescription(/Must be at least 1\./)
    await user.click(screen.getByRole('tab', { name: 'Outcomes' }))
    const label = screen.getByRole('textbox', { name: 'Label for Approved' })
    expect(label).toHaveAttribute('aria-invalid', 'true')
    expect(label).toHaveAccessibleDescription('Required.')
  }, 20_000)

  it('checks the draft on Save before sending it, then on every change (owner feedback 2026-12-19)', async () => {
    const user = userEvent.setup()
    const put = vi.fn()
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, () => {
        put()
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Terms' }, { timeout: 5000 }))
    const deadline = screen.getByRole('spinbutton', { name: /Papers due/ })
    expect(deadline).not.toHaveAttribute('min')
    await user.clear(deadline)
    expect(deadline).toHaveValue(null)
    expect(screen.queryByText('Required.')).not.toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save' })
    await user.click(save)
    await waitFor(() => {
      expect(deadline).toHaveFocus()
    })
    expect(deadline).toHaveAttribute('aria-invalid', 'true')
    expect(deadline).toHaveAccessibleDescription(/Required\./)
    expect(save).toBeEnabled()
    expect(put).not.toHaveBeenCalled()
    // Typed on: the message follows what is typed, and the number stays as typed.
    await user.type(deadline, '40')
    expect(deadline).toHaveValue(40)
    expect(deadline).toHaveAccessibleDescription(/Between 0 and 30\./)
    await user.clear(deadline)
    await user.type(deadline, '4')
    expect(deadline).not.toHaveAttribute('aria-invalid')

    // A new attribute checks its own fields on Add, in the kit's words.
    await user.click(screen.getByRole('tab', { name: 'Policy' }))
    await user.click(screen.getByRole('button', { name: 'Add attribute' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const label = screen.getByRole('textbox', { name: 'Label' })
    await waitFor(() => {
      expect(label).toHaveFocus()
    })
    expect(label).toHaveAccessibleDescription('Required.')
    const key = screen.getByRole('textbox', { name: 'Key' })
    expect(key).toHaveAccessibleDescription(/Required\./)
    await user.type(key, 'independent')
    expect(key).toHaveAccessibleDescription(/Already in use\./)
    await user.clear(key)
    await user.type(key, '9x')
    expect(key).toHaveAccessibleDescription(/Letters and digits, starting with a small letter; 30 at most\./)
  }, 30_000)
})

describe('fieldLabel’s paths (redesign E09 T12)', () => {
  it('splits dotted, slashed and bare paths', async () => {
    const { pathSegments } = await import('./field-labels')
    expect(pathSegments('memberAttributes[0].key')).toEqual(['memberAttributes', '0', 'key'])
    expect(pathSegments('minutes/resolutionNumbering/parts/2')).toEqual([
      'minutes',
      'resolutionNumbering',
      'parts',
      '2',
    ])
    expect(pathSegments('quorum.threshold.count')).toEqual(['quorum', 'threshold', 'count'])
    expect(pathSegments('name')).toEqual(['name'])
  })
})

describe('who a draft affects, the Committees column and Used by (redesign E11 T8)', () => {
  const impact: ForumTypeImpactView = {
    committees: [
      {
        committee: { id: 'f1', code: 'ALCO', name: 'Asset-Liability Committee' },
        nextMeeting: { id: 'm1', startsAt: '2026-12-22T04:00:00Z', timeZone: 'Asia/Dhaka', pinned: true },
        papersDeadline: { workingDays: 7, was: 5, date: '2026-12-11' },
        quorate: false,
        openActions: 4,
      },
      {
        committee: { id: 'f2', code: 'EXCO', name: 'Executive Committee' },
        papersDeadline: { workingDays: 7, was: 5 },
        quorate: true,
      },
    ],
    restricted: 1,
    warnings: 1,
  }

  it('the list has a Committees column', async () => {
    server.use(...handlers([published]))
    renderRoute('/admin/committee-types')

    const row = (await screen.findByRole('link', { name: 'Board committee' }, { timeout: 5000 })).closest('tr')!
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    const column = headers.indexOf('Committees')
    expect(column).toBeGreaterThan(0)
    expect(within(row).getAllByRole('cell')[column - 1]).toHaveTextContent(/^2$/)
  })

  it('a draft says its impact in the version panel; See the impact opens Who this affects on Changes', async () => {
    const user = userEvent.setup()
    const asked: string[] = []
    server.use(
      ...handlers([draft, published]),
      http.get(`${BASE}/:id/versions/:number/impact`, ({ params }) => {
        asked.push(`${String(params.id)}/${String(params.number)}`)
        return HttpResponse.json<ForumTypeImpactView>(impact)
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    const line = await screen.findByText(
      'Impact: 3 committees from their next meeting · 1 warning',
      {},
      { timeout: 5000 },
    )
    expect(asked).toEqual(['t1/3'])
    expect(
      screen.getByText(
        'Used by 3 committees: Asset-Liability Committee and Executive Committee, and 1 more you are not cleared to see.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^Policy/ })).toHaveAttribute('aria-selected', 'true')
    await expectNoA11yViolations(container)

    await user.click(within(line.parentElement!).getByRole('button', { name: 'See the impact' }))
    expect(screen.getByRole('tab', { name: /^Changes/ })).toHaveAttribute('aria-selected', 'true')
    const heading = screen.getByRole('heading', { level: 3, name: 'Who this affects' })
    expect(heading).toHaveFocus()
    const section = screen.getByRole('region', { name: 'Who this affects' })
    expect(within(section).getByRole('note')).toHaveTextContent(
      '1 committee would not be quorate under this rule, even with every voting member present.',
    )
    const table = within(section).getByRole('table', { name: 'Committees this version applies to' })
    const alco = within(table)
      .getByRole('rowheader', { name: /Asset-Liability Committee/ })
      .closest('tr')!
    expect(within(alco).getByRole('link', { name: 'Asset-Liability Committee' })).toHaveAttribute(
      'href',
      '/committees/f1',
    )
    expect(alco).toHaveTextContent('Keeps the current rules')
    expect(alco).toHaveTextContent('7 working days before (was 5)')
    expect(alco).toHaveTextContent('Would be due 11 Dec 2026')
    expect(alco).toHaveTextContent('Cannot be met, even with every voting member present')
    expect(alco).toHaveTextContent('4 open')
    const exco = within(table)
      .getByRole('rowheader', { name: /Executive Committee/ })
      .closest('tr')!
    expect(exco).toHaveTextContent('None scheduled')
    expect(exco).toHaveTextContent('Can be met with every voting member present')
    expect(within(section).getByText(/^The new actions policy applies to open actions at once/)).toBeInTheDocument()
    expect(within(section).getByText('And 1 committee you are not cleared to see.')).toBeInTheDocument()
    // Then what changes, as before.
    expect(screen.getByRole('heading', { level: 3, name: 'What changes' })).toBeInTheDocument()
    expect(screen.getByText('What version 3 changes compared with version 2.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // An edit not saved yet: the impact is the saved draft's, and it says so.
    await user.click(screen.getByRole('tab', { name: /^Quorum/ }))
    const minimum = screen.getByRole('spinbutton', { name: 'Never fewer than' })
    await user.clear(minimum)
    await user.type(minimum, '9')
    await user.click(screen.getByRole('tab', { name: /^Changes/ }))
    expect(
      screen.getByText('This is the impact of the saved draft. Save to see the impact of your changes.'),
    ).toBeInTheDocument()
  }, 30_000)

  it('a version in review opens on Changes with Who this affects first, in Arabic too', async () => {
    server.use(
      ...handlers([inReview, published]),
      http.get(`${BASE}/:id/versions/:number/impact`, () =>
        HttpResponse.json<ForumTypeImpactView>({ committees: [], restricted: 2, warnings: 0 }),
      ),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3', { locale: 'ar' })

    const section = await screen.findByRole('region', { name: 'من يتأثر بهذا' }, { timeout: 5000 })
    expect(await within(section).findByText(/^تستخدم هذا النوع/)).toBeInTheDocument()
    expect(within(section).queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText(/^الأثر:/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a published version names its committees from Used by, with no impact', async () => {
    const asked: string[] = []
    server.use(
      ...handlers([published]),
      http.get(`${BASE}/:id/versions/:number/impact`, () => {
        asked.push('impact')
        return HttpResponse.json({ status: 409, reason: 'WRONG_STATE' }, { status: 409 })
      }),
      http.get(`${BASE}/:id/committees`, () =>
        HttpResponse.json<TypeCommitteesView>({
          committees: [{ id: 'f1', code: 'BRC', name: 'Board Risk Committee' }],
          restricted: 0,
        }),
      ),
    )
    renderRoute('/admin/committee-types/t1')

    expect(
      await screen.findByText('Used by 1 committee: Board Risk Committee.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^Impact:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Changes apply to every committee/)).not.toBeInTheDocument()
    expect(asked).toEqual([])
  }, 20_000)
})
