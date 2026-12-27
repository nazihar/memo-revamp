import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ActionResponse,
  ActionSummary,
  AgendaDraftResponse,
  AgreedItemResponse,
  AgreedResponse,
  GivenActionsResponse,
  GiveActionRequest,
  MeetingResponse,
  MemberAgendaResponse,
  MyRsvpResponse,
  RepliesResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  givenActionsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** The page of a meeting without a committee (ADR-0085; the memo-meeting boards 4 to 7). */

const API = `${API_ORIGIN}/api/v1`
const farhana = { id: 'u5', name: 'Farhana Rahman' }
const guest = (userId: string, name: string) => ({ userId, name, addedAt: '2026-12-27T04:00:00Z' })

/** "Branch systems planning", Monday 4 January 2027, 11:00–12:00 in Dhaka, as its organiser reads it. */
const sent: MeetingResponse = {
  id: 'm1',
  kind: 'ORDINARY',
  title: 'Branch systems planning',
  startsAt: '2027-01-04T05:00:00Z',
  endsAt: '2027-01-04T06:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2027-01-04T11:00:00',
  localEndsAt: '2027-01-04T12:00:00',
  mode: 'IN_PERSON',
  location: 'Room 5',
  classificationId: 'l0',
  status: 'SCHEDULED',
  relation: 'ORGANISER',
  organiser: farhana,
  canManage: true,
  guests: [guest('u7', 'Nasrin Akter'), guest('u8', 'Imran Hossain'), guest('u9', 'Tanvir Ahmed')],
  invitation: { pending: false, sequence: 0, sentAt: '2026-12-27T05:00:00Z' },
  version: 4,
}
const invited: MeetingResponse = { ...sent, relation: 'INVITED', canManage: false }

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: sent.startsAt,
  endsAt: sent.endsAt,
  timeZone: sent.timeZone,
  latestRevision: 1,
  revision: 1,
  preview: false,
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      title: 'Items',
      items: [
        {
          id: 'i1',
          kind: 'ITEM',
          access: 'FULL',
          number: '1',
          title: 'Moving the branches',
          purpose: 'DISCUSSION',
          late: 'NONE',
          changes: [],
          papers: [],
          presenters: [],
          subItems: [],
        },
        {
          id: 'i2',
          kind: 'ITEM',
          access: 'FULL',
          number: '2',
          title: 'Training dates',
          purpose: 'DECISION',
          late: 'NONE',
          changes: [],
          papers: [],
          presenters: [],
          subItems: [],
        },
      ],
    },
  ],
}

const draftItem = (id: string, number: string, title: string) => ({
  id,
  number,
  title,
  kind: 'ITEM' as const,
  classificationId: 'l0',
  attendees: [],
  late: 'NONE' as const,
  outOfPack: [],
  papers: [],
  presenters: [],
  subItems: [],
  titleHidden: false,
  purpose: 'DISCUSSION' as const,
})
const builder: AgendaDraftResponse = {
  meetingId: 'm1',
  canAgree: false,
  canEdit: true,
  chairAgreementRequired: false,
  chairComments: [],
  changes: 'TABLED_ONLY',
  currentRevision: 1,
  deadlinePassed: false,
  dirty: false,
  startsAt: sent.startsAt,
  endsAt: sent.endsAt,
  plannedEndsAt: sent.endsAt,
  timeZone: sent.timeZone,
  lateMode: 'ALLOW',
  overrun: false,
  revisions: [],
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      minutes: 0,
      purpose: 'DISCUSSION',
      receivesSubmissions: false,
      title: 'Items',
      items: [draftItem('i1', '1', 'Moving the branches'), draftItem('i2', '2', 'Training dates')],
    },
  ],
  started: true,
  state: 'PUBLISHED',
  totalMinutes: 0,
  traySize: 0,
  version: 7,
}

const counts = { inPerson: 2, remote: 0, apologies: 0, stale: 0, noAnswer: 1, total: 3 }
const reply = (userId: string, name: string, answer?: 'IN_PERSON' | 'APOLOGIES') => ({
  userId,
  name,
  capacity: 'GUEST' as const,
  stale: false,
  alternateAttends: false,
  ...(answer ? { answer } : {}),
})
const replies: RepliesResponse = {
  meetingId: 'm1',
  canRecord: false,
  counts,
  members: counts,
  people: [
    reply('u7', 'Nasrin Akter'),
    reply('u8', 'Imran Hossain', 'IN_PERSON'),
    reply('u9', 'Tanvir Ahmed', 'IN_PERSON'),
  ],
}

const wording = (extra: Partial<AgreedItemResponse> = {}): AgreedItemResponse => ({
  itemId: 'i1',
  text: 'Khulna moves first.',
  author: farhana,
  writtenAt: '2027-01-04T05:20:00Z',
  showOnMemo: false,
  version: 0,
  earlier: [],
  ...extra,
})

const given = (extra: Partial<ActionSummary> = {}): ActionSummary => ({
  id: 'a1',
  forumId: null,
  committee: null,
  reference: 'A14/2026',
  title: 'Get the parking confirmed in writing',
  dueDate: '2027-01-11',
  originalDueDate: '2027-01-11',
  dueRevisions: 0,
  priority: 'NORMAL',
  rag: { colour: 'GREEN', word: 'ON_TRACK' },
  sourceKind: 'ITEM',
  sourceLabel: 'Branch systems planning',
  meetingId: 'm1',
  itemId: 'i1',
  owner: {
    kind: 'PERSON',
    person: { id: 'u7', name: 'Nasrin Akter' },
    holder: { id: 'u7', name: 'Nasrin Akter' },
  },
  status: 'IN_PROGRESS',
  version: 1,
  ...extra,
})

/** The page's reads for [m], whatever the step made of it since. */
function page(m: () => MeetingResponse, agreed: () => AgreedResponse = () => none) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json(m())),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json(agenda)),
    http.get(`${API}/meetings/m1/agenda/draft`, () => HttpResponse.json(builder)),
    http.get(`${API}/meetings/m1/rsvps`, () => HttpResponse.json(replies)),
    http.get(`${API}/meetings/m1/agreed`, () => HttpResponse.json(agreed())),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([{ id: 'l0', name: 'Internal', rank: 0 }])),
  ]
}
const none: AgreedResponse = { meetingId: 'm1', canWrite: true, items: [] }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('before the meeting (board 4)', () => {
  it('tells the organiser who has not replied, reminds only them, and lists the people with their answers', async () => {
    const user = userEvent.setup()
    const reminded: unknown[] = []
    server.use(
      http.post(`${API}/meetings/m1/invitations/resend`, async ({ request }) => {
        reminded.push(await request.json())
        return HttpResponse.json({ ...sent.invitation })
      }),
      ...page(() => sent),
    )
    const { container } = renderRoute('/meetings/m1')

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Branch systems planning')
    expect(screen.getByText('Organised by you')).toBeInTheDocument()
    expect(await screen.findByText('Invitation sent on 27 Dec')).toBeInTheDocument()
    expect(await screen.findByText('2 people are attending. Nasrin Akter has not replied.')).toBeInTheDocument()
    const people = await screen.findByRole('region', { name: 'People (4)' })
    const rows = within(people)
      .getAllByRole('listitem')
      .map((r) => r.textContent)
    // Each row starts with the person's initials, which screen readers skip.
    expect(rows).toEqual([
      'FRFarhana RahmanOrganiser',
      'IHImran HossainAttending',
      'NANasrin AkterHas not replied',
      'TATanvir AhmedAttending',
    ])
    expect(await screen.findByText('Moving the branches')).toBeInTheDocument()
    // Nothing a committee brings.
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByText(/quorum|minutes|board book/i)).toBeNull()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Send a reminder' }))
    expect(await screen.findByText('Reminder sent to 1 person.')).toBeInTheDocument()
    expect(reminded).toEqual([{ userIds: ['u7'] }])
  }, 20_000)

  it('asks someone invited whether they attend, and gives them no step of the organiser', async () => {
    const user = userEvent.setup()
    const answers: unknown[] = []
    let mine: MyRsvpResponse = {
      meetingId: 'm1',
      capacity: 'GUEST',
      canAnswer: true,
      stale: false,
      alternateAttends: false,
      alternateStandingIn: false,
      offered: ['IN_PERSON', 'APOLOGIES'],
    }
    server.use(
      http.get(`${API}/meetings/m1/rsvp/mine`, () => HttpResponse.json(mine)),
      http.put(`${API}/meetings/m1/rsvp/mine`, async ({ request }) => {
        const body = (await request.json()) as { answer: 'APOLOGIES' }
        answers.push(body.answer)
        mine = { ...mine, answer: body.answer, version: 0 }
        return HttpResponse.json(mine)
      }),
      ...page(() => invited),
    )
    renderRoute('/meetings/m1')

    const asked = await screen.findByRole('group', { name: 'Will you attend?' })
    expect(screen.getByText('Farhana Rahman invited you on 27 Dec.')).toBeInTheDocument()
    expect(
      within(asked)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Can’t attend', 'Attend'])
    for (const step of ['Start the meeting', 'Edit the agenda', 'Invite someone', 'Send a reminder']) {
      expect(screen.queryByText(step)).toBeNull()
    }
    expect(screen.queryByRole('button', { name: /^More actions for/ })).toBeNull()

    await user.click(within(asked).getByRole('button', { name: 'Can’t attend' }))
    expect(await screen.findByText('You said you can’t attend')).toBeInTheDocument()
    expect(answers).toEqual(['APOLOGIES'])
    expect(screen.getByRole('button', { name: 'Change my answer' })).toBeInTheDocument()
  }, 20_000)

  it('hands the meeting over to someone invited, with If-Match, and says a refusal in words', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const ifMatch: (string | null)[] = []
    let now = sent
    let refuse = true
    server.use(
      http.post(`${API}/meetings/m1/hand-over`, async ({ request }) => {
        ifMatch.push(request.headers.get('If-Match'))
        bodies.push(await request.json())
        if (refuse) {
          refuse = false
          return HttpResponse.json(
            { status: 422, title: 'Invalid', errors: [{ field: 'userId', code: 'NOT_POSSIBLE', message: 'No.' }] },
            { status: 422 },
          )
        }
        now = { ...invited, organiser: { id: 'u8', name: 'Imran Hossain' }, version: 5 }
        return HttpResponse.json(now)
      }),
      http.get(`${API}/meetings/m1/rsvp/mine`, () => HttpResponse.json({}, { status: 500 })),
      ...page(() => now),
    )
    renderRoute('/meetings/m1')

    await user.click(await screen.findByRole('button', { name: 'More actions for Branch systems planning' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Hand the meeting over' }))
    const dialog = await screen.findByRole('dialog', { name: 'Hand the meeting over' })
    await user.click(within(dialog).getByRole('combobox', { name: /^New organiser/ }))
    await user.click(await screen.findByRole('option', { name: 'Imran Hossain' }))
    expect(within(dialog).getByRole('note')).toHaveTextContent(
      'Imran Hossain is told, and can edit the meeting straight away. You stay invited, and you can’t take it back yourself.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Hand over' }))
    expect(
      await within(dialog).findByText('This person can’t organise this meeting. Choose someone else.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Hand over' }))
    expect(await screen.findByText('The meeting is handed over.')).toBeInTheDocument()
    expect(bodies).toEqual([{ userId: 'u8' }, { userId: 'u8' }])
    expect(ifMatch).toEqual(['"4"', '"4"'])
    expect(await screen.findByText('Organised by Imran Hossain')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start the meeting' })).toBeNull()
  }, 20_000)
})

describe('during the meeting (board 5)', () => {
  it('saves what was agreed on the open item by itself, the next text with the version before it', async () => {
    const user = userEvent.setup()
    const writes: { item: string; ifMatch: string | null; body: unknown }[] = []
    let agreed = none
    server.use(
      http.put(`${API}/meetings/m1/items/:item/agreed`, async ({ request, params }) => {
        const body = (await request.json()) as { text: string }
        writes.push({ item: String(params.item), ifMatch: request.headers.get('If-Match'), body })
        agreed = { ...none, items: [wording({ itemId: String(params.item), text: body.text, version: writes.length })] }
        return HttpResponse.json(agreed)
      }),
      ...page(
        () => ({ ...sent, status: 'IN_PROGRESS' }),
        () => agreed,
      ),
    )
    const { container } = renderRoute('/meetings/m1')

    const open = await screen.findByRole('region', { name: '1. Moving the branches' })
    expect(screen.getByText('Only you see what you write here, for now')).toBeInTheDocument()
    const text = within(open).getByRole('textbox', { name: 'What was agreed' })
    await user.type(text, 'Khulna first')
    await user.tab()
    await vi.waitFor(() => {
      expect(writes).toHaveLength(1)
    })
    expect(await screen.findByText('Written')).toBeInTheDocument()
    await user.type(text, '.')
    await user.tab()
    await vi.waitFor(() => {
      expect(writes).toHaveLength(2)
    })
    expect(writes).toEqual([
      { item: 'i1', ifMatch: null, body: { text: 'Khulna first', showOnMemo: false } },
      { item: 'i1', ifMatch: '"1"', body: { text: 'Khulna first.', showOnMemo: false } },
    ])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Next item' }))
    const second = await screen.findByRole('region', { name: '2. Training dates' })
    expect(within(second).getByRole('textbox', { name: 'What was agreed' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'End the meeting' })).toBeInTheDocument()
  }, 20_000)

  it('gives an action on the open item, which then stands under what was agreed', async () => {
    const user = userEvent.setup()
    const sent_: { item: string; key: string | null; body: GiveActionRequest }[] = []
    let actions: ActionSummary[] = []
    server.use(
      http.get(`${API}/meetings/m1/given-actions`, () =>
        HttpResponse.json<GivenActionsResponse>({ meetingId: 'm1', actions, mayGive: true }),
      ),
      http.get(`${API}/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'u7', displayName: 'Nasrin Akter', email: 'nasrin@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.post(`${API}/meetings/m1/items/:item/given-actions`, async ({ request, params }) => {
        sent_.push({
          item: String(params.item),
          key: request.headers.get('Idempotency-Key'),
          body: (await request.json()) as GiveActionRequest,
        })
        actions = [given()]
        return HttpResponse.json({ id: 'a1', reference: 'A14/2026', owner: given().owner } as ActionResponse)
      }),
      ...page(() => ({ ...sent, status: 'IN_PROGRESS' })),
    )
    const { container } = renderRoute('/meetings/m1')
    const open = await screen.findByRole('region', { name: '1. Moving the branches' })
    await user.click(await within(open).findByRole('button', { name: 'Add an action' }))
    const dialog = await screen.findByRole('dialog', { name: 'New action' })
    expect(dialog).toHaveTextContent('From Branch systems planning, item 1, Moving the branches')
    await user.type(within(dialog).getByRole('textbox', { name: /What is to be done/ }), 'Get the parking')
    await typeInPicker(user, within(dialog).getAllByRole('combobox')[0]!, 'Nasrin')
    await user.click(await screen.findByRole('option', { name: /Nasrin Akter/ }))
    await user.click(within(dialog).getByRole('button', { name: 'In two weeks' }))
    await user.click(within(dialog).getByRole('button', { name: 'Send to the owner' }))

    const row = await within(open).findByRole('link', { name: /Get the parking confirmed in writing/ })
    expect(row).toHaveAttribute('href', '/actions/a1')
    expect(row).toHaveTextContent('Nasrin Akter · due 11 Jan')
    expect(sent_).toHaveLength(1)
    expect(sent_[0]).toMatchObject({ item: 'i1', body: { ownerId: 'u7' } })
    expect(sent_[0]?.key).toBeTruthy()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Next item' }))
    const second = await screen.findByRole('region', { name: '2. Training dates' })
    expect(within(second).queryByRole('link', { name: /Get the parking/ })).toBeNull()
  }, 20_000)

  it('never asks for what was agreed for someone invited while the meeting runs', async () => {
    let asked = 0
    server.use(
      http.get(`${API}/meetings/m1/agreed`, () => {
        asked += 1
        return HttpResponse.json({}, { status: 404 })
      }),
      ...page(() => ({ ...invited, status: 'IN_PROGRESS' })),
    )
    renderRoute('/meetings/m1')
    expect(await screen.findByText('The meeting is in progress')).toBeInTheDocument()
    expect(await screen.findByText('Moving the branches')).toBeInTheDocument()
    expect(screen.queryByText('What was agreed')).toBeNull()
    expect(asked).toBe(0)
  })
})

describe('after the meeting (board 6)', () => {
  it('shares what was agreed, with If-Match', async () => {
    const user = userEvent.setup()
    const ifMatch: (string | null)[] = []
    let now: MeetingResponse = { ...sent, status: 'HELD' }
    server.use(
      http.post(`${API}/meetings/m1/agreed/share`, ({ request }) => {
        ifMatch.push(request.headers.get('If-Match'))
        now = { ...now, agreedSharedAt: '2027-01-04T07:00:00Z', version: 5 }
        return HttpResponse.json(now)
      }),
      ...page(
        () => now,
        () => ({ ...none, items: [wording()] }),
      ),
    )
    renderRoute('/meetings/m1')

    expect(await screen.findByText('Khulna moves first.')).toBeInTheDocument()
    expect(
      screen.getByText('3 people get a notice with a link. The text itself is not in the email.'),
    ).toBeInTheDocument()
    expect(screen.getByText('1 of 2 items')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Share what was agreed' }))
    expect(await screen.findByText('What was agreed is shared.')).toBeInTheDocument()
    expect(ifMatch).toEqual(['"4"'])
    expect(await screen.findByText('Held on 4 Jan 2027')).toBeInTheDocument()
  }, 20_000)

  it('counts the actions the reader sees and lists each under its item, without a way to add one', async () => {
    server.use(
      givenActionsHandler({ actions: [given(), given({ id: 'a2', title: 'Book the vans', status: 'CLOSED' })] }),
      ...page(
        () => ({ ...invited, status: 'HELD', agreedSharedAt: '2027-01-04T07:00:00Z' }),
        () => ({ ...none, canWrite: false, items: [wording()] }),
      ),
    )
    renderRoute('/meetings/m1')
    expect(await screen.findByRole('link', { name: /Book the vans/ })).toHaveAttribute('href', '/actions/a2')
    expect(screen.getByText('2 actions, 1 open')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add an action' })).toBeNull()
  })

  it('shows someone invited the corrected wording, with the earlier one to read', async () => {
    const user = userEvent.setup()
    server.use(
      ...page(
        () => ({ ...invited, status: 'HELD', agreedSharedAt: '2027-01-04T07:00:00Z' }),
        () => ({
          ...none,
          canWrite: false,
          sharedAt: '2027-01-04T07:00:00Z',
          items: [
            wording({
              text: 'Khulna and Sylhet move first.',
              writtenAt: '2027-01-05T04:00:00Z',
              version: 1,
              earlier: [{ author: farhana, text: 'Khulna moves first.', writtenAt: '2027-01-04T05:20:00Z' }],
            }),
          ],
        }),
      ),
    )
    const { container } = renderRoute('/meetings/m1')

    expect(await screen.findByText('Khulna and Sylhet move first.')).toBeInTheDocument()
    expect(screen.getByText(/Corrected by Farhana Rahman on 5 Jan\./)).toBeInTheDocument()
    expect(screen.queryByText('Khulna moves first.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit what was agreed' })).toBeNull()
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: /See the earlier wording/ }))
    const earlier = await screen.findByRole('dialog', { name: /Earlier wording/ })
    expect(earlier).toHaveTextContent('Khulna moves first.')
  }, 20_000)
})
