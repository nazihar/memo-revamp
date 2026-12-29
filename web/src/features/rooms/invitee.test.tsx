import { focusManager } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createIntl } from 'react-intl'
import { describe, expect, it, vi } from 'vitest'
import { ENGLISH_FORMATS } from '@/lib/day'
import type { MeetingResponse, MyRoomResponse, RoomSummaryResponse } from '@/api/generated/types.gen'
import { notificationText } from '@/features/notifications/notification-messages'
import { directorModeHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectFocused } from '@/test/focus'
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
    // Nothing is chosen for a first sign-off (review S4): Continue asks for a choice.
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).not.toBeChecked()
    expect(dialog).toHaveTextContent('Only the committee’s secretaries and chair see your comment.')
    expect(dialog).toHaveTextContent('Next, confirm it is you.')
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(await within(dialog).findByText('Choose Approve, Comment or Decline.')).toBeInTheDocument()
    expect(signed).toHaveLength(0)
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

  it('signs off at once when the type asks for no second factor, and focus goes to Change', async () => {
    const user = userEvent.setup()
    const signed = invitee({
      roomSummary: mine({ policy: { maxDays: 14, reminderHours: 24, stepUpToSignOff: false } }),
    })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Sign off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    // No step-up follows (review S3): the button records it, and nothing says a confirmation comes next.
    expect(dialog).not.toHaveTextContent('Next, confirm it is you.')
    expect(dialog).toHaveTextContent('You can change your sign-off until the room closes; each one is kept.')
    expect(within(dialog).queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: /Approve/ }))
    // The page reads the room again: matter 2 is now signed off.
    server.use(
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json(
          mine({
            policy: { maxDays: 14, reminderHours: 24, stepUpToSignOff: false },
            items: [
              {
                itemId: 'i1',
                number: '1',
                title: 'Padma Textiles: working capital',
                access: 'FULL',
                mayReview: true,
                mine: { choice: 'APPROVE', revision: 1, at: '2026-11-22T04:10:00Z' },
              },
              {
                itemId: 'i2',
                number: '2',
                title: 'Rupali Foods: term loan',
                access: 'FULL',
                mayReview: true,
                mine: { choice: 'APPROVE', revision: 1, at: '2026-11-24T05:00:00Z' },
              },
            ],
          }),
        ),
      ),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Sign off' }))
    expect(await screen.findByText('Your sign-off on matter 2 is recorded.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).not.toBeInTheDocument()
    expect(signed[0]).toMatchObject({ body: { choice: 'APPROVE' } })
    // The Sign off button became Change: focus goes there, not to the page (review S13).
    await expectFocused(screen.findByRole('button', { name: 'Change your sign-off on matter 2' }))
  }, 60_000)

  it('says the room has closed when a sign-off comes too late, and shows the room as it is now', async () => {
    const user = userEvent.setup()
    invitee({ answers: { '/meetings/m1/items/i2/sign-offs': problem(409, 'ROOM_NOT_OPEN') } })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Sign off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    await user.click(within(dialog).getByRole('radio', { name: /Approve/ }))
    // Read again after the refusal (review S2): closed, the meeting gone for the invitee.
    server.use(
      http.get(`${API}/meetings/m1`, problem(404, 'NOT_FOUND')),
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json(mine({ state: 'CLOSED', title: null, endedAt: '2026-11-26T11:00:00Z' })),
      ),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('The room has closed. Your sign-off was not recorded.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Sign off on matter 2' })).not.toBeInTheDocument()
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'MCC R2/2026' })).toBeInTheDocument()
    expect(screen.queryByText('Year-end credit proposals')).not.toBeInTheDocument()
  }, 60_000)

  it('closes the dialog when the matter is no longer the invitee’s, and reads the room again', async () => {
    const user = userEvent.setup()
    invitee({ answers: { '/meetings/m1/items/i2/sign-offs': problem(403, 'NOT_ELIGIBLE') } })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Sign off on matter 2' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 2' })
    await user.click(within(dialog).getByRole('radio', { name: /Approve/ }))
    server.use(
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json(
          mine({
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
        ),
      ),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByText(
        'You may not sign off on this matter: you declared an interest, or it is not shown to you in full.',
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByText('You declared an interest in this matter, so you do not sign off on it.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign off on matter 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Sign off on matter 2' })).not.toBeInTheDocument()
  }, 60_000)

  it('shows what another window recorded meanwhile when the sign-off conflicts, and keeps the dialog', async () => {
    const user = userEvent.setup()
    invitee({ answers: { '/meetings/m1/items/i1/sign-offs': problem(409, 'SIGNOFF_CONFLICT') } })
    renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Change your sign-off on matter 1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign off on matter 1' })
    // Change keeps the choice it had.
    expect(within(dialog).getByRole('radio', { name: /Approve/ })).toBeChecked()
    server.use(
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json(
          mine({
            items: [
              {
                itemId: 'i1',
                number: '1',
                title: 'Padma Textiles: working capital',
                access: 'FULL',
                mayReview: true,
                mine: { choice: 'DECLINE', comment: 'Too thin.', revision: 1, at: '2026-11-24T06:00:00Z' },
              },
              { itemId: 'i2', number: '2', title: 'Rupali Foods: term loan', access: 'FULL', mayReview: true },
            ],
          }),
        ),
      ),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(
      await within(dialog).findByText('Your sign-off changed in another window just now. Check it and try again.'),
    ).toBeInTheDocument()
    expect(
      await within(dialog).findByText(/^On record now, from another window: Declined on revision 1, .* Dhaka time.$/),
    ).toBeInTheDocument()
  }, 60_000)

  it('asks for a second reading only of the matter whose documents changed since (review S5)', async () => {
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
            changedInRevision: 2,
            mine: { choice: 'APPROVE', revision: 2, at: '2026-11-23T04:10:00Z' },
          },
          {
            itemId: 'i2',
            number: '2',
            title: 'Rupali Foods: term loan',
            access: 'FULL',
            mayReview: true,
            changedInRevision: null,
            mine: { choice: 'COMMENT', comment: 'Ask for the stock report.', revision: 1, at: '2026-11-22T04:10:00Z' },
          },
        ],
      }),
    })
    renderRoute('/meetings/m1')
    // Matter 1 changed in revision 2 and was signed off on it; matter 2 did not change: no warning anywhere.
    expect(await screen.findByText('You have signed off on every matter.')).toBeInTheDocument()
    expect(screen.getByText('Changed in revision 2.')).toBeInTheDocument()
    expect(screen.queryByText(/The documents changed since/)).not.toBeInTheDocument()
    expect(screen.getByText(/^You commented on revision 1, .* Dhaka time\.$/)).toBeInTheDocument()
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
          { itemId: 'i3', number: '3', title: 'Meghna Agro: overdraft', access: 'TITLE', mayReview: false },
        ],
      }),
    })
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('You declared an interest in this matter, so you do not sign off on it.'),
    ).toBeInTheDocument()
    expect(screen.getByText('You have signed off on every matter.')).toBeInTheDocument()
    // Seen by its title only: said so (review N8).
    expect(
      screen.getByText('Only this matter’s title is shown to you, so you do not sign off on it.'),
    ).toBeInTheDocument()
  }, 60_000)

  it('follows a close while the page is open, without a reload: the title and the papers go (review S1)', async () => {
    invitee()
    const { container } = renderRoute('/meetings/m1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sign off on matter 2' })).toBeInTheDocument()
    server.use(
      http.get(`${API}/meetings/m1/room`, () =>
        HttpResponse.json(
          mine({
            state: 'CLOSED',
            title: null,
            endedAt: '2026-11-26T11:00:00Z',
            items: [
              {
                itemId: 'i1',
                number: '1',
                access: 'HIDDEN',
                mayReview: false,
                mine: { choice: 'APPROVE', revision: 1, at: '2026-11-22T04:10:00Z' },
              },
              { itemId: 'i2', number: '2', access: 'HIDDEN', mayReview: false },
            ],
          }),
        ),
      ),
    )
    // The poll's next read (as when the window comes back into focus).
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    expect(await screen.findByRole('heading', { level: 1, name: 'MCC R2/2026' })).toBeInTheDocument()
    expect(
      screen.getByText(/^This room closed on .* Dhaka time. Its documents are no longer available to you.$/),
    ).toBeInTheDocument()
    expect(container).not.toHaveTextContent('Year-end credit proposals')
    expect(screen.queryByRole('button', { name: /^Sign off/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Read / })).not.toBeInTheDocument()
    focusManager.setFocused(undefined)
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
        'This room closed on Thu, 26 Nov 2026, 05:00 PM Dhaka time. Its documents are no longer available to you.',
      ),
    ).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Your sign-offs' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(list).toHaveTextContent(/Matter 2Declined on revision 1, /)
    expect(screen.queryByRole('link', { name: /^Read / })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 60_000)

  it('says it was withdrawn and when, never why, and lists the sign-offs that stay (review N9)', async () => {
    invitee({
      meeting: null,
      roomSummary: mine({
        state: 'WITHDRAWN',
        title: null,
        endedAt: '2026-11-23T06:30:00Z',
        items: [
          { itemId: 'i1', number: '1', access: 'HIDDEN', mayReview: false },
          {
            itemId: 'i2',
            number: '2',
            access: 'HIDDEN',
            mayReview: false,
            mine: { choice: 'COMMENT', revision: 1, at: '2026-11-22T05:10:00Z' },
          },
        ],
      }),
    })
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText(
        'The secretary withdrew this room on 23 Nov 2026. Its documents are no longer available to you.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Any sign-offs you gave stay on the record.')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Your sign-offs' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    // Its own number, not its place in the list of those given (review N2).
    expect(list).toHaveTextContent(/^Matter 2Commented on revision 1, /)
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
    timeZone: 'Asia/Dhaka',
    pending: 1,
  },
]

describe('a room to review (board R5)', () => {
  it('is a row of Waiting for you on Home, opening the meeting', async () => {
    server.use(
      sessionHandler(signedInSession()),
      http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: WAITING })),
    )
    const { container } = renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })
    const link = await within(list).findByRole('link', { name: /^Year-end credit proposals/ })
    expect(link).toHaveAttribute('href', '/meetings/m1')
    const row = within(list).getByRole('listitem')
    expect(row).toHaveTextContent(/^Review/)
    expect(row).toHaveTextContent('Management Credit Committee')
    expect(row).toHaveTextContent(/Clos(es|ing)/)
    await expectNoA11yViolations(container)
  }, 60_000)

  it('is a row of Waiting for you in Simple view', async () => {
    server.use(
      sessionHandler(signedInSession()),
      directorModeHandler({ choice: 'AUTO', on: true, available: true, byDefault: true }),
      http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: WAITING })),
      http.get(`${API}/me/signatures`, () => HttpResponse.json({ items: [] })),
    )
    renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })
    await waitFor(() => {
      expect(list).toHaveTextContent(
        /Review by Thu, 26 Nov, 05:00 PM Dhaka time: MCC R2\/2026 of Management Credit Committee/,
      )
    })
    expect(within(list).getByRole('link', { name: 'Review MCC R2/2026' })).toHaveAttribute('href', '/meetings/m1')
    document.documentElement.removeAttribute('data-mode')
  }, 60_000)
})

describe('To review with nothing waiting, and in another zone than the room’s (review S11, S14)', () => {
  it('leaves out of Waiting for you and Home a room with nothing waiting for the reader', async () => {
    const done: MyRoomResponse[] = [{ ...WAITING[0]!, pending: 0 }]
    server.use(
      sessionHandler(signedInSession()),
      directorModeHandler({ choice: 'AUTO', on: true, available: true, byDefault: true }),
      http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: done })),
      http.get(`${API}/me/signatures`, () => HttpResponse.json({ items: [] })),
    )
    renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 }).catch(() => null)
    if (list) expect(list).not.toHaveTextContent('MCC R2/2026')
    expect(screen.queryByRole('link', { name: 'Review MCC R2/2026' })).not.toBeInTheDocument()
    document.documentElement.removeAttribute('data-mode')
  }, 60_000)

  it('says the room’s own clock for a reader elsewhere, so the deadline reads one way', async () => {
    vi.stubEnv('TZ', 'Europe/London')
    try {
      server.use(
        sessionHandler(signedInSession()),
        directorModeHandler({ choice: 'AUTO', on: true, available: true, byDefault: true }),
        http.get(`${API}/me/review-rooms`, () => HttpResponse.json({ rooms: WAITING })),
        http.get(`${API}/me/signatures`, () => HttpResponse.json({ items: [] })),
      )
      renderRoute('/director/votes')
      const card = await screen.findByRole('region', { name: 'To review' }, { timeout: 10_000 })
      // 11:00 UTC is 17:00 in Dhaka and 11:00 in London: the card says Dhaka's, and that it is.
      expect(card).toHaveTextContent('Closes Thu, 26 Nov, 05:00 PM Dhaka time')
      expect(within(card).getByRole('link', { name: 'Review MCC R2/2026' })).toHaveAttribute('href', '/meetings/m1')
      expect(new Date('2026-11-26T11:00:00Z').getHours()).toBe(11)
    } finally {
      vi.unstubAllEnvs()
      document.documentElement.removeAttribute('data-mode')
    }
  }, 60_000)
})

describe('a room in the director frame and in Arabic (review B2, S15)', () => {
  it('gives an invited chair the reader’s view in Simple view: Sign off, no tracker', async () => {
    const chair: MeetingResponse = { ...OPEN_ROOM, relation: 'OFFICER', canManage: false }
    invitee({ meeting: chair, roomSummary: mine({ canSeeSignOffs: true }) })
    server.use(
      sessionHandler(signedInSession()),
      directorModeHandler({ choice: 'AUTO', on: true, available: true, byDefault: true }),
    )
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('button', { name: 'Sign off on matter 2' }, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Sign-offs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Reminders' })).not.toBeInTheDocument()
    document.documentElement.removeAttribute('data-mode')
  }, 60_000)

  it('reads right to left in Arabic, with the room’s clock named', async () => {
    invitee()
    const { container } = renderRoute('/meetings/m1', { locale: 'ar' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Year-end credit proposals' })).toBeInTheDocument()
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    })
    expect(await screen.findByRole('button', { name: /^إبداء الرأي/ })).toBeInTheDocument()
    expect(container).toHaveTextContent(/بتوقيت Dhaka/)
    await expectNoA11yViolations(container)
  }, 60_000)
})

describe('the review rooms’ notifications (board R5)', () => {
  const english = createIntl({
    locale: ENGLISH_FORMATS,
    defaultLocale: ENGLISH_FORMATS,
    messages: {},
    onError: () => undefined,
  })
  const room = {
    committee: 'Management Credit Committee',
    room: 'MCC R2/2026',
    closes: '2026-11-26 17:00 Asia/Dhaka',
    closesAt: '2026-11-26T11:00:00Z',
  }

  it('name the room and when it closes on its clock, never its title, a comment or a reason', () => {
    expect(notificationText(english, 'MEETING_ROOM_OPENED', room)).toBe(
      'Management Credit Committee opened review room MCC R2/2026. It closes Thu, 26 Nov, 05:00 PM GMT+6.',
    )
    expect(notificationText(english, 'MEETING_ROOM_EXTENDED', room)).toBe(
      'MCC R2/2026 now closes Thu, 26 Nov, 05:00 PM GMT+6.',
    )
    expect(notificationText(english, 'MEETING_ROOM_REMINDER', room)).toBe(
      'Reminder: you have a matter to sign off on in MCC R2/2026, which closes Thu, 26 Nov, 05:00 PM GMT+6.',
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
      'The papers of review room MCC R2/2026 of Management Credit Committee changed, and your copy now has them. The room closes Thu, 26 Nov, 05:00 PM GMT+6.',
    )
  })
})
