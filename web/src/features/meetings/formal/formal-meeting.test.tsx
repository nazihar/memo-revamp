import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CommitteeRequestResponse,
  CommitteeTermsResponse,
  MeetingResponse,
  MemberAgendaResponse,
  WaitingCommitteeRequestResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  committeeRequestsHandler,
  csrfHandler,
  meetingCommitteeHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** Making a meeting without a committee formal (ADR-0088, the memo-meeting board 8). */

const API = `${API_ORIGIN}/api/v1`
const CREDIT = 'Management Credit Committee'

/** "Management meeting", Monday 4 January 2027, 10:00 to 11:00 in Dhaka, a draft its organiser opens. */
const draft: MeetingResponse = {
  id: 'm1',
  kind: 'ORDINARY',
  title: 'Management meeting',
  startsAt: '2027-01-04T04:00:00Z',
  endsAt: '2027-01-04T05:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2027-01-04T10:00:00',
  localEndsAt: '2027-01-04T11:00:00',
  mode: 'IN_PERSON',
  location: 'Room 5',
  classificationId: 'l0',
  status: 'DRAFT',
  relation: 'ORGANISER',
  organiser: { id: 'u5', name: 'Farhana Rahman' },
  canManage: true,
  guests: [{ userId: 'u7', name: 'Shirin Akter', addedAt: '2026-12-27T04:00:00Z' }],
  version: 4,
}
const sent: MeetingResponse = { ...draft, status: 'SCHEDULED' }

const terms: CommitteeTermsResponse = {
  kind: 'BECOME',
  forumId: 'f1',
  committee: CREDIT,
  members: 7,
  chairAgrees: true,
  classificationId: 'l1',
  yours: false,
  possible: true,
  items: [],
}
const along: CommitteeTermsResponse = {
  ...terms,
  kind: 'CONTINUE',
  items: [
    { id: 'i1', title: 'Sales in December', papers: 1, limited: false },
    { id: 'i2', title: 'Office move', papers: 2, limited: false },
    { id: 'i3', title: 'Holiday cover', papers: 0, limited: false, staysBehind: 'MEMO_NOT_SUBMITTED' },
  ],
}
const asked: CommitteeRequestResponse = {
  id: 'r1',
  kind: 'BECOME',
  forumId: 'f1',
  committee: CREDIT,
  status: 'PENDING',
  askedAt: '2026-12-28T06:00:00Z',
}
const waiting: WaitingCommitteeRequestResponse = {
  id: 'r1',
  kind: 'BECOME',
  forumId: 'f1',
  committee: CREDIT,
  from: 'Farhana Rahman',
  title: 'Management meeting',
  startsAt: draft.startsAt,
  endsAt: draft.endsAt,
  timeZone: draft.timeZone,
  items: 3,
  papers: 3,
  guests: ['Farhana Rahman', 'Shirin Akter'],
  classificationId: 'l1',
  becomes: 'MCC 2/2027',
  version: 0,
}
const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: sent.startsAt,
  endsAt: sent.endsAt,
  timeZone: sent.timeZone,
  latestRevision: 1,
  revision: 1,
  preview: false,
  sections: [],
}

const signedIn = () => [sessionHandler(signedInSession()), accessHandler([]), csrfHandler()]

/** The meeting's page, a committee to choose and what it would change. */
function page(m: MeetingResponse, t: CommitteeTermsResponse = terms) {
  return [
    ...signedIn(),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json(m)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json(agenda)),
    http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json({ sections: [], changes: 'ALL' })),
    http.get(`${API}/meetings/m1/rsvps`, () => HttpResponse.json({ meetingId: 'm1', people: [], tally: {} })),
    http.get(`${API}/meetings/m1/agreed`, () => HttpResponse.json({ meetingId: 'm1', canWrite: false, items: [] })),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([
        { id: 'l0', name: 'Internal', rank: 0 },
        { id: 'l1', name: 'Confidential', rank: 1 },
      ]),
    ),
    http.get(`${API}/forums/names`, () => HttpResponse.json([{ id: 'f1', name: CREDIT, code: 'MCC' }])),
    http.get(`${API}/meetings/m1/committee-terms`, () => HttpResponse.json(t)),
  ]
}

/** Records each request's body and answers it. */
function asking(answer: () => Response) {
  const bodies: unknown[] = []
  server.use(
    http.post(`${API}/meetings/m1/committee-requests`, async ({ request }) => {
      expect(request.headers.get('Idempotency-Key')).toBeTruthy()
      bodies.push(await request.json())
      return answer()
    }),
  )
  return bodies
}

/** Opens the dialog from ⋯ and chooses the committee. */
async function choose(user: ReturnType<typeof userEvent.setup>, action: string) {
  await user.click(await screen.findByRole('button', { name: /^More actions for/ }))
  await user.click(await screen.findByRole('menuitem', { name: action }))
  const dialog = await screen.findByRole('dialog', { name: action })
  await user.click(within(dialog).getByRole('combobox', { name: /^Committee/ }))
  await user.click(await screen.findByRole('option', { name: `${CREDIT} (MCC)` }))
  return dialog
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('before the invitation goes out', () => {
  it('says what changes and asks the secretary, with a word to them', async () => {
    const user = userEvent.setup()
    server.use(...page(draft))
    const bodies = asking(() => HttpResponse.json(asked, { status: 201 }))
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Make it a committee meeting')
    const note = await within(dialog).findByRole('note')
    expect(
      within(note)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual([
      'The 7 members are added.',
      'The people you invited stay as guests, if their level allows it.',
      'The chair agrees the agenda.',
      'The classification becomes Confidential.',
      'The secretary runs the meeting.',
    ])
    await expectNoA11yViolations(dialog)
    await user.type(within(dialog).getByRole('textbox', { name: 'A word to the secretary' }), 'We need a decision.')
    await user.click(within(dialog).getByRole('button', { name: 'Ask the secretary' }))
    expect(await screen.findByText('The secretary is asked. You get a notice with the answer.')).toBeInTheDocument()
    expect(bodies).toEqual([{ forumId: 'f1', message: 'We need a decision.', itemIds: [], times: null }])
  }, 20_000)

  it('says which memos come off the agenda, and names none the reader may not open', async () => {
    const user = userEvent.setup()
    server.use(
      ...page(draft, {
        ...terms,
        items: [
          { id: 'i1', title: 'Sales in December', papers: 1, limited: false },
          { id: 'i2', title: 'Office move', papers: 2, limited: false, staysBehind: 'MEMO_NOT_SHARED' },
          { id: 'i3', papers: 0, limited: false, staysBehind: 'MEMO_NOT_SHARED' },
        ],
      }),
    )
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Make it a committee meeting')
    expect(await within(dialog).findByText(/^“Office move” is not your memo to share/)).toBeInTheDocument()
    expect(within(dialog).getByText('A memo you can’t open stays behind.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox')).toBeNull()
  }, 20_000)

  it('says who else reads items for named people there, for as long as one goes along', async () => {
    const user = userEvent.setup()
    const words =
      'Items for named people only are also open to the committee’s secretary and chair, and to those who manage committees.'
    const [first, ...rest] = along.items
    server.use(...page(sent, { ...along, items: [{ ...first!, limited: true }, ...rest] }))
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Continue in a committee meeting')
    expect(await within(dialog).findByText(words)).toBeInTheDocument()
    await expectNoA11yViolations(dialog)
    await user.click(within(dialog).getByRole('checkbox', { name: /^Sales in December/ }))
    expect(within(dialog).queryByText(words)).toBeNull()
  }, 20_000)

  it("happens at once for the committee's own secretary", async () => {
    const user = userEvent.setup()
    server.use(...page(draft, { ...terms, yours: true }))
    const bodies = asking(() => HttpResponse.json({ ...asked, status: 'ACCEPTED', meetingId: 'm1' }, { status: 201 }))
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Make it a committee meeting')
    await user.click(await within(dialog).findByRole('button', { name: 'Make it a committee meeting' }))
    expect(await screen.findByText('It is a committee meeting now, and you run it.')).toBeInTheDocument()
    expect(bodies).toHaveLength(1)
  }, 20_000)

  it('says a refusal in words and keeps the dialog open', async () => {
    const user = userEvent.setup()
    server.use(...page(draft))
    asking(() =>
      HttpResponse.json(
        { type: 'https://memo.example/problems/conflict', title: 'Conflict', status: 409, reason: 'ALREADY_ASKED' },
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Make it a committee meeting')
    await within(dialog).findByRole('note')
    await user.click(within(dialog).getByRole('button', { name: 'Ask the secretary' }))
    expect(
      await within(dialog).findByText('You have asked already. Take that back first, to ask again.'),
    ).toBeInTheDocument()
  }, 20_000)

  it('shows who is asked and takes it back, or why it was declined', async () => {
    const user = userEvent.setup()
    let request: CommitteeRequestResponse = asked
    server.use(
      http.get(`${API}/meetings/m1/committee`, () => HttpResponse.json({ request, continuedIn: [] })),
      http.post(`${API}/meetings/m1/committee-request/withdraw`, () => {
        request = { ...asked, status: 'DECLINED', reason: 'Not ours' }
        return HttpResponse.json({ request, continuedIn: [] })
      }),
      ...page(draft),
    )
    renderRoute('/meetings/m1')

    const banner = await screen.findByRole('region', { name: `${CREDIT} is asked to hold this meeting` })
    await user.click(within(banner).getByRole('button', { name: 'Take it back' }))
    const declined = await screen.findByRole('region', { name: `${CREDIT} declined to hold this meeting` })
    expect(declined).toHaveTextContent('Reason: Not ours')
  }, 20_000)
})

describe('after the invitation went out', () => {
  it('asks with what goes along, and says what stays behind', async () => {
    const user = userEvent.setup()
    server.use(...page(sent, along))
    const bodies = asking(() => HttpResponse.json({ ...asked, kind: 'CONTINUE' }, { status: 201 }))
    renderRoute('/meetings/m1')

    const dialog = await choose(user, 'Continue in a committee meeting')
    const items = await within(dialog).findByRole('group', { name: 'What goes along' })
    const sales = within(items).getByRole('checkbox', { name: /^Sales in December/ })
    await waitFor(() => {
      expect(sales).toBeChecked()
    })
    const cover = within(items).getByRole('checkbox', { name: 'Holiday cover' })
    expect(cover).not.toBeChecked()
    expect(cover).toHaveAttribute('aria-disabled', 'true')
    expect(within(dialog).getByRole('note')).toHaveTextContent(
      '“Holiday cover” is a memo that was never submitted, so it stays behind. Its author can submit it first.',
    )
    expect(within(dialog).getByText('The secretary sets the date.')).toBeInTheDocument()
    await expectNoA11yViolations(dialog)
    await user.click(sales)
    await user.click(within(dialog).getByRole('button', { name: 'Ask the secretary' }))
    await waitFor(() => {
      expect(bodies).toEqual([{ forumId: 'f1', message: null, itemIds: ['i2'], times: null }])
    })
  }, 20_000)

  it('links to the meeting it continues in', async () => {
    server.use(
      meetingCommitteeHandler({
        continuedIn: [{ meetingId: 'm2', name: 'MCC 2/2027', committee: CREDIT, startsAt: '2027-01-11T04:00:00Z' }],
      }),
      ...page(sent),
    )
    renderRoute('/meetings/m1')
    const about = await screen.findByRole('region', { name: 'About this meeting' })
    expect(await within(about).findByRole('link', { name: 'MCC 2/2027' })).toHaveAttribute('href', '/meetings/m2')
  }, 20_000)
})

describe("the secretary's card on Meetings", () => {
  it('has what they need to decide, and accepts or declines with a reason', async () => {
    const user = userEvent.setup()
    const answers: unknown[] = []
    server.use(
      ...signedIn(),
      committeeRequestsHandler([waiting]),
      http.post(`${API}/committee-requests/r1/decline`, async ({ request }) => {
        answers.push(request.headers.get('If-Match'), await request.json())
        server.use(committeeRequestsHandler())
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRoute('/me/meetings')

    const card = await screen.findByRole('region', { name: `A meeting for ${CREDIT}` })
    expect(card).toHaveTextContent('Farhana Rahman, Shirin Akter')
    expect(card).toHaveTextContent('3 items, 3 papers')
    expect(card).toHaveTextContent('If you accept, it becomes MCC 2/2027 and you run it.')
    await expectNoA11yViolations(card)
    await user.click(within(card).getByRole('button', { name: 'Decline' }))
    const dialog = await screen.findByRole('dialog', { name: 'Decline this meeting?' })
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }))
    expect(answers).toEqual([])
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Not ours')
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }))
    await waitFor(() => {
      expect(answers).toEqual(['"0"', { reason: 'Not ours' }])
    })
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: `A meeting for ${CREDIT}` })).toBeNull()
    })
  }, 20_000)

  it('asks for the date of a new meeting before it accepts', async () => {
    const user = userEvent.setup()
    const answers: unknown[] = []
    server.use(
      ...page(sent),
      committeeRequestsHandler([{ ...waiting, kind: 'CONTINUE', becomes: null }]),
      http.post(`${API}/committee-requests/r1/accept`, async ({ request }) => {
        answers.push(await request.json())
        return HttpResponse.json({ meetingId: 'm1' })
      }),
    )
    renderRoute('/me/meetings')

    const card = await screen.findByRole('region', { name: `A meeting for ${CREDIT}` })
    await user.click(within(card).getByRole('button', { name: 'Accept' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set the date' })
    await user.type(within(dialog).getByLabelText(/^Date/), '2027-01-11')
    await user.type(within(dialog).getByLabelText(/^From/), '10:00')
    await user.type(within(dialog).getByLabelText(/^To/), '11:00')
    await user.click(within(dialog).getByRole('button', { name: 'Accept' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Management meeting' })).toBeInTheDocument()
    expect(answers).toEqual([
      { times: expect.objectContaining({ startsAt: '2027-01-11T10:00:00', endsAt: '2027-01-11T11:00:00' }) as unknown },
    ])
  }, 20_000)
})
