import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  DirectorMode,
  MeetingResponse,
  MemberAgendaResponse,
  MyDeclarationsResponse,
  MyForumResponse,
} from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  directorModeHandler,
  myForumsHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/**
 * The meeting page in director mode's frame (Phase 5 E08 T5, board D7, log Q3): the member's page, with the chair's own
 * cards; the tabs are in the full app, which Open in the full app opens on the same page (`?frame=full`), with the
 * band leading back.
 */
const API = `${API_ORIGIN}/api/v1`

const director: DirectorMode = { choice: 'AUTO', on: true, available: true, byDefault: true }

const meeting: MeetingResponse = {
  id: 'm1',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  forumCode: 'BRC',
  typeVersion: 2,
  kind: 'ORDINARY',
  title: null,
  startsAt: '2027-01-12T04:00:00Z',
  endsAt: '2027-01-12T06:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2027-01-12T10:00:00',
  localEndsAt: '2027-01-12T12:00:00',
  mode: 'IN_PERSON',
  location: 'Board room',
  classificationId: 'l1',
  number: 1,
  label: 'BRC 1/2027',
  status: 'SCHEDULED',
  relation: 'MEMBER',
  canManage: false,
  guests: [],
  version: 3,
}

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'SCHEDULED',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 1,
  latestRevision: 1,
  publishedAt: '2026-12-20T10:00:00Z',
  preview: false,
  lastSeenRevision: 1,
  sections: [],
}

const chair: MyForumResponse = {
  forumId: 'f1',
  code: 'BRC',
  name: 'Board Risk Committee',
  role: 'CHAIR',
  state: 'IN_OFFICE',
  status: 'ACTIVE',
  attributes: [],
  canOpen: true,
  startsOn: '2026-01-01',
  termNumber: 1,
  voting: true,
}

function backend() {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    directorModeHandler(director),
    myForumsHandler([chair]),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([{ id: 'l1', name: 'Confidential', rank: 1 }]),
    ),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
    http.get(`${API}/meetings/m1/book/mine`, () => HttpResponse.json({ state: 'NONE' })),
    http.get(`${API}/meetings/m1/declarations/mine`, () =>
      HttpResponse.json<MyDeclarationsResponse>({
        meetingId: 'm1',
        latestRevision: 1,
        reviewedRevision: 1,
        declarations: [],
        toReview: [],
      }),
    ),
    http.get(`${API}/meetings/m1/declarations`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/meetings/m1/late-papers`, () => HttpResponse.json([])),
  )
}

afterEach(() => {
  document.documentElement.removeAttribute('data-mode')
})

describe('the meeting page in director mode (E08 T5)', () => {
  it('shows a chair the member’s page with Open in the full app, which opens the same page in the full app', async () => {
    backend()
    const user = userEvent.setup()
    const { container, router } = renderRoute('/meetings/m1')
    await screen.findByRole('navigation', { name: 'Places' }, { timeout: 10_000 })
    expect(await screen.findByRole('heading', { level: 1, name: 'BRC 1/2027' })).toBeInTheDocument()
    const open = await screen.findByRole('link', { name: 'Open in the full app' })
    expect(open).toHaveAttribute('href', '/meetings/m1?frame=full')
    expect(screen.getByText('The officers’ tabs and the agenda builder are in the full app.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(open)
    const band = await screen.findByRole('region', { name: 'This page is part of the full app.' })
    expect(screen.queryByRole('navigation', { name: 'Places' })).toBeNull()
    // The full app's page: the chair's Declarations tab, and no Open in the full app.
    expect(await screen.findByRole('tab', { name: 'Declarations' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open in the full app' })).toBeNull()

    await user.click(within(band).getByRole('button', { name: 'Back to director mode' }))
    await screen.findByRole('navigation', { name: 'Places' })
    await waitFor(() => {
      expect(router.state.location.search).not.toHaveProperty('frame')
    })
    expect(router.state.location.pathname).toBe('/meetings/m1')
  }, 20_000)

  it('shows a secretary the member’s view in the frame: their book card, no draft, book panel or guests', async () => {
    backend()
    const reads: string[] = []
    server.use(
      http.get(`${API}/meetings/m1`, () =>
        HttpResponse.json<MeetingResponse>({ ...meeting, relation: 'OFFICER', canManage: true }),
      ),
      myForumsHandler([{ ...chair, role: 'SECRETARY' }]),
      http.get(`${API}/meetings/m1/book/mine`, () => {
        reads.push('book/mine')
        return HttpResponse.json({ state: 'NONE' })
      }),
      http.get(`${API}/meetings/m1/book`, () => {
        reads.push('book')
        return HttpResponse.json({}, { status: 500 })
      }),
      http.get(`${API}/meetings/m1/agenda/draft`, () => {
        reads.push('agenda/draft')
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    const { container } = renderRoute('/meetings/m1')
    await screen.findByRole('navigation', { name: 'Places' }, { timeout: 10_000 })
    expect(await screen.findByRole('link', { name: 'Open in the full app' })).toHaveAttribute(
      'href',
      '/meetings/m1?frame=full',
    )
    await waitFor(() => {
      expect(reads).toContain('book/mine')
    })
    expect(reads).not.toContain('agenda/draft')
    expect(reads).not.toContain('book')
    expect(screen.queryByRole('heading', { name: 'Guests' })).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    await expectNoA11yViolations(container)
  }, 20_000)
})
