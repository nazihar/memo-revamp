import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { MeetingResponse, MemberItemResponse, VoteResponse } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import type { OutcomeChoice } from '@/features/decisions/shared'
import { API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { BALLOT_WIDTH, ballotBody } from './ballot'
import type { Names } from './data'
import { ItemVote, VotesProvider } from './item-votes'
import { MemberVote } from './VoteCard'
import { LiveAgendaContext, type LiveAgenda } from '@/features/meetings/live/live-agenda'

const API = `${API_ORIGIN}/api/v1`

vi.mock('@/features/meetings/time', async (original) => ({
  ...(await original<typeof import('@/features/meetings/time')>()),
  viewerZone: () => 'Asia/Dhaka',
}))

const meeting = {
  id: 'm1',
  forumId: 'f1',
  forumCode: 'MCC',
  forumName: 'Management Credit Committee',
  kind: 'ORDINARY',
  label: 'MCC 12/2026',
  status: 'IN_PROGRESS',
  canManage: false,
  relation: 'MEMBER',
  timeZone: 'Asia/Dhaka',
  startsAt: '2026-11-18T03:00:00Z',
  endsAt: '2026-11-18T06:00:00Z',
  localStartsAt: '2026-11-18T09:00:00',
  localEndsAt: '2026-11-18T12:00:00',
  mode: 'IN_PERSON',
  classificationId: 'c1',
  guests: [],
  typeVersion: 3,
  version: 7,
} satisfies MeetingResponse

const circulation: MeetingResponse = { ...meeting, kind: 'CIRCULATION', label: 'MCC circulation 3/2026' }

const outcomes: OutcomeChoice[] = [
  { kind: 'APPROVED', label: 'Sanctioned', resolution: true },
  { kind: 'REJECTED', label: 'Declined', resolution: true },
]

const NAMES: Record<string, string> = { u1: 'Abdul Kader', u2: 'Shirin Akter', u9: 'Nasrin Sultana' }
const names: Names = (id) => (id ? NAMES[id] : undefined)

const open = (extra: Partial<VoteResponse> = {}): VoteResponse => ({
  id: 'v1',
  meetingId: 'm1',
  itemId: 'i5',
  forumId: 'f1',
  kind: 'MEETING',
  form: 'MOTION',
  state: 'OPEN',
  motionText: 'That the credit line of BDT 50 crore be renewed for a year.',
  carriedOutcome: 'APPROVED',
  conditions: [],
  notCarried: 'REJECT',
  secret: false,
  preparedAt: '2026-11-18T03:30:00Z',
  openedAt: '2026-11-18T03:45:00Z',
  rule: { threshold: { kind: 'MAJORITY' }, base: 'VOTES_CAST', tie: 'CHAIR_CASTING', abstentionsInBase: false },
  me: { eligible: true, seatVoted: false, casting: false },
  progress: { voted: 2, of: 4, excluded: [] },
  warnings: [],
  version: 2,
  ...extra,
})

const STEP_UP = { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 }

interface Sent {
  path: string
  body: unknown
  key: string | null
  ifMatch: string | null
}

/** The backend: a ballot (or casting vote) asks for the step-up first when `stepUp`; `refuse` answers a problem instead. */
function backend({ stepUp = false, refuse }: { stepUp?: boolean; refuse?: object } = {}) {
  const sent: Sent[] = []
  let steppedUp = !stepUp
  const write = (path: string) =>
    http.post(`${API}/votes/v1/${path}`, async ({ request }) => {
      if (!steppedUp) return HttpResponse.json(STEP_UP, { status: 401 })
      sent.push({
        path,
        body: (await request.json()) as unknown,
        key: request.headers.get('Idempotency-Key'),
        ifMatch: request.headers.get('If-Match'),
      })
      if (refuse) return HttpResponse.json(refuse, { status: 409 })
      return HttpResponse.json(open(), { status: path === 'ballots' ? 201 : 200 })
    })
  server.use(
    sessionHandler(signedInSession()),
    csrfHandler(),
    http.get(`${API}/votes/v1`, () => HttpResponse.json(open())),
    http.get(`${API}/meetings/m1/votes`, () => HttpResponse.json({ votes: [] })),
    http.get(`${API}/me/votes`, () => HttpResponse.json({ items: [] })),
    write('ballots'),
    write('casting'),
    http.post(`${API}/auth/step-up`, () => {
      steppedUp = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return sent
}

/** The live meeting as a presenter's page has it (the strip's owner): only `presenter` matters to the card. */
const presenting: LiveAgenda = {
  meetingId: 'm1',
  timeZone: 'Asia/Dhaka',
  items: [],
  current: null,
  presenter: true,
  chairing: 'CHAIR',
  presidingRecused: false,
  movedHere: false,
  busy: false,
  stale: false,
  refusal: undefined,
  move: () => Promise.resolve(true),
  following: false,
  setFollowing: () => undefined,
  goToCurrent: () => undefined,
}

function show(vote: VoteResponse, m: MeetingResponse = meeting, live?: LiveAgenda) {
  return renderWithProviders(
    <ToastProvider>
      <StepUpProvider>
        <LiveAgendaContext.Provider value={live}>
          <MemberVote
            meeting={m}
            vote={vote}
            item="item 5"
            number="5"
            title="Credit line renewal for Meghna Agro"
            names={names}
            outcomes={outcomes}
          />
        </LiveAgendaContext.Provider>
      </StepUpProvider>
    </ToastProvider>,
  )
}

const card = () => screen.findByRole('region', { name: 'Vote on item 5' })

describe('A member’s vote card (Phase 5 E05 T9, board B3)', () => {
  it('pads every ballot to the same width, whatever the choice', () => {
    for (const choice of ['FOR', 'AGAINST', 'ABSTAIN'] as const) {
      const body = ballotBody(choice)
      expect(body.choice.length + body.pad.length).toBe(BALLOT_WIDTH)
      expect(JSON.stringify(body)).toHaveLength(JSON.stringify(ballotBody('FOR')).length)
    }
    expect(ballotBody('FOR').pad).toHaveLength(13)
    expect(ballotBody('AGAINST').pad).toHaveLength(9)
    expect(ballotBody('ABSTAIN').pad).toHaveLength(9)
  })

  it('asks with three plain, identical buttons, confirms, steps up and records the vote', async () => {
    const user = userEvent.setup()
    const sent = backend({ stepUp: true })
    const { container } = show(open())
    const region = await card()
    expect(region).toHaveTextContent('That the credit line of BDT 50 crore be renewed for a year.')
    expect(region).toHaveTextContent('How do you vote?')
    expect(region).toHaveTextContent('2 of 4 have voted')
    const group = within(region).getByRole('group', { name: 'Your vote' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['For', 'Against', 'Abstain'])
    // Plain and identical: colour belongs to results only.
    expect(new Set(buttons.map((b) => b.className)).size).toBe(1)
    await expectNoA11yViolations(container)

    await user.click(within(group).getByRole('button', { name: 'Vote For on item 5' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting For' })
    expect(dialog).toHaveTextContent('You cannot change your vote.')
    expect(dialog).toHaveTextContent('Item 5 — Credit line renewal for Meghna Agro.')
    await user.click(within(dialog).getByRole('button', { name: 'Vote For' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    expect(await screen.findByText('Your vote is recorded: For.')).toBeInTheDocument()
    // The button pressed is gone once the card shows the vote: focus is on the card, not the top of the page.
    await waitFor(() => {
      expect(region).toHaveFocus()
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ path: 'ballots', body: { choice: 'FOR', pad: 'x'.repeat(13) } })
    expect(sent[0]?.key).toBeTruthy()
  }, 30_000)

  it('asks the presenter to vote from their own device, and votes here on request', async () => {
    const user = userEvent.setup()
    backend()
    const { container } = show(open({ secret: true }), meeting, presenting)
    const region = await card()
    expect(region).toHaveTextContent('Vote from your own device')
    expect(within(region).queryByRole('group', { name: 'Your vote' })).not.toBeInTheDocument()
    expect(within(region).queryByRole('button', { name: /^Vote Against/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(region).getByRole('button', { name: 'Vote here' }))
    const group = within(region).getByRole('group', { name: 'Your vote' })
    expect(within(group).getByRole('button', { name: 'Vote For on item 5' })).toHaveFocus()
    expect(region).not.toHaveTextContent('Vote from your own device')
  }, 30_000)

  it('goes back without voting', async () => {
    const user = userEvent.setup()
    const sent = backend()
    show(open())
    const region = await card()
    await user.click(within(region).getByRole('button', { name: 'Vote Against on item 5' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting Against' })
    await user.click(within(dialog).getByRole('button', { name: 'Go back' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(sent).toHaveLength(0)
  }, 30_000)

  it('keeps the dialog open with the reason when the vote has closed meanwhile', async () => {
    const user = userEvent.setup()
    backend({ refuse: { type: 'urn:memo:problem:conflict', status: 409, reason: 'VOTE_NOT_OPEN' } })
    show(open())
    const region = await card()
    await user.click(within(region).getByRole('button', { name: 'Vote Abstain on item 5' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting Abstain' })
    await user.click(within(dialog).getByRole('button', { name: 'Vote Abstain' }))
    expect(await within(dialog).findByText('The vote has closed. Your vote was not recorded.')).toBeInTheDocument()
  }, 30_000)

  it('sends a secret ballot padded like any other and says only that it is recorded', async () => {
    const user = userEvent.setup()
    const sent = backend()
    const { container } = show(open({ secret: true }))
    const region = await card()
    expect(region).toHaveTextContent('Secret ballot')
    expect(region).toHaveTextContent(/your choice is sealed until the vote closes/)
    await expectNoA11yViolations(container)
    await user.click(within(region).getByRole('button', { name: 'Vote Against on item 5' }))
    // Neutral words in the title and on the button (the screen may be on show); the choice once, in the body.
    const dialog = await screen.findByRole('dialog', { name: 'Confirm your vote' })
    expect(dialog).toHaveTextContent('Your vote: Against.')
    expect(dialog.textContent.match(/Against/g)).toHaveLength(1)
    expect(within(dialog).queryByRole('button', { name: /Against/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cast vote' }))
    expect(await screen.findByText('Your vote is recorded.')).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ body: { choice: 'AGAINST', pad: 'x'.repeat(9) } })
  }, 30_000)

  it('shows the vote given, and never the choice of a secret one', async () => {
    backend()
    const { unmount } = show(
      open({
        me: {
          eligible: true,
          seatVoted: true,
          casting: false,
          ballot: { castAt: '2026-11-18T03:49:00Z', choice: 'FOR', how: 'IN_APP' },
        },
      }),
    )
    const region = await card()
    expect(region).toHaveTextContent('You voted For at 9:49 AM. You cannot change your vote.')
    expect(region).toHaveTextContent('The result shows here when the secretary closes the vote.')
    expect(within(region).queryByRole('group', { name: 'Your vote' })).not.toBeInTheDocument()
    unmount()

    show(
      open({
        secret: true,
        me: {
          eligible: true,
          seatVoted: true,
          casting: false,
          ballot: { castAt: '2026-11-18T03:49:00Z', how: 'IN_APP' },
        },
      }),
    )
    const secret = await card()
    expect(secret).toHaveTextContent('You voted at 9:49 AM.')
    expect(secret).toHaveTextContent('It is secret, so we cannot show it again.')
    expect(secret).not.toHaveTextContent(/You voted For/)
  })

  it('names the holder when an alternate voted for a seat, and the secretary when they recorded it', async () => {
    backend()
    const { unmount } = show(
      open({
        me: {
          eligible: true,
          seatVoted: true,
          casting: false,
          ballot: { castAt: '2026-11-18T03:49:00Z', choice: 'AGAINST', how: 'IN_APP', forUserId: 'u2' },
        },
      }),
    )
    expect(await card()).toHaveTextContent('You voted Against, for Shirin Akter, at 9:49 AM.')
    unmount()

    show(
      open({
        me: {
          eligible: true,
          seatVoted: true,
          casting: false,
          ballot: { castAt: '2026-11-18T03:50:00Z', choice: 'FOR', how: 'SHOW_OF_HANDS', recordedBy: 'u9' },
        },
      }),
    )
    expect(await card()).toHaveTextContent('Nasrin Sultana recorded your vote at 9:50 AM, by show of hands: For.')
  })

  it('says the seat has voted when someone else voted for it', async () => {
    backend()
    show(open({ me: { eligible: false, seatVoted: true, casting: false } }))
    expect(await card()).toHaveTextContent('The vote for your seat is recorded.')
  })

  it.each([
    ['NOT_VOTING', 'You stay for the discussion of this item, but you do not vote on it.'],
    ['STEPPED_OUT', 'You are recorded as out of the room for this item.'],
    ['NOT_PRESENT', 'You are not recorded as present.'],
    ['NON_VOTING_SEAT', 'Your seat on the committee does not vote.'],
    ['NO_SEAT', 'You attend this meeting without a seat on the committee.'],
    ['SEAT_TAKEN', 'they vote for their own seat'],
  ] as const)('explains why the member is not voting (%s)', async (reason, why) => {
    backend()
    show(open({ me: { eligible: false, reason, seatVoted: false, casting: false } }))
    const region = await card()
    expect(region).toHaveTextContent('You are not voting on this item.')
    expect(region).toHaveTextContent(why)
    expect(within(region).queryByRole('button')).not.toBeInTheDocument()
  })

  const tied = (casting: boolean) =>
    open({
      state: 'AWAITING_CASTING_VOTE',
      version: 3,
      me: { eligible: true, seatVoted: true, casting },
      tie: { votesFor: 2, votesAgainst: 2, votesAbstain: 0, base: 4, needed: 3, chairId: 'u1' },
    })

  it('asks the chair for the casting vote on a tie, through the step-up, with the version', async () => {
    const user = userEvent.setup()
    const sent = backend({ stepUp: true })
    const { container } = show(tied(true))
    const region = await card()
    expect(region).toHaveTextContent('The votes are equal: 2 for, 2 against.')
    await expectNoA11yViolations(container)
    const group = within(region).getByRole('group', { name: 'Your casting vote' })
    await user.click(within(group).getByRole('button', { name: 'Against the motion' }))
    const dialog = await screen.findByRole('dialog', { name: 'Your casting vote: against the motion' })
    await user.click(within(dialog).getByRole('button', { name: 'Give the casting vote' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText(/Your casting vote is recorded/)).toBeInTheDocument()
    await waitFor(() => {
      expect(region).toHaveFocus()
    })
    expect(sent[0]).toMatchObject({ path: 'casting', body: { choice: 'AGAINST' }, ifMatch: '"3"' })
  }, 30_000)

  it('tells the other members the chair gives the casting vote', async () => {
    backend()
    show(tied(false))
    const region = await card()
    expect(region).toHaveTextContent('Abdul Kader, the chair, gives a casting vote.')
    expect(within(region).queryByRole('button')).not.toBeInTheDocument()
  })

  it('names the vice-chair as the vice-chair when they give the casting vote', async () => {
    backend()
    const vote = tied(false)
    show({
      ...vote,
      tie: {
        votesFor: 2,
        votesAgainst: 2,
        votesAbstain: 0,
        base: 4,
        needed: 3,
        chairId: 'u2',
        chairRole: 'VICE_CHAIR',
      },
    })
    const region = await card()
    expect(region).toHaveTextContent('Shirin Akter, the vice-chair, gives a casting vote.')
    expect(region).not.toHaveTextContent('the chair,')
  })

  it('shows the result, in colour, and the decision it made', async () => {
    backend()
    const { container } = show(
      open({
        state: 'CLOSED',
        version: 3,
        me: { eligible: true, seatVoted: true, casting: false },
        result: {
          outcome: 'CARRIED',
          votesFor: 3,
          votesAgainst: 1,
          votesAbstain: 0,
          base: 4,
          needed: 3,
          eligible: 4,
          tie: false,
          closedAt: '2026-11-18T03:52:00Z',
          decisionId: 'd1',
        },
      }),
    )
    const region = await card()
    expect(region).toHaveTextContent('Carried')
    expect(region).toHaveTextContent(/Decision: Sanctioned\./)
    await expectNoA11yViolations(container)
  })

  it('says a cancelled vote was cancelled', async () => {
    backend()
    show(
      open({
        state: 'CANCELLED',
        cancelled: { kind: 'BY_OFFICER', reason: 'Wrong motion', at: '2026-11-18T03:50:00Z' },
      }),
    )
    expect(await card()).toHaveTextContent('The vote was cancelled; the secretary may open it again.')
  })
})

describe('A member’s vote on a circulation (Phase 5 E05 T9, board B4)', () => {
  it('asks in the form’s own words and records the vote on the item', async () => {
    const user = userEvent.setup()
    const sent = backend()
    const { container } = show(
      open({ kind: 'CIRCULATION', form: 'APPROVAL', deadlineAt: '2026-11-20T12:00:00Z' }),
      circulation,
    )
    expect(await screen.findByText('Do you approve?')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'Your vote' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Approve', 'Do not approve', 'Abstain'])
    await expectNoA11yViolations(container)
    await user.click(within(group).getByRole('button', { name: 'Vote Approve on item 5' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting Approve' })
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('Your vote on item 5 is recorded.')).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ body: { choice: 'FOR', pad: 'x'.repeat(13) } })
  }, 30_000)

  it('offers no abstention on written consent', async () => {
    backend()
    show(open({ kind: 'CIRCULATION', form: 'WRITTEN_CONSENT' }), circulation)
    expect(await screen.findByText('Do you consent?')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'Your vote' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['I consent', 'I do not consent'])
  })

  it('says the deadline passed when the server refuses a late vote', async () => {
    const user = userEvent.setup()
    backend({ refuse: { type: 'urn:memo:problem:conflict', status: 409, reason: 'WRONG_STATE' } })
    show(open({ kind: 'CIRCULATION', form: 'CIRCULAR_RESOLUTION' }), circulation)
    const group = await screen.findByRole('group', { name: 'Your vote' })
    await user.click(within(group).getByRole('button', { name: 'Vote For on item 5' }))
    const dialog = await screen.findByRole('dialog', { name: 'You are voting For' })
    await user.click(within(dialog).getByRole('button', { name: 'For' }))
    expect(await within(dialog).findByText('The deadline has passed. Your vote was not recorded.')).toBeInTheDocument()
  }, 30_000)
})

describe('the vote under an item on the agenda (board B3)', () => {
  const agendaItem = (over: Partial<MemberItemResponse> = {}): MemberItemResponse => ({
    id: 'i5',
    number: '5',
    title: 'Credit line renewal for Meghna Agro',
    kind: 'SUBMISSION',
    access: 'FULL',
    late: 'NONE',
    purpose: 'DECISION',
    changes: [],
    papers: [],
    presenters: [],
    subItems: [],
    ...over,
  })

  function onAgenda(vote: VoteResponse, item: MemberItemResponse = agendaItem(), current = true) {
    backend()
    server.use(
      http.get(`${API}/votes/v1`, () => HttpResponse.json(vote)),
      http.get(`${API}/meetings/m1/votes`, () =>
        HttpResponse.json({ votes: [{ id: 'v1', itemId: 'i5', state: vote.state, version: vote.version }] }),
      ),
      http.get(`${API}/forums/f1/members`, () => HttpResponse.json([])),
      http.get(`${API}/forums/f1/policy`, () => HttpResponse.json({ version: 3, outcomes }, { status: 200 })),
    )
    return renderWithProviders(
      <ToastProvider>
        <StepUpProvider>
          <VotesProvider meeting={meeting} current={current}>
            <p>Agenda</p>
            <ItemVote item={item} />
          </VotesProvider>
        </StepUpProvider>
      </ToastProvider>,
    )
  }

  it('says a vote will be taken while it is prepared', async () => {
    onAgenda(open({ state: 'PREPARED', version: 1 }))
    expect(await screen.findByText('A vote will be taken on this item.')).toBeInTheDocument()
  })

  it('shows the card once it is open', async () => {
    onAgenda(open())
    const region = await card()
    expect(within(region).getByRole('group', { name: 'Your vote' })).toBeInTheDocument()
  })

  it('shows no vote on an older revision of the agenda or a preview', async () => {
    onAgenda(open(), agendaItem(), false)
    expect(await screen.findByText('Agenda')).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(screen.queryByRole('region', { name: 'Vote on item 5' })).not.toBeInTheDocument()
  })

  it('shows nothing to a member who declared an interest: the item says why', async () => {
    onAgenda(open(), agendaItem({ recused: true }))
    expect(await screen.findByText('Agenda')).toBeInTheDocument()
    // Give the votes their time to load: still no card.
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(screen.queryByRole('region', { name: 'Vote on item 5' })).not.toBeInTheDocument()
    expect(screen.queryByText('A vote will be taken on this item.')).not.toBeInTheDocument()
  })
})
