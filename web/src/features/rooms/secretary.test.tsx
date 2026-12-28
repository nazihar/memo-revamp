import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { ForumResponse, ForumRoomResponse } from '@/api/generated/types.gen'
import { RoomPolicyTab } from '@/features/forum-types/RoomPolicyTab'
import type { TypeSettings } from '@/features/forum-types/settings'
import { server } from '@/test/msw'
import { expectFocused } from '@/test/focus'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import {
  API,
  CHAIR,
  draft,
  INVITEE,
  invitee,
  OPEN_ROOM,
  OPEN_SUMMARY,
  problem,
  room,
  roomBackend,
  SECRETARY,
  summary,
} from './rooms.fixtures'

const forum = (over: Partial<ForumResponse> = {}): ForumResponse => ({
  id: 'f1',
  key: 'mcc',
  code: 'MCC',
  codeLocked: true,
  name: 'Management Credit Committee',
  shortName: 'MCC',
  status: 'ACTIVE',
  typeId: 't1',
  typeName: 'Management committee',
  classificationId: 'l2',
  canManage: false,
  canManageMembers: false,
  myRole: 'SECRETARY',
  memberCount: 4,
  secretaries: [],
  termWarnings: 0,
  version: 1,
  ...over,
})

const ROOMS: ForumRoomResponse[] = [
  {
    meetingId: 'm1',
    label: 'MCC R2/2026',
    title: 'Year-end credit proposals',
    state: 'OPEN',
    closesAt: '2026-11-26T11:00:00Z',
    timeZone: 'Asia/Dhaka',
    invitees: 6,
    signedOff: 4,
  },
  {
    meetingId: 'm2',
    title: 'Branch expansion loans',
    state: 'DRAFT',
    closesAt: '2026-12-03T11:00:00Z',
    timeZone: 'Asia/Dhaka',
    invitees: 0,
  },
  {
    meetingId: 'm3',
    label: 'MCC R1/2026',
    title: 'Half-year renewals',
    state: 'CLOSED',
    closesAt: '2026-07-10T11:00:00Z',
    timeZone: 'Asia/Dhaka',
    invitees: 5,
    signedOff: 5,
  },
]

/** The committee page at its Review rooms tab, as [f] sees it. */
function committee(
  f: ForumResponse,
  rooms: ForumRoomResponse[] = ROOMS,
  mine: unknown[] = [],
  { startFails = false } = {},
) {
  const { handlers } = roomBackend({ user: f.myRole === 'MEMBER' || f.myRole === 'VICE_CHAIR' ? INVITEE : SECRETARY })
  const created: unknown[] = []
  const started: unknown[] = []
  // Before the room's reads: the first handler that matches answers.
  server.use(
    http.get(`${API}/forums/f1`, () => HttpResponse.json(f)),
    http.get(`${API}/forums/f1/review-rooms`, () => HttpResponse.json({ rooms })),
    http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: mine })),
    http.post(`${API}/forums/f1/meetings`, async ({ request }) => {
      created.push(await request.json())
      return HttpResponse.json(room({ id: 'm9' }), { status: 201 })
    }),
    http.post(`${API}/meetings/m9/agenda`, async ({ request }) => {
      started.push(await request.json())
      return startFails ? problem(409, 'WRONG_STATE')() : HttpResponse.json(draft())
    }),
    http.get(`${API}/meetings/m9`, () => HttpResponse.json(room({ id: 'm9' }))),
    http.get(`${API}/forums/f1/meetings`, () => HttpResponse.json({ items: [] })),
    ...handlers,
  )
  return { created, started }
}

describe('the committee’s Review rooms tab (Phase 5 E09 T6, board R1)', () => {
  it('lists the open rooms, the drafts and the closed for the officers, each with how many signed off', async () => {
    const user = userEvent.setup()
    committee(forum())
    const { container } = renderRoute('/committees/f1?tab=rooms')
    const table = await screen.findByRole('table', { name: 'Review rooms of Management Credit Committee' })
    expect(within(table).getByRole('link', { name: 'MCC R2/2026' })).toBeInTheDocument()
    expect(within(table).getByText('Year-end credit proposals')).toBeInTheDocument()
    expect(within(table).getByText('4 of 6 signed off')).toBeInTheDocument()
    // On the room's clock, saying so (review S14).
    expect(within(table).getByText('Closes Thu, 26 Nov 2026, 05:00 PM Dhaka time')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Open (1)' })).toHaveAttribute('aria-selected', 'true')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Drafts (1)' }))
    expect(await within(table).findByRole('link', { name: 'Draft' })).toBeInTheDocument()
    expect(within(table).getByText('Not numbered until it opens')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Closed (1)' }))
    expect(await within(table).findByRole('link', { name: 'MCC R1/2026' })).toBeInTheDocument()
  }, 60_000)

  it('says nothing of the sign-offs when the list leaves them out (forums.manage alone, review B1)', async () => {
    const first = ROOMS[0]
    if (!first) throw new Error('no room')
    committee(forum(), [{ ...first, signedOff: undefined }])
    renderRoute('/committees/f1?tab=rooms')
    const table = await screen.findByRole('table', { name: 'Review rooms of Management Credit Committee' })
    expect(within(table).getByRole('link', { name: 'MCC R2/2026' })).toBeInTheDocument()
    expect(within(table).queryByText(/signed off/)).not.toBeInTheDocument()
  }, 60_000)

  it('creates a draft with its title, classification and closing time, and starts its one section', async () => {
    const user = userEvent.setup()
    const { created, started } = committee(forum())
    const { router } = renderRoute('/committees/f1?tab=rooms')
    await user.click(await screen.findByRole('button', { name: 'New review room' }))
    const dialog = await screen.findByRole('dialog', { name: 'New review room' })
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(created).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Title/ }), 'Year-end credit proposals')
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/meetings/m9')
    })
    expect(created[0]).toMatchObject({ kind: 'REVIEW', title: 'Year-end credit proposals' })
    // No zone: the server gives the room the organisation's, never the browser's (review S8).
    expect(created[0]).not.toHaveProperty('timeZone')
    expect((created[0] as { closesAt: string }).closesAt).toMatch(/^\d{4}-\d{2}-\d{2}T17:00:00$/)
    expect(started[0]).toEqual({ from: 'TEMPLATE' })
  }, 60_000)

  it('says so when the new draft’s matters could not be started (review S9)', async () => {
    const user = userEvent.setup()
    committee(forum(), ROOMS, [], { startFails: true })
    const { router } = renderRoute('/committees/f1?tab=rooms')
    await user.click(await screen.findByRole('button', { name: 'New review room' }))
    const dialog = await screen.findByRole('dialog', { name: 'New review room' })
    expect(dialog).toHaveTextContent('Your organisation’s time.')
    await user.type(within(dialog).getByRole('textbox', { name: /Title/ }), 'Year-end credit proposals')
    await user.click(within(dialog).getByRole('button', { name: 'Create the draft' }))
    expect(
      await screen.findByText('Draft created, but its matters could not be started. Start them on its page.'),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/meetings/m9')
    })
  }, 60_000)

  it('gives a vice-chair serving beside a chair the member’s view, and the officers’ only with no chair (S10)', async () => {
    const mine = [
      {
        meetingId: 'm1',
        label: 'MCC R2/2026',
        title: 'Year-end credit proposals',
        committee: 'Management Credit Committee',
        closesAt: '2026-11-26T11:00:00Z',
        timeZone: 'Asia/Dhaka',
        pending: 1,
      },
    ]
    committee(forum({ myRole: 'VICE_CHAIR', chair: CHAIR }), [ROOMS[0]!], mine)
    const first = renderRoute('/committees/f1?tab=rooms')
    const list = await screen.findByRole('list', { name: 'Review rooms for you' })
    expect(within(list).getByText(/^1 matter waiting for your sign-off · Closes .* Dhaka time /)).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Review rooms of Management Credit Committee' })).not.toBeInTheDocument()
    first.unmount()

    committee(forum({ myRole: 'VICE_CHAIR', chair: null }))
    renderRoute('/committees/f1?tab=rooms')
    expect(
      await screen.findByRole('table', { name: 'Review rooms of Management Credit Committee' }),
    ).toBeInTheDocument()
  }, 60_000)

  it('shows a member only the open rooms they are invited to, with Review; none says so and nothing more', async () => {
    const member = forum({ myRole: 'MEMBER' })
    committee(
      member,
      [ROOMS[0]!],
      [
        {
          meetingId: 'm1',
          label: 'MCC R2/2026',
          title: 'Year-end credit proposals',
          committee: 'Management Credit Committee',
          closesAt: '2026-11-26T11:00:00Z',
          timeZone: 'Asia/Dhaka',
          pending: 2,
        },
      ],
    )
    const first = renderRoute('/committees/f1?tab=rooms')
    const list = await screen.findByRole('list', { name: 'Review rooms for you' })
    expect(await within(list).findByText(/^2 matters waiting for your sign-off · Closes /)).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'Review MCC R2/2026' })).toHaveAttribute('href', '/meetings/m1')
    expect(screen.queryByRole('button', { name: 'New review room' })).not.toBeInTheDocument()
    await expectNoA11yViolations(first.container)
    first.unmount()

    committee(member, [])
    renderRoute('/committees/f1?tab=rooms')
    expect(
      await screen.findByText(
        'No review rooms for you. When the secretary asks you to review papers, the room shows here.',
      ),
    ).toBeInTheDocument()
  }, 60_000)
})

describe('a draft room for its secretaries (board R2)', () => {
  it('says what is missing before it opens, and Open the room is refused with NO_PAPERS in words', async () => {
    const user = userEvent.setup()
    const { sent, handlers } = roomBackend({ answers: { '/meetings/m1/open-room': problem(409, 'NO_PAPERS') } })
    server.use(...handlers)
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' })).toBeInTheDocument()
    expect(screen.getByText('Not numbered until it opens')).toBeInTheDocument()
    const before = await screen.findByRole('region', { name: 'Before it opens' })
    expect(before).toHaveTextContent('Matter 2 has no paper. Add one, or remove the matter.')
    expect(before).toHaveTextContent('2 invitees: 1 committee member and Kamal Hossain.')
    // Its closing time (26 Nov) is behind us: warned, not ticked (review S12).
    expect(before).toHaveTextContent(
      'Its closing time, Thu, 26 Nov 2026, 05:00 PM Dhaka time, has passed. Choose a new one when you open the room.',
    )
    expect(screen.getByText('Its closing time has passed')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Matters (2)' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Sign-offs' })).not.toBeInTheDocument()
    // A draft's papers are not yet published: no Read.
    expect(screen.queryByRole('link', { name: /^Read / })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Open the room' }))
    const dialog = await screen.findByRole('dialog', { name: 'Open the room?' })
    expect(dialog).toHaveTextContent('Dhaka time. From 1 to 14 days from now.')
    expect(dialog).toHaveTextContent('Revision 1 of the 2 matters and their papers is published and numbered.')
    expect(
      await within(dialog).findByText(/^Each of the 2 invitees gets their own watermarked copy/),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Open the room' }))
    expect(
      await within(dialog).findByText('Each matter needs a paper. Add one, or remove the matter.'),
    ).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ path: '/meetings/m1/open-room', ifMatch: '"4"' })
    // The dialog started from a time ahead, not the passed one.
    const closesAt = (sent[0]?.body as { closesAt: string }).closesAt
    expect(closesAt).toMatch(/T17:00:00$/)
    expect(Date.parse(`${closesAt}Z`)).toBeGreaterThan(Date.now())
  }, 60_000)

  it('warns when the closing time lies beyond the type’s longest stay', async () => {
    const far = new Date(Date.now() + 30 * 86_400_000).toISOString()
    const { handlers } = roomBackend({ roomSummary: summary({ closesAt: far }) })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    const before = await screen.findByRole('region', { name: 'Before it opens' })
    expect(before).toHaveTextContent(/30 days from now, more than the 14 the committee type allows./)
  }, 60_000)

  it('offers Start the matters for a draft whose section was never started (review S9)', async () => {
    const user = userEvent.setup()
    const { handlers } = roomBackend({ agendaDraft: { ...draft(), started: false, sections: [] } })
    const starts: unknown[] = []
    server.use(
      http.post(`${API}/meetings/m1/agenda`, async ({ request }) => {
        starts.push(await request.json())
        return HttpResponse.json(draft())
      }),
      ...handlers,
    )
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('The matters of this draft were not started. Start them to add matters and papers.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add a matter' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start the matters' }))
    expect(await screen.findByRole('button', { name: 'Add a matter' })).toBeInTheDocument()
    expect(starts).toEqual([{ from: 'TEMPLATE' }])
  }, 60_000)

  it('puts focus on the room’s title once it is open, and on Invite people after a removal (S13)', async () => {
    const user = userEvent.setup()
    const { handlers } = roomBackend({ agendaDraft: draft({ papered: true }) })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('tab', { name: 'Invitees (2)' }))
    await user.click(await screen.findByRole('button', { name: 'Actions for Kamal Hossain' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    const remove = await screen.findByRole('dialog', { name: 'Remove Kamal Hossain?' })
    server.use(http.get(`${API}/meetings/m1/invitees`, () => HttpResponse.json({ invitees: [invitee(INVITEE, true)] })))
    await user.click(within(remove).getByRole('button', { name: 'Remove' }))
    await expectFocused(screen.findByRole('button', { name: 'Invite people' }))

    await user.click(screen.getByRole('button', { name: 'Open the room' }))
    const open = await screen.findByRole('dialog', { name: 'Open the room?' })
    server.use(
      http.get(`${API}/meetings/m1`, () => HttpResponse.json(OPEN_ROOM)),
      http.get(`${API}/meetings/m1/room`, () => HttpResponse.json(OPEN_SUMMARY)),
      http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json(draft({ papered: true, open: true }))),
    )
    await user.click(within(open).getByRole('button', { name: 'Open the room' }))
    await expectFocused(screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' }))
    expect(await screen.findByRole('button', { name: 'Extend' })).toBeInTheDocument()
  }, 60_000)

  it('invites a committee member off the list, and names whoever is not cleared for the classification', async () => {
    const user = userEvent.setup()
    const { sent, handlers } = roomBackend({
      invitees: [invitee(INVITEE, true)],
      answers: { '/meetings/m1/invitees': problem(422, 'INVALID', [{ field: 'userIds/0', code: 'NOT_CLEARED' }]) },
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('tab', { name: 'Invitees (1)' }))
    const table = await screen.findByRole('table', { name: 'Invitees' })
    expect(within(table).getByText('Shirin Akter')).toBeInTheDocument()
    expect(within(table).getByText('Yes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Invite people' }))
    const dialog = await screen.findByRole('dialog', { name: 'Invite people' })
    const offered = within(dialog).getByRole('group', { name: 'Committee members in office not yet invited' })
    // Shirin is invited already: the chair, the secretary and Rafiq are offered.
    expect(within(offered).queryByRole('checkbox', { name: /Shirin Akter/ })).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent(/Anyone in the organisation cleared for Confidential can be invited\./)
    await user.click(within(dialog).getByRole('button', { name: 'Invite' }))
    expect(await within(dialog).findByText('Choose at least one person.')).toBeInTheDocument()
    expect(sent).toHaveLength(0)
    await user.click(within(offered).getByRole('checkbox', { name: /Abdul Kader/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Invite' }))
    expect(await within(dialog).findByText('Abdul Kader is not cleared for Confidential.')).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ path: '/meetings/m1/invitees', body: { userIds: [CHAIR.id] } })
  }, 60_000)

  it('discards the draft only with a reason', async () => {
    const user = userEvent.setup()
    const { sent, handlers } = roomBackend()
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Actions for the draft' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Discard the draft' }))
    const dialog = await screen.findByRole('dialog', { name: 'Discard the draft?' })
    expect(dialog).toHaveTextContent('Nobody was told of it.')
    await user.click(within(dialog).getByRole('button', { name: 'Discard the draft' }))
    expect(sent).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Not needed this year.')
    await user.click(within(dialog).getByRole('button', { name: 'Discard the draft' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({ path: '/meetings/m1/withdraw', body: { reason: 'Not needed this year.' } })
  }, 60_000)
})

describe('an open room for its officers (board R4)', () => {
  const open = () =>
    roomBackend({
      meeting: OPEN_ROOM,
      roomSummary: OPEN_SUMMARY,
      agendaDraft: draft({ papered: true, open: true }),
    })

  it('opens on the sign-offs: the counts per matter, each invitee’s, and each matter’s history', async () => {
    const { handlers } = open()
    server.use(...handlers)
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' })).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()
    expect(screen.getByText(/^Closes .* \(Thu, 26 Nov, 05:00 PM Dhaka time\)$/)).toBeInTheDocument()
    const reminders = await screen.findByRole('region', { name: 'Reminders' })
    expect(reminders).toHaveTextContent('A reminder goes by itself 24 hours before it closes')
    expect(reminders).toHaveTextContent('Nobody has been reminded by hand yet.')
    expect(await screen.findByText('Matter 1: 1 approved, 1 commented, 0 declined, 0 pending.')).toBeInTheDocument()
    expect(screen.getByText('Matter 2: 0 approved, 0 commented, 1 declined, 1 pending.')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Sign-offs by invitee and matter' })
    expect(within(table).getByText('Not a committee member')).toBeInTheDocument()
    expect(within(table).getAllByText('Pending')).toHaveLength(1)
    expect(within(table).getByText('Declined')).toBeInTheDocument()
    expect(screen.getByText('Matter 2: comments and history')).toBeInTheDocument()
    expect(screen.getByText('“The security is too thin.”')).toBeInTheDocument()
    expect(screen.getByText(/^The tracker updates by itself\./)).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 60_000)

  it('tells an officer who declared an interest that the matter’s sign-offs are not shown', async () => {
    const { handlers } = roomBackend({
      meeting: OPEN_ROOM,
      roomSummary: {
        ...OPEN_SUMMARY,
        items: [
          { itemId: 'i1', number: '1', title: 'Padma Textiles: working capital', access: 'FULL', mayReview: false },
          { itemId: 'i2', number: '2', title: null, access: 'RECUSED', mayReview: false },
        ],
      },
      agendaDraft: draft({ papered: true, open: true }),
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('You declared an interest in matter 2, so its sign-offs are not shown to you.'),
    ).toBeInTheDocument()
  }, 60_000)

  it('reminds those pending, by name, and says when they were reminded', async () => {
    const user = userEvent.setup()
    const { sent, handlers } = open()
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Remind those pending' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remind those pending?' })
    expect(await within(dialog).findByText(/^1 person has a matter pending: Shirin Akter\./)).toBeInTheDocument()
    // The room's summary, read again once they are reminded, says so.
    server.use(
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json({ ...OPEN_SUMMARY, reminded: { reminded: 1, at: '2026-11-24T05:05:00Z' } }),
      ),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Remind them' }))
    expect(await screen.findByText('1 person was reminded.')).toBeInTheDocument()
    expect(sent[0]?.path).toBe('/meetings/m1/remind-reviewers')
    // Not today: its day, on the room's clock with its city (review S6, S14).
    expect(await screen.findByText('1 person was reminded at 24 Nov, 11:05 AM Dhaka time.')).toBeInTheDocument()
  }, 60_000)

  it('waits for who is pending before Remind them can be pressed (S7)', async () => {
    const user = userEvent.setup()
    const { handlers } = open()
    let answer: (() => void) | undefined
    server.use(
      http.get(`${API}/meetings/m1/room/sign-offs`, async () => {
        await new Promise<void>((resolve) => {
          answer = resolve
        })
        return HttpResponse.json({ items: [] })
      }),
      ...handlers,
    )
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Remind those pending' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remind those pending?' })
    expect(dialog).toHaveTextContent('Finding who has a matter pending…')
    expect(dialog).not.toHaveTextContent('Nobody has a matter pending.')
    expect(within(dialog).getByRole('button', { name: 'Remind them' })).toBeDisabled()
    answer?.()
    expect(await within(dialog).findByText('Nobody has a matter pending.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Remind them' })).toBeEnabled()
  }, 60_000)

  it('says when Remind those pending was used less than an hour ago, and when it works again', async () => {
    const user = userEvent.setup()
    const at = new Date(Date.now() - 10 * 60_000).toISOString()
    const { handlers } = roomBackend({
      meeting: OPEN_ROOM,
      roomSummary: { ...OPEN_SUMMARY, reminded: { reminded: 1, at } },
      agendaDraft: draft({ papered: true, open: true }),
      answers: { '/meetings/m1/remind-reviewers': problem(409, 'REMINDED_RECENTLY') },
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    const reminders = await screen.findByRole('region', { name: 'Reminders' })
    // Ten minutes ago can be yesterday in Dhaka: the date is then named too.
    expect(reminders).toHaveTextContent(/^Reminders.*1 person was reminded at .*\d\d:\d\d [AP]M Dhaka time\.$/)
    await user.click(screen.getByRole('button', { name: 'Remind those pending' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remind those pending?' })
    // Said before the click: an hour after the last one, on the room's clock (review S6).
    expect(
      await within(dialog).findByText(
        /^You reminded them at \d\d:\d\d [AP]M Dhaka time\. You can remind them again after .* Dhaka time\.$/,
      ),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remind them' }))
    expect(
      await within(dialog).findByText(
        /^You reminded them less than an hour ago\. You can remind them again after .* Dhaka time\.$/,
      ),
    ).toBeInTheDocument()
  }, 60_000)

  it('extends it on the room’s clock, closes it now, and withdraws it only with a reason', async () => {
    const user = userEvent.setup()
    const { sent, handlers } = open()
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Extend' }))
    let dialog = await screen.findByRole('dialog', { name: 'Extend MCC R2/2026?' })
    expect(dialog).toHaveTextContent('Now: closes Thu, 26 Nov 2026, 05:00 PM Dhaka time.')
    expect(dialog).toHaveTextContent(/at most 14 days after it opened: by Sat, 5 Dec 2026\./)
    await user.click(within(dialog).getByRole('button', { name: 'Extend' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({
      path: '/meetings/m1/extend-room',
      ifMatch: '"4"',
      body: { closesAt: '2026-11-26T17:00:00' },
    })

    await user.click(screen.getByRole('button', { name: 'Actions for MCC R2/2026' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Close now' }))
    dialog = await screen.findByRole('dialog', { name: 'Close the room now?' })
    expect(await within(dialog).findByText(/1 invitee has a matter pending\./)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close the room' }))
    await waitFor(() => {
      expect(sent).toHaveLength(2)
    })
    expect(sent[1]).toMatchObject({ path: '/meetings/m1/close-room', ifMatch: '"4"' })

    await user.click(screen.getByRole('button', { name: 'Actions for MCC R2/2026' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Withdraw' }))
    dialog = await screen.findByRole('dialog', { name: 'Withdraw MCC R2/2026?' })
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }))
    expect(sent).toHaveLength(2)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'The borrower withdrew the request.')
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => {
      expect(sent).toHaveLength(3)
    })
    expect(sent[2]).toMatchObject({
      path: '/meetings/m1/withdraw',
      body: { reason: 'The borrower withdrew the request.' },
    })
  }, 60_000)

  it('asks to publish changes made while open, and the matters keep Read at the matter', async () => {
    const user = userEvent.setup()
    const { handlers } = roomBackend({
      meeting: OPEN_ROOM,
      roomSummary: OPEN_SUMMARY,
      agendaDraft: draft({ papered: true, open: true, dirty: true }),
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('tab', { name: 'Matters (2)' }))
    expect(await screen.findByText('Your changes are not with the invitees yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish the changes' })).toBeInTheDocument()
    const read = screen.getByRole('link', { name: 'Read Credit memo — Padma Textiles' })
    expect(read).toHaveAttribute('href', '/meetings/m1?copy=mine&item=i1')
    expect(screen.getByRole('button', { name: 'Add a matter' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actions for matter 1' })).toBeInTheDocument()
  }, 60_000)

  it('shows a closed room’s totals, and why it was withdrawn to the officers', async () => {
    const closed = roomBackend({
      meeting: room({ status: 'CLOSED', label: 'MCC R2/2026' }),
      roomSummary: summary({
        ...OPEN_SUMMARY,
        state: 'CLOSED',
        endedAt: '2026-11-26T11:00:00Z',
        counts: { approve: 1, comment: 1, decline: 1, pending: 1 },
      }),
      agendaDraft: draft({ papered: true, open: true }),
    })
    server.use(...closed.handlers)
    const first = renderRoute('/meetings/m1')
    expect(
      await screen.findByText('Closed on Thu, 26 Nov 2026, 05:00 PM Dhaka time. Sign-offs are final.'),
    ).toBeInTheDocument()
    expect(screen.getByText('1 approved, 1 commented, 1 declined, 1 pending.')).toBeInTheDocument()
    expect(await screen.findByText('Final: the room has closed.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Extend' })).not.toBeInTheDocument()
    first.unmount()

    const withdrawn = roomBackend({
      meeting: room({ status: 'CANCELLED', label: 'MCC R2/2026', statusReason: 'The borrower withdrew the request.' }),
      roomSummary: summary({ ...OPEN_SUMMARY, state: 'WITHDRAWN', endedAt: '2026-11-23T06:30:00Z' }),
      agendaDraft: draft({ papered: true, open: true }),
    })
    server.use(...withdrawn.handlers)
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText(
        'Withdrawn on Mon, 23 Nov 2026, 12:30 PM Dhaka time: “The borrower withdrew the request.”',
      ),
    ).toBeInTheDocument()
  }, 60_000)
})

describe('who sees what of an open room (review B1, B2)', () => {
  const papers = draft({ papered: true, open: true })

  it('shows a forums.manage holder with no seat the set-up and the lifecycle, never the sign-offs', async () => {
    const { handlers } = roomBackend({
      meeting: OPEN_ROOM,
      roomSummary: { ...OPEN_SUMMARY, canSeeSignOffs: false, mySignOff: false },
      agendaDraft: papers,
    })
    server.use(...handlers)
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('tab', { name: 'Matters (2)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Invitees (2)' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Sign-offs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Reminders' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remind those pending' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Extend' })).toBeInTheDocument()
    expect(screen.queryByText(/approved, .* commented/)).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 60_000)

  it('shows no totals of a closed room to a forums.manage holder with no seat', async () => {
    const { handlers } = roomBackend({
      meeting: room({ status: 'CLOSED', label: 'MCC R2/2026' }),
      roomSummary: summary({
        ...OPEN_SUMMARY,
        state: 'CLOSED',
        endedAt: '2026-11-26T11:00:00Z',
        canSeeSignOffs: false,
        counts: { approve: 1, comment: 1, decline: 1, pending: 1 },
      }),
      agendaDraft: papers,
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('Closed on Thu, 26 Nov 2026, 05:00 PM Dhaka time. Sign-offs are final.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('1 approved, 1 commented, 1 declined, 1 pending.')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Sign-offs' })).not.toBeInTheDocument()
  }, 60_000)

  it('lets the chair read the tracker without the secretaries’ actions', async () => {
    const { handlers } = roomBackend({
      user: CHAIR,
      meeting: { ...OPEN_ROOM, canManage: false },
      roomSummary: { ...OPEN_SUMMARY, mayManage: false },
      agendaDraft: papers,
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('tab', { name: 'Sign-offs' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('table', { name: 'Sign-offs by invitee and matter' })).toBeInTheDocument()
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Your sign-offs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Sign off/ })).not.toBeInTheDocument()
  }, 60_000)

  it('gives the chair invited to the room their own sign-off first, beside the tracker', async () => {
    const user = userEvent.setup()
    const { handlers } = roomBackend({
      user: CHAIR,
      meeting: { ...OPEN_ROOM, canManage: false },
      roomSummary: {
        ...OPEN_SUMMARY,
        mayManage: false,
        mySignOff: true,
        policy: { maxDays: 14, reminderHours: 24, stepUpToSignOff: false },
        items: [
          { itemId: 'i1', number: '1', title: 'Padma Textiles: working capital', access: 'FULL', mayReview: true },
          { itemId: 'i2', number: '2', title: 'Rupali Foods: term loan', access: 'FULL', mayReview: true },
        ],
      },
      agendaDraft: papers,
    })
    server.use(...handlers)
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('tab', { name: 'Your sign-offs' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Sign-offs' })).toBeInTheDocument()
    expect(await screen.findByText(/^You have 2 matters to sign off on, by .* Dhaka time\.$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign off on matter 1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 1' })
    await user.click(within(dialog).getByRole('radio', { name: /Approve/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Sign off' }))
    expect(await screen.findByText('Your sign-off on matter 1 is recorded.')).toBeInTheDocument()
  }, 60_000)
})

describe('the committee type’s Review rooms tab (board R6)', () => {
  function Editor({ errors = {} }: { errors?: Record<string, string> }) {
    const [rooms, setRooms] = useState<TypeSettings['rooms']>({ maxDays: 14, reminderHours: 24, stepUpToSignOff: true })
    return (
      <>
        <RoomPolicyTab rooms={rooms} onChange={setRooms} errors={errors} />
        <output data-testid="rooms">{JSON.stringify(rooms)}</output>
      </>
    )
  }

  it('reads the rules back in words, and follows a change', async () => {
    const user = userEvent.setup()
    const { container } = renderWithProviders(<Editor />)
    expect(
      screen.getByText(
        'A room stays open for at most 14 days. Invitees with a matter pending are reminded 24 hours before it closes. Signing off asks for a fresh second factor.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('A room keeps the rules it opened with.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    const hours = screen.getByRole('spinbutton', { name: 'Hours before it closes' })
    await user.clear(hours)
    await user.type(hours, '0')
    await user.click(screen.getByRole('checkbox', { name: /Signing off needs a fresh second factor/ }))
    expect(
      await screen.findByText(
        'A room stays open for at most 14 days. No reminder goes by itself. Signing off asks for no second factor.',
      ),
    ).toBeInTheDocument()
    expect(JSON.parse(screen.getByTestId('rooms').textContent)).toMatchObject({
      reminderHours: 0,
      stepUpToSignOff: false,
    })
  }, 30_000)

  it('is read-only unless the version is a draft, and shows a field’s problem', () => {
    renderWithProviders(
      <RoomPolicyTab
        rooms={{ maxDays: 120, reminderHours: 24, stepUpToSignOff: true }}
        errors={{ 'rooms/maxDays': 'Between 1 and 90.' }}
      />,
    )
    expect(screen.getByRole('spinbutton', { name: 'Days' })).toBeDisabled()
    expect(screen.getByText('Between 1 and 90.')).toBeInTheDocument()
  })
})
