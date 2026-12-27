import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AgreedResponse,
  ItemMemoOrganiserResponse,
  ItemMemoResponse,
  MeetingResponse,
  MemberAgendaResponse,
  RepliesResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** A memo on the item of a meeting without a committee, on the meeting's page (ADR-0086; memo boards 3 to 5). */

const API = `${API_ORIGIN}/api/v1`
const farhana = { id: 'u5', name: 'Farhana Rahman' }
const rahim = { id: 'u2', name: 'Rahim Uddin' }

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
  guests: [{ userId: 'u7', name: 'Nasrin Akter', addedAt: '2026-12-27T04:00:00Z' }],
  invitation: { pending: false, sequence: 0, sentAt: '2026-12-27T05:00:00Z' },
  version: 4,
}
const invited: MeetingResponse = { ...sent, relation: 'INVITED', canManage: false }

const memo: ItemMemoResponse = {
  state: 'OPEN',
  memoId: 'k1',
  reference: 'GM/2026/0118',
  subject: 'Move the Dhaka office',
  status: 'IN_REVIEW',
  waitingFor: [],
}
const organiser: ItemMemoOrganiserResponse = {
  author: rahim,
  canRemind: false,
  refused: [],
  uncleared: [],
  waiting: [],
  toTell: 0,
}

function page(m: MeetingResponse, itemMemo: ItemMemoResponse, title: string | null = 'Move the Dhaka office') {
  const agenda = {
    meetingId: 'm1',
    status: m.status,
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    timeZone: m.timeZone,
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
            access: title === null ? 'HIDDEN' : 'FULL',
            number: '1',
            title,
            purpose: 'DISCUSSION',
            late: 'NONE',
            changes: [],
            papers: [],
            presenters: [],
            subItems: [],
            memo: itemMemo,
          },
        ],
      },
    ],
  } as unknown as MemberAgendaResponse
  const counts = { inPerson: 1, remote: 0, apologies: 0, stale: 0, noAnswer: 0, total: 1 }
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json(m)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json(agenda)),
    http.get(`${API}/meetings/m1/agenda/draft`, () =>
      HttpResponse.json({ meetingId: 'm1', version: 7, sections: agenda.sections }),
    ),
    http.get(`${API}/meetings/m1/rsvps`, () =>
      HttpResponse.json<RepliesResponse>({ meetingId: 'm1', canRecord: false, counts, members: counts, people: [] }),
    ),
    http.get(`${API}/meetings/m1/agreed`, () =>
      HttpResponse.json<AgreedResponse>({ meetingId: 'm1', canWrite: true, items: [] }),
    ),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([{ id: 'l0', name: 'Internal', rank: 0 }])),
  ]
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('for someone invited', { timeout: 20_000 }, () => {
  it('names nothing of a memo they may not read yet, and says when it opens', async () => {
    server.use(...page(invited, { state: 'WAITING', waitingFor: [] }, null))
    renderRoute('/meetings/m1')
    expect(await screen.findByText('Its papers open for you when its author agrees.')).toBeInTheDocument()
    expect(screen.getByText('A memo')).toBeInTheDocument()
    expect(screen.queryByText(/GM\/2026/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Open the memo' })).toBeNull()
  })

  it('says when the memo changed after the invitation went out', async () => {
    server.use(...page(invited, { ...memo, changedAt: '2026-12-28T04:00:00Z', changedRevision: 2 }))
    const { container } = renderRoute('/meetings/m1')
    expect(
      await screen.findByText('This memo was changed on 28 Dec, after the invitation went out.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'See what changed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tell them' })).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('closes the papers of a memo that was withdrawn', async () => {
    server.use(...page(invited, { ...memo, state: 'WITHDRAWN', withdrawnAt: '2026-12-28T04:00:00Z' }))
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('The author withdrew this memo on 28 Dec. Its papers can no longer be opened from here.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove the item' })).toBeNull()
  })
})

describe('for the organiser', { timeout: 20_000 }, () => {
  it('tells the people invited of a change, once', async () => {
    const user = userEvent.setup()
    let told = 0
    server.use(
      http.post(`${API}/meetings/m1/items/i1/memo/tell`, () => {
        told += 1
        return new HttpResponse(null, { status: 204 })
      }),
      ...page(sent, {
        ...memo,
        changedAt: '2026-12-28T04:00:00Z',
        changedRevision: 2,
        organiser: { ...organiser, changedBy: rahim, toTell: 3 },
      }),
    )
    renderRoute('/meetings/m1')
    expect(
      await screen.findByText('Changed by Rahim Uddin on 28 Dec. 3 people were invited with the old version.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tell them' }))
    expect(await screen.findByText('They are told.')).toBeInTheDocument()
    expect(told).toBe(1)
  })

  it('keeps a withdrawn memo’s item as a plain one, with the draft’s version, and goes on in the agenda', async () => {
    const user = userEvent.setup()
    const versions: (string | null)[] = []
    server.use(
      http.post(`${API}/meetings/m1/items/i1/memo/keep`, ({ request }) => {
        versions.push(request.headers.get('If-Match'))
        return new HttpResponse(null, { status: 204 })
      }),
      ...page(sent, { ...memo, state: 'WITHDRAWN', withdrawnAt: '2026-12-28T04:00:00Z', organiser }),
    )
    const { router } = renderRoute('/meetings/m1')
    await user.click(await screen.findByRole('button', { name: 'Keep as a plain item' }))
    expect(await screen.findByText('It is a plain item now.')).toBeInTheDocument()
    expect(versions).toEqual(['"7"'])
    expect(router.state.location.pathname).toBe('/meetings/m1/agenda')
  })

  it('names who cannot read it while the meeting runs, and reminds the author once a day', async () => {
    const user = userEvent.setup()
    let reminded = 0
    server.use(
      http.post(`${API}/meetings/m1/items/i1/memo/remind`, () => {
        reminded += 1
        return HttpResponse.json(
          { title: 'Refused', status: 409, reason: 'REMINDED' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
      ...page(
        { ...sent, status: 'IN_PROGRESS' },
        {
          ...memo,
          waitingFor: [{ id: 'u3', name: 'Imran Hossain' }],
          organiser: { ...organiser, canRemind: true, waiting: [{ id: 'u7', name: 'Nasrin Akter' }] },
        },
      ),
    )
    renderRoute('/meetings/m1')
    expect(await screen.findByText(/Nasrin Akter can’t read this memo yet\./)).toHaveTextContent(
      'Rahim Uddin, its author, has been asked.',
    )
    expect(screen.getByText('Waiting for Imran Hossain')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remind Rahim Uddin' }))
    expect(await screen.findByText('You have already reminded them today.')).toBeInTheDocument()
    expect(reminded).toBe(1)
  })
})
