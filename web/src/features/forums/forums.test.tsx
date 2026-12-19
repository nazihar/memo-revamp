import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  ChangeRoleRequest,
  CloneRequest,
  DissolveRequest,
  EndMemberRequest,
  ForumPolicyResponse,
  ForumResponse,
  ForumTypeResponse,
  MemberChangeResponse,
  MemberRequest,
  MeetingSummaryResponse,
  MemberResponse,
  MyForumResponse,
  RenewRequest,
  SubmissionResponse,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  myForumsHandler,
  myMeetingsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { typeInPicker } from '@/test/picker'
import { media } from '@/test/setup'
import { termEnd, today } from './shared'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession(true).user?.id ?? ''

const brc: ForumResponse = {
  id: 'f1',
  key: 'board-risk',
  code: 'BRC',
  codeLocked: false,
  name: 'Board Risk Committee',
  shortName: 'Risk',
  typeId: 't1',
  typeName: 'Board committee',
  parentId: 'f0',
  parentName: 'Board of Directors',
  status: 'ACTIVE',
  chair: { id: 'u1', name: 'S. Ali' },
  secretaries: [{ id: 'u9', name: 'Company Secretary' }],
  memberCount: 4,
  termWarnings: 1,
  canManageMembers: true,
  canManage: true,
  version: 3,
}

const board: ForumResponse = {
  ...brc,
  id: 'f0',
  key: 'board',
  code: 'BOD',
  name: 'Board of Directors',
  typeId: 't0',
  typeName: 'Board',
  parentId: null,
  parentName: null,
  chair: { id: 'u2', name: 'R. Khan' },
  memberCount: 9,
  termWarnings: 0,
}

const row = (m: Partial<MemberResponse> & Pick<MemberResponse, 'id' | 'role'>): MemberResponse => ({
  kind: 'PERSON',
  voting: true,
  attributes: [],
  startsOn: '2025-07-01',
  termNumber: 1,
  state: 'IN_OFFICE',
  version: 1,
  ...m,
})

const members: MemberResponse[] = [
  row({
    id: 'm1',
    role: 'CHAIR',
    person: { id: 'u1', name: 'S. Ali' },
    attributes: ['independent'],
    termNumber: 2,
    termEndsOn: '2028-06-30',
  }),
  row({
    id: 'm2',
    role: 'MEMBER',
    person: { id: 'u3', name: 'Demo Director' },
    attributes: ['independent'],
    alternate: { id: 'u4', name: 'F. Rahman' },
    termEndsOn: '2026-12-31',
    termEndsInDays: 43,
    version: 4,
  }),
  row({
    id: 'm3',
    role: 'MEMBER',
    kind: 'POSITION',
    positionId: 'p1',
    positionTitle: 'Chief Risk Officer',
    person: { id: 'u5', name: 'N. Hossain' },
  }),
  row({ id: 'm4', role: 'SECRETARY', voting: false, person: { id: 'u9', name: 'Company Secretary' } }),
]

const history: MemberResponse[] = [
  members[0]!,
  row({
    id: 'm0',
    role: 'MEMBER',
    person: { id: 'u1', name: 'S. Ali' },
    startsOn: '2022-07-01',
    termEndsOn: '2025-06-30',
    endedOn: '2025-06-30',
    endReason: 'RENEWED',
    state: 'ENDED',
    authority: 'Board resolution of 12 June 2022',
  }),
]

const policy: ForumPolicyResponse = {
  typeId: 't1',
  typeName: 'Board committee',
  version: 2,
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
  termPolicy: { termMonths: 36, maxTerms: 2, reminderDays: [42, 1] },
  submissionPolicy: { deadlineWorkingDays: 5, lateMode: 'CHAIR_APPROVAL', triageWorkingDays: 5 },
  quorumBasis: 3,
  quorumNeeded: 2,
  quorumOverride: 'NEVER',
  memoResumes: 'AT_MEETING_END',
}

interface Seen {
  memberQueries: URLSearchParams[]
  policyQueries: URLSearchParams[]
}

function handlers(
  forum: ForumResponse = brc,
  permissions: string[] = ['forums.manage', 'forum.types.manage'],
  seen: Seen = { memberQueries: [], policyQueries: [] },
) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API}/forums`, () => HttpResponse.json<ForumResponse[]>([board, forum])),
    http.get(`${API}/forums/:id`, () => HttpResponse.json<ForumResponse>(forum)),
    http.get(`${API}/forums/:id/members`, ({ request }) => {
      const query = new URL(request.url).searchParams
      seen.memberQueries.push(query)
      return HttpResponse.json<MemberResponse[]>(query.get('history') === 'true' ? history : members)
    }),
    http.get(`${API}/forums/:id/policy`, ({ request }) => {
      seen.policyQueries.push(new URL(request.url).searchParams)
      return HttpResponse.json<ForumPolicyResponse>(policy)
    }),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([{ id: 'l0', name: 'Internal', rank: 0 }])),
    http.get(`${API}/admin/forum-types`, () =>
      HttpResponse.json<ForumTypeResponse[]>([
        { id: 't1', code: 'BC', name: 'Board committee', active: true, publishedVersion: 2, committees: 1 },
      ]),
    ),
  ]
}

/** Opens the row menu of [name] on the visible table and picks [action]. */
async function rowAction(user: ReturnType<typeof userEvent.setup>, name: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Actions for ${name}` }, { timeout: 5000 }))
  await user.click(await screen.findByRole('menuitem', { name: action }, { timeout: 5000 }))
}

/** A paper sent to the committee, waiting ([status] QUEUED) or further on. */
const paper = (id: string, status: SubmissionResponse['status'], submittedAt: string): SubmissionResponse => ({
  id,
  forumId: 'f1',
  forumName: brc.name,
  subjectType: 'memo',
  subjectId: `m-${id}`,
  memo: { id: `m-${id}`, reference: 'CR/2026-27/0042', subject: 'Term loan, Delta Textiles' },
  waits: true,
  purpose: 'DECISION',
  status,
  submittedBy: { id: 'u5', name: 'R. Khan' },
  submittedAt,
  version: 1,
})

const change = (m: MemberResponse): MemberChangeResponse => ({ member: m, beyondMaxTerms: false })

describe('committees (Phase 4 E01 T5, flow K)', () => {
  it('lists every committee on All with its type, chair, members and terms needing attention', async () => {
    server.use(...handlers())
    const { container } = renderRoute('/committees?tab=all')

    expect(await screen.findByRole('heading', { level: 1, name: 'Committees' }, { timeout: 5000 })).toBeInTheDocument()
    const cells = within(
      (await screen.findByRole('link', { name: 'Board Risk Committee' })).closest('tr') as HTMLElement,
    )
    expect(cells.getByText('BRC')).toBeInTheDocument()
    expect(cells.getByText('Board committee')).toBeInTheDocument()
    expect(cells.getByText('S. Ali')).toBeInTheDocument()
    expect(cells.getByText('1 term ends soon or has ended')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New committee' })).toBeInTheDocument()
    expect(partsForPath('/committees/f1')).toEqual(expect.arrayContaining(['forums', 'forumAdmin']))
    await expectNoA11yViolations(container)
  })

  it('creates a committee with a key suggested from its name', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const keys: (string | null)[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums`, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        bodies.push(await request.json())
        return HttpResponse.json<ForumResponse>({ ...brc, id: 'f9' }, { status: 201 })
      }),
    )
    const { router } = renderRoute('/committees')

    await user.click(await screen.findByRole('button', { name: 'New committee' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New committee' })
    // A long form: a side sheet (redesign E09 design §3.2).
    expect(dialog).toHaveAttribute('data-side', 'right')
    await user.click(await within(dialog).findByRole('combobox', { name: /Type/ }))
    await user.click(await screen.findByRole('option', { name: 'Board committee' }))
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Board Audit Committee')
    await user.type(within(dialog).getByRole('textbox', { name: /Short name/ }), 'Audit')
    await user.type(within(dialog).getByRole('textbox', { name: /^Code/ }), 'bac')
    expect(within(dialog).getByRole('textbox', { name: /Workflow key/ })).toHaveValue('board-audit-committee')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/committees/f9')
    })
    expect(bodies).toEqual([
      {
        typeId: 't1',
        name: 'Board Audit Committee',
        shortName: 'Audit',
        code: 'BAC',
        key: 'board-audit-committee',
      },
    ])
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
  }, 20_000)

  it('says what is missing under each field, then puts a taken code under Code (redesign E02 T6c)', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.post(`${API}/forums`, () =>
        HttpResponse.json(
          { status: 422, title: 'Invalid', errors: [{ field: 'code', code: 'CODE_TAKEN', message: 'taken' }] },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    renderRoute('/committees')

    await user.click(await screen.findByRole('button', { name: 'New committee' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New committee' })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(5)
    await vi.waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: /Type/ })).toHaveFocus()
    })
    expect(within(dialog).getByRole('button', { name: 'Create' })).toBeEnabled()

    await user.click(within(dialog).getByRole('combobox', { name: /Type/ }))
    await user.click(await screen.findByRole('option', { name: 'Board committee' }))
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Board Audit Committee')
    await user.type(within(dialog).getByRole('textbox', { name: /Short name/ }), 'Audit')
    await user.type(within(dialog).getByRole('textbox', { name: /^Code/ }), 'bac')
    expect(within(dialog).queryByText('Required.')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    const code = within(dialog).getByRole('textbox', { name: /^Code/ })
    await vi.waitFor(() => {
      expect(code).toHaveAttribute('aria-invalid', 'true')
    })
    expect(code).toHaveAccessibleDescription(/Already in use\./)
    expect(code).toHaveValue('BAC')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  }, 20_000)

  it('shows the members in office, the quorum today in the strip with its rule, and another day from In office on', async () => {
    const user = userEvent.setup()
    const seen: Seen = { memberQueries: [], policyQueries: [] }
    server.use(...handlers(brc, ['forums.manage'], seen))
    renderRoute('/committees/f1')

    const table = await screen.findByRole('table', { name: /Members on/ }, { timeout: 5000 })
    const director = within((await within(table).findByText('Demo Director')).closest('tr') as HTMLElement)
    expect(director.getByText('Independent')).toBeInTheDocument()
    expect(director.getByText('F. Rahman')).toBeInTheDocument()
    expect(director.getByText(/1st term, to/)).toBeInTheDocument()
    expect(director.getByText('Ends in 43 days')).toBeInTheDocument()
    const seat = within(within(table).getByText('Chief Risk Officer').closest('tr') as HTMLElement)
    expect(seat.getByText('Now: N. Hossain')).toBeInTheDocument()
    expect(seat.getByText('Ex officio')).toBeInTheDocument()
    expect(seen.memberQueries.at(-1)?.get('on')).toBe(today())

    // The quorum today is in the strip under the title, its rule in words on the fact.
    const quorum = await screen.findByText('2 of 3 voting members')
    expect(quorum.closest('[title]')).toHaveAttribute(
      'title',
      'More than half of the voting members in office, and never fewer than 2, including the chair or a vice-chair, with a majority of them independent.',
    )
    expect(screen.getByText('Quorum today')).toBeInTheDocument()

    // Another day: the list kit's filter button, dashed until a day other than today is chosen.
    await user.click(screen.getByRole('button', { name: 'In office on' }))
    const date = await screen.findByLabelText('Who was in office on')
    await user.clear(date)
    await user.type(date, '2027-03-01{Enter}')
    expect(await screen.findByRole('table', { name: 'Members on Mar 1, 2027' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'In office on: Mar 1, 2027' })).toBeInTheDocument()
    expect(seen.memberQueries.at(-1)?.get('on')).toBe('2027-03-01')
    expect(seen.policyQueries.some((q) => q.get('on') === '2027-03-01')).toBe(true)
    // The strip still says today's quorum.
    expect(screen.getByText('2 of 3 voting members')).toBeInTheDocument()
  }, 20_000)

  it('shows every term as Members’ second view, and the type’s rules in About', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...brc, canManage: false, canManageMembers: false }, []))
    const { router } = renderRoute('/committees/f1')

    await user.click(await screen.findByRole('tab', { name: 'Every term' }, { timeout: 5000 }))
    const table = await screen.findByRole('table', { name: 'Every term of office of Board Risk Committee' })
    expect(await within(table).findByText('Ended: Renewed')).toBeInTheDocument()
    expect(within(table).getByText('Board resolution of 12 June 2022')).toBeInTheDocument()
    expect(screen.getByText(/including those that have ended\. Nothing is deleted\./)).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ view: 'every' })
    })
    expect(screen.queryByRole('tab', { name: 'History' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Policy' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'About this committee' }))
    const about = await screen.findByRole('dialog', { name: 'About this committee' })
    // People: the chair, the secretaries and the members in office, with a way to the list.
    const people = within(within(about).getByRole('region', { name: 'People' }))
    expect(await people.findByText('S. Ali')).toBeInTheDocument()
    expect(people.getByText('Company Secretary')).toBeInTheDocument()
    expect(await people.findByText('4, of whom 3 vote')).toBeInTheDocument()
    // Where it sits: the type, and the committee it reports to as a link.
    const where = within(within(about).getByRole('region', { name: 'Where it sits' }))
    expect(where.getByText('Board committee')).toBeInTheDocument()
    expect(await where.findByRole('link', { name: 'Board of Directors (BOD)' })).toHaveAttribute(
      'href',
      '/committees/f0',
    )
    expect(within(about).getByText('BRC · short name Risk')).toBeInTheDocument()
    // Its rules: where they come from, then short rows.
    const rules = within(within(about).getByRole('region', { name: 'Its rules' }))
    expect(
      rules.getByText(
        'These rules come from its type, Board committee (version 2). Every committee of this type follows them.',
      ),
    ).toBeInTheDocument()
    expect(rules.getByText(/^More than half of the voting members in office/)).toBeInTheDocument()
    expect(rules.getByText('A term usually lasts 36 months.')).toBeInTheDocument()
    expect(rules.getByText('Numbered')).toBeInTheDocument()
    expect(rules.queryByText(/counts as/)).not.toBeInTheDocument()
    expect(rules.getByText('Independent and Non-executive')).toBeInTheDocument()
    expect(within(about).queryByRole('link', { name: 'Change them in the committee type' })).not.toBeInTheDocument()
    expect(within(about).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(router.state.location.search).toEqual({ view: 'every', about: true })

    // "See the members" closes About on the members in office.
    await user.click(within(about).getByRole('button', { name: 'See the members' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument()
  }, 20_000)

  it('keeps the tab and Members’ view in the address, across a change of language and Back', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...brc, canManage: false, canManageMembers: false }, []))
    const { router } = renderRoute('/committees/f1')

    await user.click(await screen.findByRole('tab', { name: 'Every term' }, { timeout: 5000 }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ view: 'every' })
    })
    await user.click(screen.getByRole('button', { name: /^Account menu/ }))
    // Language is a submenu of the account menu (redesign E03 T4): Enter opens it, Enter chooses.
    ;(await screen.findByRole('menuitem', { name: /^Language/ })).focus()
    await user.keyboard('{Enter}')
    ;(await screen.findByRole('menuitemradio', { name: 'العربية' })).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    })
    expect(await screen.findByRole('tab', { name: 'كل المدد' })).toHaveAttribute('aria-selected', 'true')

    // Members, the tab the page opens on, leaves the address; another page and Back return to the tab chosen.
    await user.click(screen.getByRole('tab', { name: 'الحاليون' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    await user.click(screen.getByRole('tab', { name: 'الاجتماعات' }))
    await router.navigate({ to: '/committees' })
    router.history.back()
    expect(await screen.findByRole('tab', { name: 'الاجتماعات' }, { timeout: 5000 })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(router.state.location.search).toEqual({ tab: 'meetings' })
  }, 30_000)

  it('ignores a tab the address names but the page does not have, and leads the old History and Policy on', async () => {
    server.use(...handlers())
    const page = renderRoute('/committees/f1?tab=minutes')
    expect(await screen.findByRole('tab', { name: 'Members' }, { timeout: 5000 })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    page.unmount()

    const history = renderRoute('/committees/f1?tab=history')
    expect(await screen.findByRole('tab', { name: 'Every term' }, { timeout: 5000 })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(history.router.state.location.search).toEqual({ view: 'every' })
    history.unmount()

    renderRoute('/committees/f1?tab=policy')
    expect(await screen.findByRole('dialog', { name: 'About this committee' }, { timeout: 5000 })).toBeInTheDocument()
  }, 20_000)

  it('gives members, officers and oversight a Decisions tab; an observer has none (Phase 4 E08 T6, 2026-12-15)', async () => {
    server.use(...handlers({ ...brc, canManage: false, canManageMembers: false, myRole: 'MEMBER' }, []))
    const page = renderRoute('/committees/f1')
    expect(await screen.findByRole('tab', { name: 'Decisions' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Decisions of this committee' })).not.toBeInTheDocument()
    page.unmount()

    // An observer without oversight has no register.
    server.use(...handlers({ ...brc, canManage: false, canManageMembers: false, myRole: 'OBSERVER' }, []))
    renderRoute('/committees/f1')
    expect(await screen.findByRole('tab', { name: 'Members' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Decisions' })).not.toBeInTheDocument()
  }, 20_000)

  it('puts the next meeting, the seat, the papers waiting and an Edit in About for an administrator (2026-12-15)', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers({ ...brc, myRole: 'SECRETARY' }, ['forums.manage', 'forum.types.manage']),
      myForumsHandler([
        {
          forumId: 'f1',
          name: brc.name,
          code: brc.code,
          role: 'SECRETARY',
          voting: false,
          attributes: [],
          state: 'IN_OFFICE',
          status: 'ACTIVE',
          canOpen: true,
          startsOn: '2025-07-01',
          termNumber: 2,
          termEndsOn: '2027-06-30',
        },
      ]),
      http.get(`${API}/forums/:id/submissions`, () =>
        HttpResponse.json<SubmissionResponse[]>([
          paper('s1', 'QUEUED', new Date(Date.now() - 3 * 86_400_000).toISOString()),
          paper('s2', 'ACCEPTED', new Date().toISOString()),
        ]),
      ),
    )
    const { router } = renderRoute('/committees/f1')

    expect(await screen.findByText('Secretary · does not vote', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('2nd term, to Jun 30, 2027')).toBeInTheDocument()
    // Papers counts only what waits for triage, here and on its tab; the fact opens the tab.
    expect(await screen.findByRole('tab', { name: 'Papers 1' })).toBeInTheDocument()
    expect(screen.getByText('The oldest for 3 days')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1 waiting for triage' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'submissions' })
    })

    await user.click(screen.getByRole('button', { name: 'About this committee' }))
    const about = await screen.findByRole('dialog', { name: 'About this committee' })
    expect(await within(about).findByRole('link', { name: 'Change them in the committee type' })).toHaveAttribute(
      'href',
      '/admin/committee-types/t1',
    )
    await user.click(within(about).getByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog', { name: /^Edit / })).toBeInTheDocument()
    expect(router.state.location.search).toEqual({ tab: 'submissions' })
  }, 30_000)

  it('adds a person with an alternate, a term from the type and an authority', async () => {
    const user = userEvent.setup()
    const bodies: MemberRequest[] = []
    const keys: (string | null)[] = []
    server.use(
      ...handlers(),
      http.get(`${API}/directory/search`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('q') ?? ''
        const person = q.startsWith('Fa')
          ? { id: 'u7', displayName: 'Farah Begum', email: 'farah@bank.example' }
          : { id: 'u8', displayName: 'Omar Siddiq', email: 'omar@bank.example' }
        return HttpResponse.json({ users: [{ person }], positions: [], units: [] })
      }),
      http.post(`${API}/forums/f1/members`, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        bodies.push((await request.json()) as MemberRequest)
        return HttpResponse.json<MemberChangeResponse>(change(members[1]!), { status: 201 })
      }),
    )
    renderRoute('/committees/f1')

    await user.click(await screen.findByRole('button', { name: 'Add member' }, { timeout: 5000 }))
    const sheet = await screen.findByRole('dialog', { name: 'Add a member to Board Risk Committee' })
    expect(within(sheet).getByRole('combobox', { name: 'Role' })).toHaveTextContent('Member')
    expect(within(sheet).queryByText('Only an administrator can appoint a chair or a secretary.')).toBeNull()
    await typeInPicker(user, within(sheet).getByRole('combobox', { name: 'Person' }), 'Fa')
    await user.click(await screen.findByRole('option', { name: /Farah Begum/ }))
    await user.click(within(sheet).getByRole('checkbox', { name: 'Independent' }))
    await typeInPicker(user, within(sheet).getByRole('combobox', { name: /Alternate/ }), 'Om')
    await user.click(await screen.findByRole('option', { name: /Omar Siddiq/ }))
    expect(within(sheet).getByText('36 months, as the type says.')).toBeInTheDocument()
    await user.type(within(sheet).getByRole('textbox', { name: /Authority/ }), 'Board resolution of 12 Oct 2026')
    await user.click(within(sheet).getByRole('button', { name: 'Add member' }))

    await vi.waitFor(() => {
      expect(bodies).toHaveLength(1)
    })
    expect(bodies[0]).toEqual({
      userId: 'u7',
      role: 'MEMBER',
      startsOn: today(),
      voting: true,
      attributes: ['independent'],
      alternateUserId: 'u8',
      termEndsOn: termEnd(today(), 36),
      authority: 'Board resolution of 12 Oct 2026',
    })
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
  }, 30_000)

  it('a secretary is not offered Chair or Secretary, is told why, and has no menu on chairs, secretaries or their own row', async () => {
    const user = userEvent.setup()
    const asSecretary = { ...brc, canManage: false, myRole: 'SECRETARY' as const }
    server.use(
      ...handlers(asSecretary, []),
      http.get(`${API}/forums/:id/members`, () =>
        HttpResponse.json<MemberResponse[]>([
          ...members.slice(0, 3),
          row({ id: 'm4', role: 'SECRETARY', voting: false, person: { id: ME, name: 'Nadia Karim' } }),
        ]),
      ),
    )
    renderRoute('/committees/f1')

    expect(
      await screen.findByRole('button', { name: 'Actions for Demo Director' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Actions for S. Ali' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Actions for Nadia Karim' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Add member' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add a member to Board Risk Committee' })
    await user.click(within(sheet).getByRole('combobox', { name: 'Role' }))
    const roles = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(roles).toEqual(['Vice-chair', 'Member', 'Standing invitee', 'Observer'])
    expect(within(sheet).getByText('Only an administrator can appoint a chair or a secretary.')).toBeInTheDocument()
  }, 20_000)

  it('renews a term from the day after it ends and warns past the most consecutive terms', async () => {
    const user = userEvent.setup()
    const bodies: RenewRequest[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/members/m1/renew`, async ({ request }) => {
        bodies.push((await request.json()) as RenewRequest)
        return HttpResponse.json<MemberChangeResponse>({ member: members[0]!, beyondMaxTerms: true })
      }),
    )
    renderRoute('/committees/f1')

    await rowAction(user, 'S. Ali', 'Renew term')
    const dialog = await screen.findByRole('dialog', { name: 'Renew the term of S. Ali' })
    expect(within(dialog).getByText('Term 3 starts on Jul 1, 2028.')).toBeInTheDocument()
    expect(within(dialog).getByRole('note')).toHaveTextContent('This will be term 3. The type allows at most 2')
    expect(within(dialog).getByLabelText(/New term ends/)).toHaveValue('30 Jun 2031')
    await user.click(within(dialog).getByRole('button', { name: 'Renew' }))

    await vi.waitFor(() => {
      expect(bodies).toEqual([{ termEndsOn: '2031-06-30' }])
    })
  }, 20_000)

  it('changes a role from a date, and ends a membership behind its version with a reason', async () => {
    const user = userEvent.setup()
    const roleBodies: ChangeRoleRequest[] = []
    const endBodies: EndMemberRequest[] = []
    const matches: (string | null)[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/members/m2/change-role`, async ({ request }) => {
        roleBodies.push((await request.json()) as ChangeRoleRequest)
        return HttpResponse.json<MemberChangeResponse>(change(members[1]!))
      }),
      http.post(`${API}/forums/f1/members/m2/end`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        endBodies.push((await request.json()) as EndMemberRequest)
        return HttpResponse.json<MemberChangeResponse>(change(members[1]!))
      }),
    )
    renderRoute('/committees/f1')

    await rowAction(user, 'Demo Director', 'Change role')
    const roleDialog = await screen.findByRole(
      'dialog',
      { name: 'Change the role of Demo Director' },
      { timeout: 5_000 },
    )
    await user.click(within(roleDialog).getByRole('combobox', { name: 'New role' }))
    await user.click(await screen.findByRole('option', { name: 'Vice-chair' }))
    const from = within(roleDialog).getByLabelText(/^First day in the new role/)
    await user.clear(from)
    await user.type(from, '2027-01-01')
    await user.click(within(roleDialog).getByRole('button', { name: 'Change role' }))
    await vi.waitFor(
      () => {
        expect(roleBodies).toEqual([{ role: 'VICE_CHAIR', voting: true, from: '2027-01-01' }])
      },
      { timeout: 5_000 },
    )
    await vi.waitFor(
      () => {
        expect(screen.queryByRole('dialog')).toBeNull()
      },
      { timeout: 5_000 },
    )

    await rowAction(user, 'Demo Director', 'End membership')
    const endDialog = await screen.findByRole(
      'dialog',
      { name: 'End the membership of Demo Director' },
      { timeout: 5_000 },
    )
    await user.click(within(endDialog).getByRole('radio', { name: 'Other' }))
    await user.click(within(endDialog).getByRole('button', { name: 'End membership' }))
    expect(within(endDialog).getByText('Required.')).toBeInTheDocument()
    await user.type(within(endDialog).getByRole('textbox', { name: /Details/ }), 'Left the bank')
    await user.click(within(endDialog).getByRole('button', { name: 'End membership' }))
    await vi.waitFor(
      () => {
        expect(endBodies).toEqual([{ reason: 'OTHER', endedOn: today(), note: 'Left the bank' }])
      },
      { timeout: 5_000 },
    )
    expect(matches).toEqual(['"4"'])
  }, 30_000)

  it('says why a change was refused, in words, inside the form', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/members/m2/change-role`, () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Conflict', status: 409, reason: 'ONE_CHAIR' },
          { status: 409 },
        ),
      ),
    )
    renderRoute('/committees/f1')

    await rowAction(user, 'Demo Director', 'Change role')
    const dialog = await screen.findByRole('dialog', { name: 'Change the role of Demo Director' })
    await user.click(within(dialog).getByRole('combobox', { name: 'New role' }))
    await user.click(await screen.findByRole('option', { name: 'Chair' }))
    await user.click(within(dialog).getByRole('button', { name: 'Change role' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The committee already has a chair for part of that time.',
    )
  }, 20_000)

  it('clones a committee with its current members and opens the copy', async () => {
    const user = userEvent.setup()
    const bodies: CloneRequest[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/clone`, async ({ request }) => {
        bodies.push((await request.json()) as CloneRequest)
        return HttpResponse.json<ForumResponse>({ ...brc, id: 'f8' }, { status: 201 })
      }),
    )
    const { router } = renderRoute('/committees/f1')

    await user.click(await screen.findByRole('button', { name: 'More actions' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Clone' }))
    const dialog = await screen.findByRole('dialog', { name: 'Clone Board Risk Committee' })
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Board Risk Committee 2027')
    await user.type(within(dialog).getByRole('textbox', { name: /Short name/ }), 'Risk 27')
    await user.type(within(dialog).getByRole('textbox', { name: /^Code/ }), 'BRC27')
    expect(within(dialog).getByRole('checkbox', { name: 'Copy the current members' })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Clone' }))

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/committees/f8')
    })
    expect(bodies).toEqual([
      {
        name: 'Board Risk Committee 2027',
        shortName: 'Risk 27',
        code: 'BRC27',
        key: 'board-risk-committee-2027',
        withMembers: true,
        startsOn: today(),
      },
    ])
  }, 20_000)

  it('dissolves only with a reason, behind the committee’s version, saying the history stays', async () => {
    const user = userEvent.setup()
    const bodies: DissolveRequest[] = []
    const matches: (string | null)[] = []
    server.use(
      ...handlers(),
      http.post(`${API}/forums/f1/dissolve`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push((await request.json()) as DissolveRequest)
        return HttpResponse.json<ForumResponse>({ ...brc, status: 'DISSOLVED' })
      }),
    )
    renderRoute('/committees/f1')

    await user.click(await screen.findByRole('button', { name: 'More actions' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Dissolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Dissolve Board Risk Committee?' })
    expect(dialog).toHaveTextContent('Its members and history stay. There is no way back')
    await user.click(within(dialog).getByRole('button', { name: 'Dissolve' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    expect(bodies).toEqual([])
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Merged into the audit committee')
    await user.click(within(dialog).getByRole('button', { name: 'Dissolve' }))

    await vi.waitFor(() => {
      expect(bodies).toEqual([{ reason: 'Merged into the audit committee', dissolvedOn: today() }])
    })
    expect(matches).toEqual(['"3"'])
  }, 20_000)

  it('makes each committee a card on phones on All: the code and type, then the chair and size, then the warning (E09 T4)', async () => {
    media.phone = true
    server.use(...handlers())
    const { container } = renderRoute('/committees?tab=all')
    const list = await screen.findByRole('list', { name: 'All committees' }, { timeout: 5000 })
    const card = (await within(list).findByRole('link', { name: 'Board Risk Committee' })).closest('li') as HTMLElement
    const line = (n: number) =>
      Array.from(card.querySelector(`[data-phone-line="${String(n)}"]`)?.children ?? [], (c) => c.textContent)
    expect(line(1)).toEqual(['BRC', 'Board committee'])
    expect(line(2)).toEqual(['Chair: S. Ali', '4 members'])
    expect(line(3)).toEqual(['1 term ends soon or has ended'])
    expect(within(card).getByText('Active')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('puts the way back above the title, and gives a dissolved committee only Clone (E09 T4)', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers({
        ...brc,
        status: 'DISSOLVED',
        dissolvedOn: '2026-06-30',
        dissolvedReason: 'Merged',
        canManageMembers: false,
      }),
    )
    renderRoute('/committees/f1')
    const title = await screen.findByRole(
      'heading',
      { level: 1, name: 'Board Risk Committee (BRC)' },
      { timeout: 5000 },
    )
    const back = screen.getByRole('link', { name: 'Back to Committees' })
    expect(back).toHaveAttribute('href', '/committees')
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual(['Clone'])
  }, 20_000)

  it('on phones puts the tabs in pills, About and the ⋯ menu in one bottom sheet and each member on a card (E09 T4)', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/committees/f1')
    expect(
      await screen.findByRole('tablist', { name: 'Parts of the committee page' }, { timeout: 5000 }),
    ).toHaveAttribute('data-look', 'pills')
    const list = await screen.findByRole('list', { name: /^Members on / })
    const card = (await within(list).findByText('Demo Director')).closest('li') as HTMLElement
    expect(Array.from(card.querySelector('[data-phone-line="1"]')?.children ?? [], (c) => c.textContent)).toEqual([
      'Member',
      'votes',
      'alternate F. Rahman',
    ])
    expect(card.querySelector('[data-phone-line="3"]')).toHaveTextContent('Ends in 43 days')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const sheet = await screen.findByRole('dialog', { name: 'More actions' })
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['About this committee', 'Add member', 'Clone', 'Edit', 'Dissolve', 'Close'])
  }, 20_000)

  it('reads in Arabic, right to left, with the quorum translated', async () => {
    server.use(...handlers())
    const { container } = renderRoute('/committees/f1', { locale: 'ar' })

    expect(await screen.findByRole('tab', { name: 'الأعضاء' }, { timeout: 5000 })).toBeInTheDocument()
    expect(document.documentElement.dir).toBe('rtl')
    const quorum = await screen.findByText('2 من أصل 3 من الأعضاء ذوي حق التصويت')
    expect(quorum.closest('[title]')?.getAttribute('title')).toMatch(/^أكثر من نصف الأعضاء الحاليين ذوي حق التصويت/)
    await screen.findByText('Demo Director')
    await expectNoA11yViolations(container)
  }, 20_000)
})

describe('Committees: Mine, All, Former (2026-12-15, flow L1 folded in)', () => {
  const mine: MyForumResponse[] = [
    {
      forumId: 'f1',
      name: 'Board Risk Committee',
      code: 'BRC',
      status: 'ACTIVE',
      role: 'MEMBER',
      voting: true,
      attributes: ['independent'],
      state: 'IN_OFFICE',
      startsOn: '2024-01-01',
      termEndsOn: '2026-12-31',
      termNumber: 1,
      canOpen: true,
    },
    {
      forumId: 'f5',
      name: 'Old Credit Committee',
      code: 'OCC',
      status: 'ACTIVE',
      role: 'MEMBER',
      voting: false,
      attributes: [],
      state: 'ENDED',
      startsOn: '2020-01-01',
      endedOn: '2023-12-31',
      termNumber: 1,
      canOpen: false,
    },
  ]

  /** The committee's next meeting, three days on, 10:00–12:00 in Dhaka. */
  const nextMeeting = (): MeetingSummaryResponse => {
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    return {
      id: 'm1',
      forumId: 'f1',
      forumName: 'Board Risk Committee',
      forumCode: 'BRC',
      kind: 'ORDINARY',
      startsAt: `${day}T04:00:00Z`,
      endsAt: `${day}T06:00:00Z`,
      localStartsAt: `${day}T10:00:00`,
      localEndsAt: `${day}T12:00:00`,
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      label: 'BRC 3/2026',
      status: 'SCHEDULED',
      relation: 'MEMBER',
      rsvp: { capacity: 'MEMBER', alternateAttends: false, stale: false, canAnswer: true },
    }
  }

  it('opens on Mine: role, vote and attributes, term, chair and next meeting; Former holds the rest', async () => {
    const user = userEvent.setup()
    server.use(...handlers(brc, []), myForumsHandler(mine), myMeetingsHandler([nextMeeting()]))
    const { container, router } = renderRoute('/committees')

    expect(await screen.findByText('Member · votes · Independent', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('1 committee · next meeting first')).toBeInTheDocument()
    expect(screen.getByRole('search', { name: 'Search committees' })).toBeInTheDocument()
    const row = within(screen.getByRole('link', { name: 'Board Risk Committee' }).closest('tr') as HTMLElement)
    expect(row.getByText('BRC')).toBeInTheDocument()
    expect(row.getByText('Term 1 ends on Dec 31, 2026')).toBeInTheDocument()
    expect(await row.findByText('S. Ali')).toBeInTheDocument()
    // The next meeting: its date is the link, its times on the meeting's clock under it.
    const date = await row.findByRole('link', { name: /^\w{3}, \w{3} \d{1,2}, \d{4}$/ })
    expect(date).toHaveAttribute('href', '/meetings/m1')
    expect(row.getByText('10:00 AM – 12:00 PM Dhaka time')).toBeInTheDocument()
    // Not one who sees every committee: no All, and no New committee; Former, because there is one.
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label') ?? t.textContent)).toEqual([
      'Mine, 1',
      'Former, 1',
    ])
    expect(screen.queryByRole('button', { name: 'New committee' })).toBeNull()
    expect(screen.queryByText('Old Credit Committee')).toBeNull()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Former, 1' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'former' })
    })
    const former = within((await screen.findByText('Old Credit Committee')).closest('tr') as HTMLElement)
    expect(screen.getByText('1 committee · the latest ended first')).toBeInTheDocument()
    expect(former.getByText('Ended on Dec 31, 2023')).toBeInTheDocument()
    expect(former.queryByRole('link')).toBeNull()
    expect(screen.getByText(/so only your own membership is shown/)).toBeInTheDocument()
  }, 20_000)

  it('offers All and New committee to administrators, and says so when they sit on none', async () => {
    server.use(...handlers(), myForumsHandler([]))
    renderRoute('/committees')
    expect(
      await screen.findByText('You do not sit on any committee. All shows every committee.', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label') ?? t.textContent)).toEqual([
      'Mine',
      'All, 2',
    ])
    expect(screen.getByRole('button', { name: 'New committee' })).toBeInTheDocument()
  }, 20_000)

  it('finds a committee by its name or code, says how many match, and clears (2026-12-17)', async () => {
    const user = userEvent.setup()
    server.use(...handlers(), myForumsHandler([]))
    const { container } = renderRoute('/committees?tab=all')
    expect(await screen.findByText('2 committees · by name', {}, { timeout: 5000 })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'All committees' })
    const names = () =>
      within(table)
        .queryAllByRole('link')
        .map((l) => l.textContent)
    expect(names()).toEqual(['Board of Directors', 'Board Risk Committee'])
    await expectNoA11yViolations(container)

    const words = screen.getByRole('searchbox', { name: 'Search committees' })
    await user.type(words, 'brc')
    expect(await screen.findByText('1 of 2 match')).toBeInTheDocument()
    expect(names()).toEqual(['Board Risk Committee'])

    await user.clear(words)
    await user.type(words, 'directors board')
    await waitFor(() => {
      expect(names()).toEqual(['Board of Directors'])
    })

    await user.clear(words)
    await user.type(words, 'audit')
    expect(await screen.findByText('No committee matches “audit”')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('2 committees · by name')).toBeInTheDocument()
    expect(words).toHaveValue('')
  }, 20_000)

  it('opens Mine from the old address, with no tabs when Mine is all there is', async () => {
    server.use(...handlers(brc, []), myForumsHandler(mine.slice(0, 1)))
    const { router } = renderRoute('/me/committees')
    expect(await screen.findByRole('link', { name: 'Board Risk Committee' }, { timeout: 5000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/committees')
    expect(screen.queryByRole('tablist')).toBeNull()
  }, 20_000)

  it('puts a line on the home page while the user sits on a committee', async () => {
    server.use(...handlers(brc, []), myForumsHandler(mine))
    renderRoute('/')
    const link = await screen.findByRole('link', { name: /Your committees/ }, { timeout: 5000 })
    expect(link).toHaveAttribute('href', '/committees')
    expect(link).toHaveTextContent('Board Risk Committee')
    expect(link).not.toHaveTextContent('Old Credit Committee')
  })
})
