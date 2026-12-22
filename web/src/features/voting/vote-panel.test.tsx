import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveQuorumResponse, MeetingResponse, VoteResponse } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import type { OutcomeChoice, PanelItem } from '@/features/decisions/shared'
import { partsForPath } from '@/i18n/catalogue-parts'
import { API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { namesFrom } from './data'
import { VotePanel } from './VotePanel'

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
  canManage: true,
  relation: 'OFFICER',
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

const item: PanelItem = {
  id: 'i5',
  number: '5',
  title: 'Credit line renewal for Meghna Agro',
  purpose: 'DECISION',
  kind: 'SUBMISSION',
  resolutionSought: 'That the credit line be renewed.',
  sectionId: 's1',
  consent: false,
  lifted: false,
  recused: false,
} as PanelItem

const outcomes: OutcomeChoice[] = [
  { kind: 'APPROVED', label: 'Sanctioned', resolution: true },
  { kind: 'APPROVED_WITH_CONDITIONS', label: 'Sanctioned with conditions', resolution: true },
  { kind: 'REJECTED', label: 'Declined', resolution: true },
  { kind: 'NOTED', label: 'Noted', resolution: false },
]

const seat = (userId: string, name: string, extra: Partial<NonNullable<LiveQuorumResponse['seats']>[number]> = {}) => ({
  memberId: `mem-${userId}`,
  holder: { userId, name },
  filledBy: { userId, name },
  role: 'MEMBER' as const,
  byAlternate: false,
  notVoting: false,
  recused: false,
  remote: false,
  steppedOut: false,
  voting: true,
  ...extra,
})

const quorum: LiveQuorumResponse = {
  itemId: 'i5',
  basis: 5,
  needed: 3,
  present: 4,
  quorate: true,
  unmet: [],
  seats: [
    seat('u1', 'Abdul Kader', { role: 'CHAIR' }),
    seat('u2', 'Shirin Akter'),
    seat('u3', 'Farhana Rahman'),
    seat('u4', 'Rafiq Chowdhury'),
    seat('u5', 'Mahmud Karim', { recused: true }),
  ],
}

const base: VoteResponse = {
  id: 'v1',
  meetingId: 'm1',
  itemId: 'i5',
  forumId: 'f1',
  kind: 'MEETING',
  form: 'MOTION',
  state: 'PREPARED',
  motionText: 'That the credit line of BDT 50 crore be renewed for a year.',
  carriedOutcome: 'APPROVED',
  conditions: [],
  notCarried: 'REJECT',
  secret: false,
  preparedAt: '2026-11-18T03:30:00Z',
  me: { eligible: false, reason: 'NO_SEAT', seatVoted: false, casting: false },
  progress: { voted: 0, of: 4, excluded: [{ userId: 'u5', reason: 'RECUSED' }] },
  warnings: [],
  version: 1,
}

const RULE = {
  threshold: { kind: 'MAJORITY' },
  base: 'VOTES_CAST',
  tie: 'CHAIR_CASTING',
  abstentionsInBase: false,
} as const

const open = (extra: Partial<VoteResponse> = {}): VoteResponse => ({
  ...base,
  state: 'OPEN',
  version: 2,
  rule: RULE,
  openedAt: '2026-11-18T03:45:00Z',
  progress: {
    voted: 2,
    of: 4,
    voters: [
      { userId: 'u1', voted: true, castAt: '2026-11-18T03:46:00Z' },
      { userId: 'u2', voted: true, castAt: '2026-11-18T03:47:00Z' },
      { userId: 'u3', voted: false },
      { userId: 'u4', voted: false },
    ],
    excluded: [{ userId: 'u5', reason: 'RECUSED' }],
  },
  ...extra,
})

interface Sent {
  path: string
  body: unknown
  ifMatch: string | null
  key: string | null
}

function setup(
  vote: VoteResponse | undefined,
  after?: VoteResponse,
  quorumOverride: 'NEVER' | 'WITH_REASON' = 'NEVER',
) {
  const sent: Sent[] = []
  let current = vote
  const record = async (request: Request) => {
    const text = await request.text()
    sent.push({
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: text ? (JSON.parse(text) as unknown) : null,
      ifMatch: request.headers.get('If-Match'),
      key: request.headers.get('Idempotency-Key'),
    })
  }
  const answer = () => {
    if (after) current = after
    return HttpResponse.json(current ?? after)
  }
  server.use(
    sessionHandler(signedInSession()),
    csrfHandler(),
    http.get(`${API}/votes/:voteId`, () => HttpResponse.json(current)),
    http.get(`${API}/meetings/m1/votes`, () => HttpResponse.json({ votes: [] })),
    http.get(`${API}/meetings/m1/decisions`, () => HttpResponse.json({ decisions: [] })),
    http.get(`${API}/me/votes`, () => HttpResponse.json({ items: [] })),
    ...(['open', 'close', 'cancel', 'ballots/on-behalf'] as const).map((action) =>
      http.post(`${API}/votes/:voteId/${action}`, async ({ request }) => {
        await record(request)
        return answer()
      }),
    ),
    http.post(`${API}/meetings/m1/items/i5/votes`, async ({ request }) => {
      await record(request)
      return HttpResponse.json(after ?? base, { status: 201 })
    }),
  )
  const result = renderWithProviders(
    <ToastProvider>
      <StepUpProvider>
        <VotePanel
          meeting={meeting}
          item={item}
          voteId={vote?.id}
          quorum={quorum}
          outcomes={outcomes}
          quorumOverride={quorumOverride}
          names={namesFrom(quorum, undefined)}
          decided={vote?.result?.decisionId != null}
          decisionLabel={vote?.result?.decisionId ? 'Sanctioned' : undefined}
        />
      </StepUpProvider>
    </ToastProvider>,
  )
  return { ...result, sent }
}

const panel = () => screen.findByRole('region', { name: 'Vote on item 5' })

afterEach(() => {
  vi.useRealTimers()
})

describe('The vote panel (Phase 5 E05 T8, board B2)', () => {
  it('loads its words with the meeting page', () => {
    expect(partsForPath('/meetings/m1')).toEqual(expect.arrayContaining(['voting', 'votingRule']))
    expect(partsForPath('/admin/committee-types/t1')).toEqual(expect.arrayContaining(['votingPolicy', 'votingRule']))
  })

  it('offers "Prepare a vote" on an item without one, and prepares the motion', async () => {
    const user = userEvent.setup()
    const { sent, container } = setup(undefined, base)
    const region = await panel()
    expect(region).toHaveTextContent(/No vote on this item yet/)
    await expectNoA11yViolations(container)
    await user.click(within(region).getByRole('button', { name: 'Prepare a vote' }))
    const dialog = await screen.findByRole('dialog', { name: /^Prepare a vote — item 5/ })
    // The motion starts from the item's "resolution sought"; who may vote comes from the item's quorum.
    expect(within(dialog).getByRole('textbox', { name: /The motion/ })).toHaveValue('That the credit line be renewed.')
    expect(dialog).toHaveTextContent(/Mahmud Karim/)
    await user.click(within(dialog).getByRole('combobox', { name: /If carried/ }))
    await user.click(await screen.findByRole('option', { name: 'Sanctioned' }))
    await user.click(within(dialog).getByRole('button', { name: 'Prepare the vote' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({
      path: '/meetings/m1/items/i5/votes',
      body: { motionText: 'That the credit line be renewed.', carriedOutcome: 'APPROVED', secret: false },
    })
    expect(sent[0]?.key).toBeTruthy()
  }, 30_000)

  it('shows a prepared vote with its motion and who may vote, and opens it with the version', async () => {
    const user = userEvent.setup()
    const { sent, container } = setup(base, open())
    const region = await panel()
    expect(region).toHaveTextContent('Prepared')
    expect(region).toHaveTextContent('That the credit line of BDT 50 crore be renewed for a year.')
    expect(region).toHaveTextContent('If carried: Sanctioned')
    expect(region).toHaveTextContent('If not carried: Declined')
    expect(region).toHaveTextContent('4 may vote now.')
    expect(region).toHaveTextContent('Not voting: Mahmud Karim (declared an interest).')
    await expectNoA11yViolations(container)
    // The vote buttons are the members'; the secretary has Open, Edit and a quiet Cancel.
    expect(within(region).getByRole('button', { name: 'Edit the motion' })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Cancel the vote' })).toBeInTheDocument()
    await user.click(within(region).getByRole('button', { name: 'Open the vote' }))
    expect(await screen.findByText('The vote is open. Members can vote now.')).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ path: '/votes/v1/open', ifMatch: '"1"' })
    // Open the vote is gone once the vote is open: focus is on the panel, not the top of the page.
    await waitFor(() => {
      expect(region).toHaveFocus()
    })
  }, 30_000)

  it('tracks an open vote: who has voted and who has not, never how', async () => {
    const { container } = setup(open())
    const region = await panel()
    expect(await within(region).findByText('2 of 4 have voted')).toBeInTheDocument()
    expect(within(region).getByRole('progressbar', { name: 'Voted' })).toHaveAttribute('aria-valuenow', '2')
    expect(region).toHaveTextContent('Voted (2)')
    expect(region).toHaveTextContent('Waiting (2)')
    expect(region).toHaveTextContent('Abdul Kader')
    expect(region).toHaveTextContent('Rafiq Chowdhury')
    expect(region).toHaveTextContent('You see who has voted, never how.')
    expect(within(region).getByRole('button', { name: 'Close the vote' })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Record a vote for someone' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 30_000)

  it('gives a secret ballot no vote for someone else, and says so', async () => {
    setup(open({ secret: true }))
    const region = await panel()
    expect(await within(region).findByText('2 of 4 have voted')).toBeInTheDocument()
    expect(within(region).getAllByText('Secret ballot').length).toBeGreaterThan(0)
    expect(within(region).queryByRole('button', { name: 'Record a vote for someone' })).toBeNull()
  }, 30_000)

  it('records a vote for someone who voted by show of hands', async () => {
    const user = userEvent.setup()
    const { sent } = setup(open())
    const region = await panel()
    await user.click(await within(region).findByRole('button', { name: 'Record a vote for someone' }))
    const dialog = await screen.findByRole('dialog', { name: /^Record a vote for someone — item 5/ })
    await user.click(within(dialog).getByRole('combobox', { name: /Member/ }))
    await user.click(await screen.findByRole('option', { name: 'Rafiq Chowdhury' }))
    await user.click(within(dialog).getByRole('radio', { name: 'Against' }))
    await user.click(within(dialog).getByRole('radio', { name: 'By show of hands' }))
    await user.click(within(dialog).getByRole('button', { name: 'Record the vote' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({
      path: '/votes/v1/ballots/on-behalf',
      body: { userId: 'u4', choice: 'AGAINST', how: 'SHOW_OF_HANDS' },
    })
  }, 30_000)

  it('closes the vote, naming those who have not voted', async () => {
    const user = userEvent.setup()
    const closed = open({
      state: 'CLOSED',
      version: 3,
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
    })
    const { sent } = setup(open(), closed)
    const region = await panel()
    await user.click(await within(region).findByRole('button', { name: 'Close the vote' }))
    const dialog = await screen.findByRole('dialog', { name: 'Close the vote on item 5?' })
    expect(dialog).toHaveTextContent(/Farhana Rahman/)
    await user.click(within(dialog).getByRole('button', { name: 'Close the vote' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({ path: '/votes/v1/close', ifMatch: '"2"' })
    await waitFor(() => {
      expect(region).toHaveFocus()
    })
  }, 30_000)

  it('asks for a reason when the server finds the item not quorate, though the quorum read said it was', async () => {
    const user = userEvent.setup()
    const { sent } = setup(open(), undefined, 'WITH_REASON')
    let refused = false
    server.use(
      http.post(`${API}/votes/:voteId/close`, async ({ request }) => {
        const body = (await request.json()) as { overrideReason?: string }
        sent.push({ path: '/votes/v1/close', body, ifMatch: request.headers.get('If-Match'), key: null })
        if (!body.overrideReason) {
          refused = true
          return HttpResponse.json(
            { type: 'urn:memo:problem:unprocessable', status: 422, reason: 'NOT_QUORATE' },
            { status: 422 },
          )
        }
        return HttpResponse.json(open({ state: 'CLOSED', version: 3 }))
      }),
    )
    const region = await panel()
    await user.click(await within(region).findByRole('button', { name: 'Close the vote' }))
    const dialog = await screen.findByRole('dialog', { name: 'Close the vote on item 5?' })
    expect(within(dialog).queryByRole('textbox', { name: /Reason/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close the vote' }))
    // The field the refusal asks for is there now.
    const reason = await within(dialog).findByRole('textbox', { name: /Reason/ })
    expect(refused).toBe(true)
    await user.type(reason, 'Urgent: the facility expires on 15 December.')
    await user.click(within(dialog).getByRole('button', { name: 'Close the vote' }))
    await waitFor(() => {
      expect(sent.at(-1)?.body).toEqual({ overrideReason: 'Urgent: the facility expires on 15 December.' })
    })
  }, 30_000)

  it('says the rules allow no decision without a quorum when the server finds the item not quorate', async () => {
    const user = userEvent.setup()
    setup(open())
    server.use(
      http.post(`${API}/votes/:voteId/close`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:unprocessable', status: 422, reason: 'NOT_QUORATE' },
          { status: 422 },
        ),
      ),
    )
    const region = await panel()
    await user.click(await within(region).findByRole('button', { name: 'Close the vote' }))
    const dialog = await screen.findByRole('dialog', { name: 'Close the vote on item 5?' })
    await user.click(within(dialog).getByRole('button', { name: 'Close the vote' }))
    expect(await within(dialog).findAllByText(/do not allow a decision without a quorum/)).not.toHaveLength(0)
    expect(within(dialog).queryByRole('textbox', { name: /Reason/ })).not.toBeInTheDocument()
  }, 30_000)

  it('cancels a vote only with a reason', async () => {
    const user = userEvent.setup()
    const { sent } = setup(open(), open({ state: 'CANCELLED', version: 3 }))
    const region = await panel()
    await user.click(await within(region).findByRole('button', { name: 'Cancel the vote' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel the vote on item 5?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the vote' }))
    expect(sent).toHaveLength(0)
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'The conditions were wrong.')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the vote' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({ path: '/votes/v1/cancel', body: { reason: 'The conditions were wrong.' } })
    await waitFor(() => {
      expect(region).toHaveFocus()
    })
  }, 30_000)

  it('waits for the chair on a tie', async () => {
    const { container } = setup(
      open({
        state: 'AWAITING_CASTING_VOTE',
        tie: { votesFor: 2, votesAgainst: 2, votesAbstain: 0, base: 4, needed: 3, chairId: 'u1' },
      }),
    )
    const region = await panel()
    expect(await within(region).findByText('The votes are equal: 2 for, 2 against, 0 abstained.')).toBeInTheDocument()
    expect(region).toHaveTextContent('Abdul Kader, the chair, gives a casting vote, For or Against.')
    expect(region).toHaveTextContent('Waiting for the chair')
    await expectNoA11yViolations(container)
  }, 30_000)

  it('names the vice-chair presiding on a tie as the vice-chair', async () => {
    setup(
      open({
        state: 'AWAITING_CASTING_VOTE',
        tie: {
          votesFor: 2,
          votesAgainst: 2,
          votesAbstain: 0,
          base: 4,
          needed: 3,
          chairId: 'u2',
          chairRole: 'VICE_CHAIR',
        },
      }),
    )
    const region = await panel()
    expect(
      await within(region).findByText(/Shirin Akter, the vice-chair, gives a casting vote, For or Against./),
    ).toBeInTheDocument()
  }, 30_000)

  it('shows the result and the decision it recorded', async () => {
    const { container } = setup(
      open({
        state: 'CLOSED',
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
          ballots: [
            { userId: 'u1', choice: 'FOR' },
            { userId: 'u2', choice: 'AGAINST' },
            { userId: 'u3', choice: 'FOR' },
            { userId: 'u4', choice: 'FOR' },
          ],
        },
      }),
    )
    const region = await panel()
    expect(await within(region).findByText('Carried: 3 for, 1 against, 0 abstained.')).toBeInTheDocument()
    expect(region).toHaveTextContent('Against: Shirin Akter')
    expect(region).toHaveTextContent('Recorded as the decision: Sanctioned.')
    await expectNoA11yViolations(container)
  }, 30_000)

  it('says when a vote decided nothing, and offers another', async () => {
    setup(
      open({
        state: 'CLOSED',
        notCarried: 'NO_DECISION',
        result: {
          outcome: 'NOT_CARRIED',
          votesFor: 1,
          votesAgainst: 2,
          votesAbstain: 1,
          base: 3,
          needed: 2,
          eligible: 4,
          tie: false,
          closedAt: '2026-11-18T03:52:00Z',
        },
      }),
    )
    const region = await panel()
    expect(await within(region).findByText('Not carried: 1 for, 2 against, 1 abstained.')).toBeInTheDocument()
    expect(region).toHaveTextContent('No decision is recorded.')
    expect(within(region).getByRole('button', { name: 'Prepare another vote' })).toBeInTheDocument()
  }, 30_000)

  it('says why a vote was cancelled by a declaration', async () => {
    const { container } = setup(
      open({
        state: 'CANCELLED',
        cancelled: { kind: 'VOTER_DECLARED', at: '2026-11-18T03:51:00Z', declarant: 'u2' },
      }),
    )
    const region = await panel()
    expect(await within(region).findByText(/Shirin Akter declared an interest after voting/)).toBeInTheDocument()
    expect(region).toHaveTextContent('Open the vote again')
    expect(within(region).getByRole('button', { name: 'Prepare another vote' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 30_000)
})
