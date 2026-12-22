import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { VotingPreviewRequest } from '@/api/generated/types.gen'
import { API_ORIGIN, csrfHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import type { Voting } from './settings'
import { votingRequest } from './settings'
import { VotingTab } from './VotingTab'

const API = `${API_ORIGIN}/api/v1`

/** The defaults of ADR-0076: a majority of the votes cast in meetings, of the eligible in office between them. */
const DEFAULTS: Voting = {
  meeting: { threshold: { kind: 'MAJORITY' }, base: 'VOTES_CAST', tie: 'NOT_CARRIED', abstentionsInBase: false },
  circular: {
    threshold: { kind: 'MAJORITY' },
    base: 'ELIGIBLE_IN_OFFICE',
    tie: 'NOT_CARRIED',
    abstentionsInBase: false,
  },
  quorumOfVotes: { minimum: 1, threshold: { kind: 'MAJORITY' } },
  circularResolutions: true,
  approvals: true,
  writtenConsent: false,
  deadlineDays: 7,
  maxDeadlineDays: 30,
  reminderHours: 24,
  stepUpToVote: true,
  onBehalf: true,
  secretBallot: 'NEVER',
}

function Editor({ initial, editable, errors }: { initial: Voting; editable: boolean; errors: Record<string, string> }) {
  const [voting, setVoting] = useState(initial)
  return (
    <>
      <VotingTab voting={voting} {...(editable ? { onChange: setVoting } : {})} errors={errors} />
      <output data-testid="request">{JSON.stringify(votingRequest(voting))}</output>
    </>
  )
}

function setup({
  editable = true,
  errors = {},
  slowFor,
}: {
  editable?: boolean
  errors?: Record<string, string>
  /** The answer to a sample with this many For comes back late (after a newer sample's). */
  slowFor?: number
} = {}) {
  const asked: VotingPreviewRequest[] = []
  server.use(
    csrfHandler(),
    http.post(`${API}/forums/voting-preview`, async ({ request }) => {
      const body = (await request.json()) as VotingPreviewRequest
      asked.push(body)
      if (body.tally.votesFor === slowFor) await new Promise((resolve) => setTimeout(resolve, 1_200))
      const cast = body.tally.votesFor + body.tally.votesAgainst
      return HttpResponse.json({
        outcome: body.tally.votesFor * 2 > cast ? 'CARRIED' : 'NOT_CARRIED',
        carried: body.tally.votesFor * 2 > cast,
        base: cast,
        needed: Math.floor(cast / 2) + 1,
        tie: body.tally.votesFor === body.tally.votesAgainst,
        reasons: [],
      })
    }),
  )
  const result = renderWithProviders(<Editor initial={DEFAULTS} editable={editable} errors={errors} />)
  const request = () => JSON.parse(screen.getByTestId('request').textContent) as ReturnType<typeof votingRequest>
  return { ...result, asked, request }
}

describe('the committee type’s Voting tab (Phase 5 E05 T8, board B1)', () => {
  it('lays out the four parts, each rule in words, and tries a sample vote on the server', async () => {
    const { container, asked } = setup()
    for (const name of ['In meetings', 'Between meetings', 'Written consent', 'Secret ballot']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
    expect(
      screen.getByText(
        'Carried when more than half of the votes cast are For; abstentions are not counted. A tie is not carried.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /^Carried when more than half of the eligible members in office vote For\. More than half of them must respond, and never fewer than 1/,
      ),
    ).toBeInTheDocument()
    const tryIt = screen.getByRole('complementary', { name: 'Try it' })
    expect(await within(tryIt).findByText('Carried. 4 for; 4 of 6 votes cast needed.')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ eligible: 7, tally: { votesFor: 4, votesAgainst: 2, votesAbstain: 1 } })
    await expectNoA11yViolations(container)
  }, 30_000)

  it('shows the answer to the sample on screen, not a slower answer to an older one', async () => {
    const user = userEvent.setup()
    const { asked } = setup({ slowFor: 4 })
    const tryIt = screen.getByRole('complementary', { name: 'Try it' })
    // The first sample (4 for) is asked; its answer is late. Meanwhile the sample becomes 1 for.
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    const forVotes = within(tryIt).getByRole('spinbutton', { name: 'For' })
    await user.clear(forVotes)
    await user.type(forVotes, '1')
    expect(await within(tryIt).findByText(/^Not carried/)).toBeInTheDocument()
    // The late answer to 4 for arrives and is dropped.
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    expect(within(tryIt).queryByText(/^Carried/)).not.toBeInTheDocument()
    expect(within(tryIt).getByText(/^Not carried/)).toBeInTheDocument()
  }, 30_000)

  it('changes the meeting rule, the tie and the circulations’ numbers, and the words follow', async () => {
    const user = userEvent.setup()
    const { request } = setup()
    const meetings = screen.getByRole('region', { name: 'In meetings' })
    await user.click(within(meetings).getByRole('combobox', { name: 'Threshold' }))
    await user.click(await screen.findByRole('option', { name: 'Two thirds' }))
    await user.click(within(meetings).getByRole('radio', { name: 'The chair has a casting vote' }))
    expect(
      within(meetings).getByText(
        'Carried when at least two thirds of the votes cast are For; abstentions are not counted. On a tie, the chair gives a casting vote.',
      ),
    ).toBeInTheDocument()
    const between = screen.getByRole('region', { name: 'Between meetings' })
    const days = within(between).getByRole('spinbutton', { name: 'Days unless changed' })
    await user.clear(days)
    await user.type(days, '5')
    await user.click(within(between).getByRole('checkbox', { name: 'Approvals between meetings allowed' }))
    await user.click(screen.getByRole('checkbox', { name: 'Written consent allowed' }))
    await user.click(screen.getByRole('radio', { name: 'Allowed' }))
    await waitFor(() => {
      expect(request()).toMatchObject({
        meeting: { threshold: { kind: 'TWO_THIRDS' }, tie: 'CHAIR_CASTING' },
        deadlineDays: 5,
        approvals: false,
        writtenConsent: true,
        secretBallot: 'ALLOWED',
      })
    })
    // An emptied number goes as -1, so the server names the field.
    await user.clear(days)
    expect(request().deadlineDays).toBe(-1)
  }, 30_000)

  it('asks for a fraction’s two numbers, and shows the server’s problem under the row', async () => {
    const user = userEvent.setup()
    setup({ errors: { 'voting/circular/threshold': 'A fraction from 1/10 to 1/1.' } })
    const between = screen.getByRole('region', { name: 'Between meetings' })
    await user.click(within(between).getByRole('combobox', { name: 'Threshold' }))
    await user.click(await screen.findByRole('option', { name: 'A fraction' }))
    expect(within(between).getByRole('spinbutton', { name: 'Numerator' })).toHaveValue(2)
    expect(within(between).getByRole('spinbutton', { name: 'Denominator' })).toHaveValue(3)
    expect(within(between).getByText('A fraction from 1/10 to 1/1.')).toBeInTheDocument()
  }, 30_000)

  it('is read-only unless the version is a draft', async () => {
    const { container } = setup({ editable: false })
    expect(screen.getByRole('checkbox', { name: 'Written consent allowed' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('spinbutton', { name: 'Days unless changed' })).toBeDisabled()
    await expectNoA11yViolations(container)
  }, 30_000)
})
