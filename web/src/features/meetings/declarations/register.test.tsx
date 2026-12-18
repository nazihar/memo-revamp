import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DeclarationRegisterResponse,
  DeclarationRegisterRowResponse,
  ForumResponse,
  MemberResponse,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const API = `${API_ORIGIN}/api/v1`

const forum = (id: string, name: string, over: Partial<ForumResponse> = {}): ForumResponse => ({
  id,
  key: id,
  code: id.toUpperCase(),
  codeLocked: true,
  name,
  shortName: name,
  canManage: false,
  canManageMembers: false,
  memberCount: 7,
  secretaries: [],
  status: 'ACTIVE',
  termWarnings: 0,
  typeId: 't1',
  typeName: 'Board committee',
  version: 0,
  ...over,
})

const forums = [forum('f1', 'Board Risk Committee'), forum('f2', 'Asset Liability Committee')]

const members: MemberResponse[] = [
  {
    id: 's1',
    kind: 'PERSON',
    person: { id: 'u2', name: 'Demo Director' },
    role: 'MEMBER',
    state: 'IN_OFFICE',
    startsOn: '2026-01-01',
    termNumber: 1,
    version: 0,
    voting: true,
    attributes: [],
  },
]

const row = (over: Partial<DeclarationRegisterRowResponse> & Pick<DeclarationRegisterRowResponse, 'id'>) =>
  ({
    meetingId: 'm1',
    meetingLabel: 'BRC 3/2026',
    meetingDate: '2026-12-12',
    meetingStatus: 'SCHEDULED',
    forumId: 'f1',
    committee: 'Board Risk Committee',
    itemId: 'i5',
    itemNumber: '5',
    itemTitle: 'Term loan, Delta Textiles',
    user: { id: 'u2', name: 'Demo Director' },
    nature: 'Brother-in-law is a director of Delta Textiles.',
    intent: 'LEAVE',
    source: 'ON_BEHALF',
    how: 'EMAIL',
    recordedBy: { id: 'u9', name: 'Company Secretary' },
    declaredAt: '2026-12-09T08:10:00Z',
    atMeeting: false,
    correction: false,
    state: 'RECUSED',
    ...over,
  }) satisfies DeclarationRegisterRowResponse

const first: DeclarationRegisterResponse = {
  items: [
    row({ id: 'd1' }),
    row({
      id: 'd2',
      itemId: 'i7',
      itemNumber: '7',
      itemTitle: 'Liquidity stress results',
      user: { id: 'u3', name: 'R. Khan' },
      nature: 'Holds shares in a bank in the stress set.',
      source: 'SELF',
      how: 'IN_APP',
      intent: 'ASK_CHAIR',
      state: 'TAKING_PART',
      ruling: {
        by: { id: 'u1', name: 'S. Ali' },
        onBehalfBy: { id: 'u9', name: 'Company Secretary' },
        how: 'PHONE',
        outcome: 'TAKE_PART',
        note: 'Shareholding below 0.1%.',
        at: '2026-12-10T05:00:00Z',
      },
    }),
  ],
  nextCursor: 'c2',
}

const second: DeclarationRegisterResponse = {
  items: [
    row({
      id: 'd3',
      meetingId: 'm2',
      meetingLabel: 'ALCO 9/2026',
      meetingDate: '2026-10-03',
      forumId: 'f2',
      committee: 'Asset Liability Committee',
      itemId: 'i4',
      itemNumber: '4',
      itemTitle: null,
      nature: null,
      user: { id: 'u8', name: 'T. Islam' },
      source: 'MEMO',
      how: 'SYSTEM',
    }),
  ],
  nextCursor: null,
}

interface State {
  reads: URLSearchParams[]
  exports: URLSearchParams[]
}

function setup(
  options: { permissions?: string[]; refuse?: number; exportStatus?: number[]; empty?: boolean } = {},
): State {
  const state: State = { reads: [], exports: [] }
  const statuses = [...(options.exportStatus ?? [200])]
  server.use(
    sessionHandler(signedInSession()),
    accessHandler(options.permissions ?? ['forum.read']),
    csrfHandler(),
    http.get(`${API}/forums`, () => HttpResponse.json<ForumResponse[]>(forums)),
    http.get(`${API}/forums/f1/members`, () => HttpResponse.json<MemberResponse[]>(members)),
    http.get(`${API}/declarations`, ({ request }) => {
      const params = new URL(request.url).searchParams
      state.reads.push(params)
      if (options.refuse) {
        return HttpResponse.json({ status: options.refuse, title: 'Refused' }, { status: options.refuse })
      }
      if (options.empty) return HttpResponse.json<DeclarationRegisterResponse>({ items: [], nextCursor: null })
      return HttpResponse.json<DeclarationRegisterResponse>(params.get('cursor') === 'c2' ? second : first)
    }),
    http.get(`${API}/declarations/export`, ({ request }) => {
      state.exports.push(new URL(request.url).searchParams)
      const status = statuses.shift() ?? 200
      if (status === 429) {
        return HttpResponse.json(
          { type: 'urn:memo:problem:rate-limited', status: 429, title: 'Too many requests' },
          { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }
      return new HttpResponse('xlsx', {
        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      })
    }),
  )
  return state
}

const created = vi.fn(() => 'blob:declarations')

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { value: created, configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  created.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the register of declarations (Phase 4 E04 T8, flow U; the Declarations board)', () => {
  it('lists declarations across committees newest first, each row opening the meeting’s declarations', async () => {
    const user = userEvent.setup()
    const state = setup()
    const { container } = renderRoute('/declarations')

    expect(partsForPath('/declarations')).toEqual(['declarations'])
    expect(await screen.findByRole('heading', { name: 'Register of declarations of interest' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Declarations of interest in the committees you oversee. A row opens the meeting’s declarations.',
      ),
    ).toBeInTheDocument()
    // In the menu for oversight access.
    expect(
      (await screen.findAllByRole('link', { name: 'Declarations of interest' })).some(
        (l) => l.getAttribute('href') === '/declarations',
      ),
    ).toBe(true)
    // The list kit: dashed filters, no search box, Export at the end, and the line under the toolbar.
    const toolbar = screen.getByRole('search', { name: 'Filter the register' })
    expect(within(toolbar).queryByRole('searchbox')).toBeNull()
    expect(within(toolbar).getByRole('button', { name: 'Committee' })).toBeInTheDocument()
    expect(within(toolbar).getByRole('button', { name: 'State' })).toBeInTheDocument()
    expect(within(toolbar).getByRole('button', { name: 'Meeting date' })).toBeInTheDocument()
    // The member filter waits for a committee.
    expect(within(toolbar).queryByRole('button', { name: 'Member' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByText('Newest first.')).toBeInTheDocument()
    expect(
      screen.getByText('Export takes the rows under these filters, at most 20,000, and is recorded in the audit log.'),
    ).toBeInTheDocument()

    const table = await screen.findByRole('table', { name: 'Declarations of interest, newest first' })
    expect(await within(table).findByText('Brother-in-law is a director of Delta Textiles.')).toBeInTheDocument()
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Member', 'Item', 'Interest', 'Decision', 'State'])
    const rows = within(table).getAllByRole('row')
    const [, loan, stress] = rows
    if (!loan || !stress) throw new Error('no rows')
    expect(within(loan).getByRole('rowheader')).toHaveTextContent(
      /^Demo DirectorBy email, recorded by Company Secretary/,
    )
    expect(within(loan).getByRole('link', { name: '5 Term loan, Delta Textiles' })).toHaveAttribute(
      'href',
      '/meetings/m1?tab=declarations',
    )
    expect(loan).toHaveTextContent('BRC 3/2026 · Dec 12, 2026')
    expect(loan).toHaveTextContent('Leaving the room')
    expect(loan.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'neutral')
    expect(stress.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'ok')
    expect(stress).toHaveTextContent('Taking part')
    expect(stress).toHaveTextContent(
      /S\. Ali decided: may take part, .*; recorded by Company Secretary \(by phone\)\. Note: “Shareholding below 0\.1%\.”/,
    )
    expect(state.reads[0]?.toString()).toBe('')
    await expectNoA11yViolations(container)

    // Show more: the next batch by its cursor.
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await within(table).findByText(/ALCO 9\/2026/)).toBeInTheDocument()
    expect(state.reads.at(-1)?.get('cursor')).toBe('c2')
    const restricted = within(table).getAllByRole('row').at(-1)
    if (!restricted) throw new Error('no last row')
    expect(restricted).toHaveTextContent('4 Restricted item')
    expect(restricted).toHaveTextContent('(restricted item)')
    expect(restricted).toHaveTextContent('Carried over from the memo')
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  }, 30_000)

  it('filters at once by committee, member, state and dates, and exports the rows under the filters', async () => {
    const user = userEvent.setup()
    const state = setup({ exportStatus: [200, 429] })
    renderRoute('/declarations?forumId=f1')

    // The committee from the address is chosen; its members can now be chosen.
    const committee = await screen.findByRole('button', { name: 'Committee: Board Risk Committee' })
    await waitFor(() => {
      expect(state.reads.at(-1)?.get('forumId')).toBe('f1')
    })
    await user.click(screen.getByRole('button', { name: 'Member' }))
    await user.click(await screen.findByRole('radio', { name: 'Demo Director' }))
    await waitFor(() => {
      expect(Object.fromEntries(state.reads.at(-1) ?? [])).toEqual({ forumId: 'f1', userId: 'u2' })
    })
    expect(screen.getByRole('button', { name: 'Member: Demo Director' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'State' }))
    await user.click(await screen.findByRole('radio', { name: 'Waiting for a decision' }))
    await user.click(screen.getByRole('button', { name: 'Meeting date' }))
    await user.type(await screen.findByLabelText('From'), '01/01/2026')
    await user.type(screen.getByLabelText('To'), '31/12/2026')
    await waitFor(() => {
      expect(Object.fromEntries(state.reads.at(-1) ?? [])).toEqual({
        forumId: 'f1',
        userId: 'u2',
        state: 'AWAITING_RULING',
        from: '2026-01-01',
        to: '2026-12-31',
      })
    })
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Meeting date: Jan 1, 2026 – Dec 31, 2026' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(await screen.findByText('The workbook has been downloaded.')).toBeInTheDocument()
    expect(created).toHaveBeenCalledTimes(1)
    expect(Object.fromEntries(state.exports[0] ?? [])).toEqual({
      forumId: 'f1',
      userId: 'u2',
      state: 'AWAITING_RULING',
      from: '2026-01-01',
      to: '2026-12-31',
    })
    // Rate-limited: said in words.
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(
      await screen.findByText('You have exported this register several times in the last hour. Try again later.'),
    ).toBeInTheDocument()

    // Clearing the committee clears the member, and its filter goes.
    await user.click(committee)
    await user.click(await screen.findByRole('button', { name: 'Clear' }))
    await waitFor(() => {
      expect(Object.fromEntries(state.reads.at(-1) ?? [])).toEqual({
        state: 'AWAITING_RULING',
        from: '2026-01-01',
        to: '2026-12-31',
      })
    })
    expect(screen.queryByRole('button', { name: /^Member/ })).toBeNull()
    // Clear filters: every filter off.
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => {
      expect(state.reads.at(-1)?.toString()).toBe('')
    })
  }, 30_000)

  it('is for oversight and officers only: others read why, and nothing else', async () => {
    setup({ permissions: [], refuse: 403 })
    renderRoute('/declarations')
    expect(await screen.findByText('You cannot read this register')).toBeInTheDocument()
    expect(
      screen.getByText(
        'This register is for auditors and administrators, and for the secretaries and chairs of each committee.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('search')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
    // Not in the menu without oversight access.
    expect(
      screen
        .queryAllByRole('link', { name: 'Declarations of interest' })
        .filter((l) => l.getAttribute('href') === '/declarations'),
    ).toEqual([])
    expect(screen.queryByRole('table')).toBeNull()
  }, 30_000)

  it('says when nothing matches, with Clear filters', async () => {
    const user = userEvent.setup()
    const state = setup({ empty: true })
    renderRoute('/declarations?forumId=f1')
    expect(await screen.findByText('No declarations match these filters.')).toBeInTheDocument()
    const clears = screen.getAllByRole('button', { name: 'Clear filters' })
    await user.click(clears.at(-1) ?? clears[0]!)
    await waitFor(() => {
      expect(state.reads.at(-1)?.toString()).toBe('')
    })
  }, 30_000)

  it('reads right to left in Arabic without accessibility violations', async () => {
    setup()
    const { container } = renderRoute('/declarations', { locale: 'ar' })
    expect(await screen.findByRole('heading', { name: 'سجل الإفصاحات عن المصالح' })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    const table = await screen.findByRole('table', { name: 'الإفصاحات عن المصالح، الأحدث أولًا' })
    expect((await within(table).findAllByText('سيغادر القاعة')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'تصدير' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 30_000)

  it('on a phone: one Filters sheet, and cards with the item, the state and one line each', async () => {
    const user = userEvent.setup()
    media.phone = true
    const state = setup()
    const { container } = renderRoute('/declarations')
    const list = await screen.findByRole('list', { name: 'Declarations of interest, newest first' })
    expect(screen.queryByRole('table')).toBeNull()
    const cards = await within(list).findAllByRole('listitem')
    expect(cards.map((c) => c.querySelector('[data-row-title]')?.textContent)).toEqual([
      '5 Term loan, Delta Textiles',
      '7 Liquidity stress results',
    ])
    const [first, second] = cards
    expect(first?.querySelector('[data-phone-end]')).toHaveTextContent('Leaving the room')
    // The member, the meeting and the day on one line, joined by "·" (drawn by the stylesheet, so not in the text).
    expect(Array.from(first?.querySelector('[data-phone-line="1"]')?.children ?? []).map((c) => c.textContent)).toEqual(
      ['Demo Director', 'BRC 3/2026', 'Dec 12, 2026'],
    )
    expect(first?.querySelector('[data-phone-line="2"]')).toHaveTextContent(
      'Brother-in-law is a director of Delta Textiles.',
    )
    expect(first?.querySelector('[data-phone-line="4"]')).toHaveTextContent(/^By email, recorded by Company Secretary/)
    expect(second?.querySelector('[data-phone-line="3"]')).toHaveTextContent(
      /^S\. Ali decided: may take part, .*Note: “Shareholding below 0\.1%\.”$/,
    )
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await within(list).findByText('4 Restricted item')).toBeInTheDocument()
    expect(state.reads.at(-1)?.get('cursor')).toBe('c2')

    // The Filters sheet: each filter as choices, the dates as two fields; the list follows at once.
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filters' })
    expect(within(sheet).getByRole('group', { name: 'Meeting date' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('radio', { name: 'Waiting for a decision' }))
    await waitFor(() => {
      expect(state.reads.at(-1)?.get('state')).toBe('AWAITING_RULING')
    })
    await user.click(within(sheet).getByRole('button', { name: 'Show declarations' }))
    expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeInTheDocument()
  }, 30_000)
})
