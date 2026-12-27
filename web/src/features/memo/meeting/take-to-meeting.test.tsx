import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  MemoMeetingAnswerRequest,
  MeetingSummaryResponse,
  MemoMeetingResponse,
  MemoMeetingsResponse,
  MemoView,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  memoMeetingsHandler,
  myMeetingsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** Take a memo to a meeting, the question about its readers, and the memo afterwards (ADR-0086; boards 1, 3 and 6). */

const API = `${API_ORIGIN}/api/v1`

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'GM/2026/0118',
  subject: 'Move the Dhaka office to the Banani building',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: { id: 'u2', name: 'Rahim Uddin' },
  route: [],
  round: 1,
  holders: [{ id: 'u3', name: 'Nasrin Akter' }],
  readingAs: 'SHARED',
  sendBackTargets: [],
  allowedActions: [],
  createdAt: '2026-12-22T08:00:00Z',
  updatedAt: '2026-12-22T08:00:00Z',
  version: 2,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
}

/** A meeting without a committee in 2099, so that it is always still to come. */
const mine = (id: string, title: string, more: Partial<MeetingSummaryResponse> = {}): MeetingSummaryResponse => ({
  id,
  title,
  kind: 'ORDINARY',
  mode: 'IN_PERSON',
  relation: 'ORGANISER',
  status: 'SCHEDULED',
  startsAt: '2099-01-05T05:00:00Z',
  endsAt: '2099-01-05T06:00:00Z',
  localStartsAt: '2099-01-05T11:00:00',
  localEndsAt: '2099-01-05T12:00:00',
  timeZone: 'Asia/Dhaka',
  ...more,
})

const none: MemoMeetingsResponse = { meetings: [], papers: 3, requests: [] }

const onMeeting: MemoMeetingResponse = {
  itemId: 'i1',
  meetingId: 'x1',
  title: 'Branch systems planning',
  status: 'SCHEDULED',
  startsAt: '2099-01-05T05:00:00Z',
  timeZone: 'Asia/Dhaka',
  number: '2',
}

function page(view: MemoView, on: MemoMeetingsResponse, meetings: MeetingSummaryResponse[] = []) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    memoMeetingsHandler(on),
    myMeetingsHandler(meetings),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
  )
  return renderRoute('/memos/m1')
}

const refused = (reason: string) =>
  HttpResponse.json(
    { title: 'Refused', status: 409, reason },
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  )

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Take to a meeting' }, { timeout: 10_000 }))
  return screen.findByRole('dialog', { name: 'Take this memo to a meeting' })
}

describe('Take this memo to a meeting (board 1)', { timeout: 20_000 }, () => {
  it('puts it on the agenda of a meeting the reader organises, and says a refusal in words', async () => {
    const user = userEvent.setup()
    const sent: { body: unknown; key: string | null }[] = []
    page(memo, { ...none, meetings: [onMeeting] }, [
      mine('x1', 'Branch systems planning'),
      mine('x2', 'Office move'),
      mine('x3', 'Lunch talk', { relation: 'INVITED' }),
      mine('x4', 'Credit committee', { relation: 'OFFICER', forumId: 'f1' }),
    ])
    server.use(
      http.post(`${API}/memos/m1/meetings`, async ({ request }) => {
        sent.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') })
        return sent.length === 1
          ? refused('ALREADY_THERE')
          : HttpResponse.json<MemoMeetingsResponse>(none, { status: 201 })
      }),
    )
    const dialog = await openDialog(user)
    expect(within(dialog).getByRole('radio', { name: 'A meeting you organise' })).toBeChecked()
    expect(dialog).toHaveTextContent('People at the meeting can read the memo’s 3 papers, not its notes or history.')
    // Not the meeting it is on already, nor one the reader does not run.
    await user.click(within(dialog).getByRole('combobox', { name: 'Meeting' }))
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.click(screen.getByRole('option', { name: /^Office move/ }))
    await expectNoA11yViolations(dialog)

    await user.click(within(dialog).getByRole('button', { name: 'Add to the agenda' }))
    expect(
      await within(dialog).findByText('This memo is already on that agenda. Choose another meeting.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Add to the agenda' }))
    expect(await screen.findByText('It is on the agenda of Office move.')).toBeInTheDocument()
    expect(sent.map((s) => s.body)).toEqual([{ meetingId: 'x2' }, { meetingId: 'x2' }])
    expect(sent[0]?.key).toMatch(/-x2$/)
    expect(sent[1]?.key).toBe(sent[0]?.key)
  })

  it('opens Schedule a meeting with the memo when the reader has no meeting coming up', async () => {
    const user = userEvent.setup()
    const { router } = page(memo, none)
    const dialog = await openDialog(user)
    expect(within(dialog).getByRole('radio', { name: 'A meeting you organise' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(within(dialog).getByRole('radio', { name: 'A new meeting' })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    await waitFor(() => {
      expect(router.state.location.href).toBe('/meetings/new?memo=m1')
    })
  })

  it.each(['WITHDRAWN', 'CANCELLED'] as const)('is not offered on a memo that is %s', async (status) => {
    page({ ...memo, status }, none)
    await screen.findByRole('heading', { level: 1, name: memo.subject }, { timeout: 10_000 })
    expect(screen.queryByRole('button', { name: 'Take to a meeting' })).not.toBeInTheDocument()
  })
})

describe('Shall they see this memo? (board 3)', { timeout: 20_000 }, () => {
  const asked: MemoMeetingsResponse = {
    ...none,
    requests: [
      {
        itemId: 'i1',
        organiser: { id: 'u5', name: 'Farhana Rahman' },
        startsAt: '2027-01-04T05:00:00Z',
        timeZone: 'Asia/Dhaka',
        people: [
          { id: 'u8', name: 'Imran Hossain' },
          { id: 'u9', name: 'Tanvir Ahmed' },
        ],
        papers: 3,
      },
    ],
  }

  it.each([
    ['Allow', true, 'They can read its papers at the meeting.'],
    ['Don’t allow', false, 'It stays closed to them.'],
  ] as const)('answers %s for the people named, once', async (label, allow, said) => {
    const user = userEvent.setup()
    const sent: MemoMeetingAnswerRequest[] = []
    page(memo, asked)
    server.use(
      http.post(`${API}/memos/m1/meetings/i1/answer`, async ({ request }) => {
        sent.push((await request.json()) as MemoMeetingAnswerRequest)
        return HttpResponse.json<MemoMeetingsResponse>(none)
      }),
    )
    const card = await screen.findByRole('region', { name: 'Shall they see this memo?' }, { timeout: 10_000 })
    expect(card).toHaveTextContent('Farhana Rahman wants to discuss it at a meeting on 4 Jan 2027.')
    expect(card).toHaveTextContent('2 people there can’t read it today:')
    expect(card).toHaveTextContent('They would read its 3 papers, not its notes or history.')
    await expectNoA11yViolations(card)
    await user.click(within(card).getByRole('button', { name: label }))
    expect(await screen.findByText(said)).toBeInTheDocument()
    expect(sent).toEqual([{ allow, people: ['u8', 'u9'] }])
    expect(screen.queryByText('Shall they see this memo?')).not.toBeInTheDocument()
  })

  it('takes the question away when someone else has answered', async () => {
    const user = userEvent.setup()
    page(memo, asked)
    const card = await screen.findByRole('region', { name: 'Shall they see this memo?' }, { timeout: 10_000 })
    server.use(
      memoMeetingsHandler(none),
      http.post(`${API}/memos/m1/meetings/i1/answer`, () => refused('ALREADY_ANSWERED')),
    )
    await user.click(within(card).getByRole('button', { name: 'Allow' }))
    expect(await screen.findByText('Someone has already answered.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Shall they see this memo?')).not.toBeInTheDocument()
    })
  })
})

describe('the memo and its meetings (board 6)', { timeout: 20_000 }, () => {
  const card = () => screen.findByRole('region', { name: 'Meetings' }, { timeout: 10_000 })

  it('names the meeting before it is held, and where the memo is on its agenda', async () => {
    page(memo, { ...none, meetings: [onMeeting] })
    expect(await card()).toHaveTextContent('on the agenda as item 2')
    expect(within(await card()).getByRole('link', { name: 'Open the meeting' })).toHaveAttribute('href', '/meetings/x1')
  })

  it('tells a reader who was not there what was agreed, and that it is no approval', async () => {
    page(memo, { ...none, meetings: [{ ...onMeeting, meetingId: null, status: 'HELD', agreed: 'Move in March.' }] })
    const shown = await card()
    expect(shown).toHaveTextContent('Discussed at Branch systems planning')
    expect(shown).toHaveTextContent('Move in March.')
    expect(shown).toHaveTextContent('This is not an approval. The memo is still waiting for Nasrin Akter.')
    expect(within(shown).queryByRole('link', { name: 'Open the meeting' })).not.toBeInTheDocument()
    await expectNoA11yViolations(shown)
  })
})
