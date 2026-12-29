import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeetingResponse, MemberAgendaResponse, MyVotesResponse } from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`

vi.mock('@/features/meetings/time', async (original) => ({
  ...(await original<typeof import('@/features/meetings/time')>()),
  viewerZone: () => 'Asia/Dhaka',
}))

const meeting = (over: Partial<MeetingResponse>): MeetingResponse => ({
  id: 'm2',
  forumId: 'f1',
  forumCode: 'MCC',
  forumName: 'Management Credit Committee',
  kind: 'ORDINARY',
  label: 'MCC 12/2026',
  status: 'IN_PROGRESS',
  canManage: false,
  relation: 'MEMBER',
  timeZone: 'Asia/Dhaka',
  startsAt: '2026-11-24T03:00:00Z',
  endsAt: '2026-11-24T06:00:00Z',
  localStartsAt: '2026-11-24T09:00:00',
  localEndsAt: '2026-11-24T12:00:00',
  mode: 'IN_PERSON',
  classificationId: 'c1',
  guests: [],
  typeVersion: 3,
  version: 7,
  ...over,
})

const inMeeting = meeting({})
const circulation = meeting({
  id: 'm1',
  kind: 'CIRCULATION',
  form: 'APPROVAL',
  label: 'MCC C3/2026',
  title: 'Temporary limit increases before the year end',
  status: 'SCHEDULED',
  startsAt: '2026-11-21T05:00:00Z',
  endsAt: '2026-11-26T11:00:00Z',
})

const agenda = {
  meetingId: 'm2',
  status: 'IN_PROGRESS',
  sections: [
    {
      id: 's1',
      kind: 'STANDARD',
      membersOnly: false,
      title: 'For decision',
      items: [{ id: 'i5', number: '5', title: 'Credit line renewal for Meghna Agro', subItems: [] }],
    },
  ],
} as unknown as MemberAgendaResponse

const waiting: MyVotesResponse = {
  items: [
    {
      voteId: 'v9',
      meetingId: 'm2',
      itemId: 'i5',
      forumId: 'f1',
      kind: 'MEETING',
      form: 'MOTION',
      openedAt: '2026-11-24T03:45:00Z',
    },
    ...['v1', 'v2'].map((voteId, i) => ({
      voteId,
      meetingId: 'm1',
      itemId: `i${String(i + 1)}`,
      forumId: 'f1',
      kind: 'CIRCULATION' as const,
      form: 'APPROVAL' as const,
      openedAt: '2026-11-21T05:00:00Z',
      deadlineAt: '2026-11-26T11:00:00Z',
    })),
  ],
}

function votesWaiting(body: MyVotesResponse = waiting) {
  server.use(
    http.get(`${API}/me/votes`, () => HttpResponse.json<MyVotesResponse>(body)),
    http.get(`${API}/meetings/m2`, () => HttpResponse.json<MeetingResponse>(inMeeting)),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(circulation)),
    http.get(`${API}/meetings/m2/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-24T05:00:00Z'))
  server.use(sessionHandler({ ...signedInSession(), today: '2026-11-24' }))
})

afterEach(() => {
  vi.useRealTimers()
})

const card = () => screen.findByRole('region', { name: 'Votes waiting for you' }, { timeout: 10_000 })

describe('Votes waiting for you (Phase 5 E05 T9, board B4)', () => {
  it('loads its own words on Home and Meetings', () => {
    expect(partsForPath('/')).toContain('votesWaiting')
    expect(partsForPath('/me/meetings')).toContain('votesWaiting')
  })

  it('is among what waits on Home, the vote open in a meeting first', async () => {
    votesWaiting()
    renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })
    expect(await within(list).findByRole('link', { name: /^Item 5 — Credit line renewal/ })).toHaveAttribute(
      'href',
      '/meetings/m2?tab=agenda',
    )
    expect(await within(list).findByRole('link', { name: /^Temporary limit increases/ })).toHaveAttribute(
      'href',
      '/meetings/m1',
    )
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent(/^Vote.*Open now$/)
    expect(rows[1]).toHaveTextContent(/^Vote.*Closes in 2 days$/)
  })

  it('names a vote by its kind while its meeting cannot be read, so its link always has a name', async () => {
    votesWaiting()
    server.use(
      http.get(`${API}/meetings/m1`, () => HttpResponse.json({ status: 404 }, { status: 404 })),
      http.get(`${API}/meetings/m2`, () => HttpResponse.json({ status: 404 }, { status: 404 })),
      http.get(`${API}/meetings/m2/agenda`, () => HttpResponse.json({ status: 404 }, { status: 404 })),
    )
    renderRoute('/')
    const list = await screen.findByRole('list', { name: 'Waiting for you' }, { timeout: 10_000 })
    expect(within(list).getByRole('link', { name: 'Vote in the meeting' })).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'Approval' })).toBeInTheDocument()
  })

  it('is the standard table on Meetings: the vote, its type, motions, when it closes, and Vote', async () => {
    votesWaiting()
    const { container } = renderRoute('/me/meetings')
    const region = await card()
    expect(region).toHaveTextContent('2 votes waiting')
    const table = within(region).getByRole('table', { name: 'Votes waiting for you' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Vote', 'Type', 'Motions', 'Closes', 'Vote'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)

    const now = 'Item 5 — Credit line renewal for Meghna Agro'
    expect(await within(rows[0]!).findByRole('link', { name: now })).toHaveAttribute('href', '/meetings/m2?tab=agenda')
    expect(rows[0]).toHaveTextContent('MCC 12/2026 · Management Credit Committee')
    expect(rows[0]).toHaveTextContent('Vote in the meeting')
    expect(rows[0]).toHaveTextContent('Open now · the meeting is in progress')

    const title = 'Temporary limit increases before the year end'
    expect(await within(rows[1]!).findByRole('link', { name: title })).toHaveAttribute('href', '/meetings/m1')
    expect(rows[1]).toHaveTextContent('MCC C3/2026 · Management Credit Committee')
    expect(
      within(rows[1]!)
        .getAllByRole('cell')
        .slice(1, 4)
        .map((c) => c.textContent),
    ).toEqual(['Approval', '2 motions', 'Thu, 26 Nov 2026, 5:00 PMin 2 days'])
    expect(within(rows[1]!).getByRole('link', { name: `Vote: ${title}` })).toHaveAttribute('href', '/meetings/m1')
    expect(region).toHaveTextContent(
      'Most pressing first: a vote open in a meeting, then by deadline. Times are Dhaka time.',
    )
    await expectNoA11yViolations(container)
  })

  it('is not on Meetings while no vote waits', async () => {
    votesWaiting({ items: [] })
    renderRoute('/me/meetings')
    expect(await screen.findByRole('heading', { level: 1, name: 'Meetings' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Votes waiting for you' })).not.toBeInTheDocument()
  })
})
