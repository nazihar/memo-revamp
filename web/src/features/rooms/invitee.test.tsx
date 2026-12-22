import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import type { MeetingResponse, MyRoomResponse, RoomSummaryResponse } from '@/api/generated/types.gen'
import { notificationText } from '@/features/notifications/notification-messages'
import { directorModeHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { agenda, API, INVITEE, OPEN_ROOM, OPEN_SUMMARY, problem, roomBackend, type Sent } from './rooms.fixtures'

/** Shirin's room: she approved matter 1 on revision 1 and has matter 2 to sign off on. */
const mine = (over: Partial<RoomSummaryResponse> = {}): RoomSummaryResponse => ({
  ...OPEN_SUMMARY,
  mayManage: false,
  canSeeSignOffs: false,
  mySignOff: true,
  items: [
    {
      itemId: 'i1',
      number: '1',
      title: 'Padma Textiles: working capital',
      access: 'FULL',
      mayReview: true,
      mine: { choice: 'APPROVE', revision: 1, at: '2026-11-22T04:10:00Z' },
    },
    { itemId: 'i2', number: '2', title: 'Rupali Foods: term loan', access: 'FULL', mayReview: true },
  ],
  ...over,
})

const asInvitee: MeetingResponse = { ...OPEN_ROOM, relation: 'MEMBER', canManage: false }

const STEP_UP = { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 }

/** The invitee's backend; the sign-off asks for the step-up first when [stepUp]. */
function invitee({
  roomSummary = mine(),
  latest = 1,
  stepUp = false,
  meeting = asInvitee,
  answers = {},
}: {
  roomSummary?: RoomSummaryResponse
  latest?: number
  stepUp?: boolean
  meeting?: MeetingResponse | null
  answers?: Record<string, () => Response>
} = {}) {
  const backend = roomBackend({ user: INVITEE, meeting, roomSummary, published: agenda(latest), answers })
  const signed: Sent[] = []
  let steppedUp = !stepUp
  server.use(
    http.post(`${API}/meetings/m1/items/:itemId/sign-offs`, async ({ request, params }) => {
      if (!steppedUp) return HttpResponse.json(STEP_UP, { status: 401 })
      signed.push({
        method: 'POST',
        path: `/meetings/m1/items/${String(params.itemId)}/sign-offs`,
        body: (await request.json()) as unknown,
        ifMatch: null,
        key: request.headers.get('Idempotency-Key'),
      })
      const answer = answers[`/meetings/m1/items/${String(params.itemId)}/sign-offs`]
      if (answer) return answer()
      return HttpResponse.json({ choice: 'DECLINE', revision: latest, at: '2026-11-24T05:00:00Z' }, { status: 201 })
    }),
    http.post(`${API}/auth/step-up`, () => {
      steppedUp = true
      return new HttpResponse(null, { status: 204 })
    }),
    ...backend.handlers,
  )
  return signed
}

describe('an open room for its invitee (Phase 5 E09 T7, board R3)', () => {
  it('says what a sign-off is and what is left, each matter with Read at the matter and where the sign-off stands', async () => {
    invitee()
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' })).toBeInTheDocument()
    // Not on the committee's list of the person's committees: back to Home.
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(
      await screen.findByText(/^Read each matter and sign off: Approve, Comment or Decline\. A sign-off is advice/),
    ).toBeInTheDocument()
    expect(screen.getByText('Only the committee’s secretaries and chair see your sign-offs.')).toBeInTheDocument()
    expect(screen.getByText(/^You have 1 matter to sign off on, by /)).toBeInTheDocument()
    expect(screen.getByText(/^You approved on revision 1, /)).toBeInTheDocument()
    expect(screen.getByText('You have not signed off on this matter yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read Credit memo — Padma Textiles: working capital' })).toHaveAttribute(
      'href',
      '/meetings/m1?copy=mine&item=i1',
    )
    // The officers' parts are theirs.
    expect(screen.queryByRole('tab', { name: 'Sign-offs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Reminders' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 60_000)

  it('signs off: a comment to decline, then the step-up, and the sign-off is recorded', async () => {
    const user = userEvent.setup()
    const signed = invitee({ stepUp: true })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Sign off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    expect(dialog).toHaveTextContent('Rupali Foods: term loan · revision 1')
    expect(within(dialog).getByRole('radio', { name: /Approve/ })).toBeChecked()
    expect(dialog).toHaveTextContent('Only the committee’s secretaries and chair see your comment.')
    await user.click(within(dialog).getByRole('radio', { name: /Decline/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(await within(dialog).findByText('Write a comment.')).toBeInTheDocument()
    expect(signed).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Comment/ }), 'The security is too thin.')
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Your sign-off on matter 2 is recorded.')).toBeInTheDocument()
    expect(signed).toHaveLength(1)
    expect(signed[0]).toMatchObject({
      path: '/meetings/m1/items/i2/sign-offs',
      body: { choice: 'DECLINE', comment: 'The security is too thin.' },
    })
    expect(signed[0]?.key).toBeTruthy()
  }, 60_000)

  it('says the room has closed when a sign-off comes too late', async () => {
    const user = userEvent.setup()
    invitee({ answers: { '/meetings/m1/items/i2/sign-offs': problem(409, 'ROOM_NOT_OPEN') } })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Sign off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(await within(dialog).findByText('The room has closed. Your sign-off was not recorded.')).toBeInTheDocument()
  }, 60_000)

  it('asks for a second reading when the documents changed since the sign-off', async () => {
    const user = userEvent.setup()
    invitee({
      latest: 2,
      roomSummary: mine({
        items: [
          {
            itemId: 'i1',
            number: '1',
            title: 'Padma Textiles: working capital',
            access: 'FULL',
            mayReview: true,
            mine: { choice: 'APPROVE', revision: 2, at: '2026-11-23T04:10:00Z' },
          },
          {
            itemId: 'i2',
            number: '2',
            title: 'Rupali Foods: term loan',
            access: 'FULL',
            mayReview: true,
            mine: { choice: 'COMMENT', comment: 'Ask for the stock report.', revision: 1, at: '2026-11-22T04:10:00Z' },
          },
        ],
      }),
    })
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText(
        /^Matter 2 changed since you signed off\. Read it again and confirm or change your sign-off, by /,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Changed in revision 2.')).toBeInTheDocument()
    expect(
      screen.getByText('You commented on revision 1. The documents changed since: read them again before you confirm.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change your sign-off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    expect(within(dialog).getByRole('radio', { name: /Comment/ })).toBeChecked()
    expect(within(dialog).getByRole('textbox', { name: /Comment/ })).toHaveValue('Ask for the stock report.')
  }, 60_000)

  it('says when a matter was declared an interest in, and when every matter is signed off', async () => {
    invitee({
      roomSummary: mine({
        items: [
          {
            itemId: 'i1',
            number: '1',
            title: 'Padma Textiles: working capital',
            access: 'FULL',
            mayReview: true,
            mine: { choice: 'APPROVE', revision: 1, at: '2026-11-22T04:10:00Z' },
          },
          { itemId: 'i2', number: '2', title: 'Rupali Foods: term loan', access: 'RECUSED', mayReview: false },
        ],
      }),
    })
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('You declared an interest in this matter, so you do not sign off on it.'),
    ).toBeInTheDocument()
    expect(screen.getByText('You have signed off on every matter.')).toBeInTheDocument()
  }, 60_000)
})

describe('a room its invitee may no longer open (board R3)', () => {
  it('keeps their sign-offs once it has closed, without the documents', async () => {
    invitee({
      meeting: null,
      roomSummary: mine({
        state: 'CLOSED',
        title: null,
        endedAt: '2026-11-26T11:00:00Z',
        items: [
          {
            itemId: 'i1',
            number: '1',
            access: 'FULL',
            mayReview: false,
            mine: { choice: 'APPROVE', revision: 1, at: '2026-11-22T04:10:00Z' },
          },
          {
            itemId: 'i2',
            number: '2',
            access: 'FULL',
            mayReview: false,
            mine: { choice: 'DECLINE', revision: 1, at: '2026-11-22T05:10:00Z' },
          },
        ],
      }),
    })
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'MCC R2/2026' })).toBeInTheDocument()
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(
      screen.getByText(
        'This room closed on Thu, Nov 26, 2026, 05:00 PM. Its documents are no longer available to you.',
      ),
    ).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Your sign-offs' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(list).toHaveTextContent(/Matter 2Declined on revision 1, /)
    expect(screen.queryByRole('link', { name: /^Read / })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 60_000)

  it('says it was withdrawn and when, never why', async () => {
    invitee({
      meeting: null,
      roomSummary: mine({ state: 'WITHDRAWN', title: null, endedAt: '2026-11-23T06:30:00Z' }),
    })
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText(
        'The secretary withdrew this room on Nov 23, 2026. Its documents are no longer available to you.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Any sign-offs you gave stay on the record.')).toBeInTheDocument()
  }, 60_000)

  it('is not found when it is a draft, as any meeting they may not see', async () => {
    invitee({ meeting: null })
    server.use(http.get(`${API}/meetings/m1/room`, problem(404, 'NOT_FOUND')))
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('link', { name: 'Go to My meetings' })).toBeInTheDocument()
    expect(screen.queryByText('Your sign-offs')).not.toBeInTheDocument()
  }, 60_000)
})

const WAITING: MyRoomResponse[] = [
  {
    meetingId: 'm1',
    label: 'MCC R2/2026',
    title: 'Year-end credit proposals',
    committee: 'Management Credit Committee',
    closesAt: '2026-11-26T11:00:00Z',
    pending: 1,
  },
]

describe('To review (board R5)', () => {
  it('shows on Home the rooms waiting for a sign-off, each with Review', async () => {
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: WAITING })),
    )
    const { container } = renderRoute('/')
    const card = await screen.findByRole('region', { name: 'To review' }, { timeout: 10_000 })
    expect(card).toHaveTextContent('Review rooms you are invited to, closing soonest first')
    expect(card).toHaveTextContent('Year-end credit proposals')
    expect(card).toHaveTextContent(/1 matter waiting for your sign-off · Closes /)
    expect(within(card).getByRole('link', { name: 'Review MCC R2/2026' })).toHaveAttribute('href', '/meetings/m1')
    await expectNoA11yViolations(container)
  }, 60_000)

  it('is a row of Waiting for you in director mode', async () => {
    server.use(
      sessionHandler(signedInSession()),
      directorModeHandler({ choice: 'AUTO', on: true, available: true, byDefault: true }),
      http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: WAITING })),
      http.get(`${API}/me/signatures`, () => HttpResponse.json({ items: [] })),
    )
    renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })
    await waitFor(() => {
      expect(list).toHaveTextContent(/Review by .*: MCC R2\/2026 of Management Credit Committee/)
    })
    expect(within(list).getByRole('link', { name: 'Review MCC R2/2026' })).toHaveAttribute('href', '/meetings/m1')
    document.documentElement.removeAttribute('data-mode')
  }, 60_000)
})

describe('the review rooms’ notifications (board R5)', () => {
  const english = createIntl({ locale: 'en', messages: {}, onError: () => undefined })
  const room = {
    committee: 'Management Credit Committee',
    room: 'MCC R2/2026',
    closes: '2026-11-26 17:00 Asia/Dhaka',
    closesAt: '2026-11-26T11:00:00Z',
  }

  it('name the room and when it closes on its clock, never its title, a comment or a reason', () => {
    expect(notificationText(english, 'MEETING_ROOM_OPENED', room)).toBe(
      'Management Credit Committee opened review room MCC R2/2026. It closes Thu, Nov 26, 05:00 PM.',
    )
    expect(notificationText(english, 'MEETING_ROOM_EXTENDED', room)).toBe(
      'MCC R2/2026 now closes Thu, Nov 26, 05:00 PM.',
    )
    expect(notificationText(english, 'MEETING_ROOM_REMINDER', room)).toBe(
      'Reminder: you have a matter to sign off on in MCC R2/2026, which closes Thu, Nov 26, 05:00 PM.',
    )
    expect(notificationText(english, 'MEETING_ROOM_WITHDRAWN', room)).toBe(
      'The secretary withdrew review room MCC R2/2026.',
    )
    expect(
      notificationText(english, 'MEETING_ROOM_SIGNED_OFF', {
        ...room,
        person: 'Shirin Akter',
        item: '2',
        choice: 'DECLINE',
      }),
    ).toBe('Shirin Akter signed off on matter 2 of MCC R2/2026: Declined.')
    expect(
      notificationText(english, 'MEETING_ROOM_CLOSED', {
        ...room,
        approve: '3',
        comment: '1',
        decline: '1',
        pending: '1',
      }),
    ).toBe('MCC R2/2026 closed: 3 approved, 1 commented, 1 declined, 1 pending.')
    expect(notificationText(english, 'MEETING_ROOM_PAPERS_CHANGED', { ...room, revision: '3' })).toBe(
      'The papers of review room MCC R2/2026 of Management Credit Committee changed, and your copy now has them. The room closes Thu, Nov 26, 05:00 PM.',
    )
  })
})
