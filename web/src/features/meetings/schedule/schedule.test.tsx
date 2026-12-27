import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { MeetingResponse, OpenMeetingRequest } from '@/api/generated/types.gen'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  forumsListHandler,
  server,
  sessionHandler,
  signedInSession,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** Schedule a meeting without a committee (ADR-0085; memo-meeting board 2), by someone who is secretary of none. */

const API = `${API_ORIGIN}/api/v1`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const created = {
  id: 'm9',
  kind: 'ORDINARY',
  title: 'Branch systems planning',
  status: 'SCHEDULED',
  version: 1,
} as unknown as MeetingResponse

const person = (id: string, displayName: string) => ({
  person: { id, displayName, email: `${id}@bank.example` },
})

/** The page's reads, and the create, whose answer [answer] gives. */
function handlers(answer: (body: OpenMeetingRequest, key: string | null) => Response) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    forumsListHandler([]),
    http.get(`${API}/authz/classification-levels`, () =>
      HttpResponse.json([
        { id: 'l0', name: 'Internal', rank: 0 },
        { id: 'l1', name: 'Confidential', rank: 1 },
      ]),
    ),
    http.get(`${API}/directory/search`, () =>
      HttpResponse.json({
        users: [person('u7', 'Farah Begum'), person('u8', 'Faisal Karim')],
        positions: [],
        units: [],
      }),
    ),
    http.post(`${API}/meetings`, async ({ request }) =>
      answer((await request.json()) as OpenMeetingRequest, request.headers.get('Idempotency-Key')),
    ),
  ]
}

async function fill(user: ReturnType<typeof userEvent.setup>, form: HTMLElement) {
  await user.type(within(form).getByRole('textbox', { name: /^Title/ }), 'Branch systems planning')
  await user.type(within(form).getByLabelText(/^Date/), '2027-01-04')
  await user.type(within(form).getByLabelText(/^From/), '11:00')
  await user.type(within(form).getByLabelText(/^To/), '12:00')
  await user.type(within(form).getByRole('textbox', { name: /^Where/ }), 'Room 5')
}

async function invite(user: ReturnType<typeof userEvent.setup>, form: HTMLElement, name: string) {
  await user.type(within(form).getByRole('combobox', { name: /^People to invite/ }), 'Fa')
  await user.click(await screen.findByRole('option', { name: (option) => option.startsWith(name) }))
}

describe('scheduling a meeting without a committee (board 2)', () => {
  it('sends the date, the place, the people and the first items together', async () => {
    const user = userEvent.setup()
    const bodies: OpenMeetingRequest[] = []
    const keys: (string | null)[] = []
    server.use(
      ...handlers((body, key) => {
        bodies.push(body)
        keys.push(key)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    const { container, router } = renderRoute('/meetings/new')

    const form = await screen.findByRole('region', { name: 'Schedule a meeting' })
    expect(within(form).getByRole('combobox', { name: 'Committee' })).toHaveTextContent('No committee')
    expect(
      within(form).getByText('You are the organiser. Only you and the people you invite can see this meeting.'),
    ).toBeInTheDocument()
    expect(within(form).queryByRole('radio', { name: 'Special' })).toBeNull()
    await expectNoA11yViolations(container)

    await fill(user, form)
    // Nobody is invited yet: nothing is sent.
    await user.click(within(form).getByRole('button', { name: 'Send invitation' }))
    expect(await within(form).findByText('Invite at least one person.')).toBeInTheDocument()
    expect(bodies).toEqual([])

    await invite(user, form, 'Farah Begum')
    await user.click(within(form).getByRole('button', { name: 'Add an item' }))
    // Enter adds the item and never sends the form; one still in the field goes with it.
    await user.type(within(form).getByRole('textbox', { name: 'Title of the item' }), 'Moving the branches{Enter}')
    expect(within(form).getByRole('button', { name: 'Remove Moving the branches' })).toBeInTheDocument()
    expect(bodies).toEqual([])
    await user.type(within(form).getByRole('textbox', { name: 'Title of the item' }), 'Training dates')
    await user.click(within(form).getByRole('button', { name: 'Send invitation' }))

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/meetings/m9')
    })
    expect(bodies).toEqual([
      {
        title: 'Branch systems planning',
        startsAt: '2027-01-04T11:00:00',
        endsAt: '2027-01-04T12:00:00',
        mode: 'IN_PERSON',
        location: 'Room 5',
        joinUrl: null,
        joinDetails: null,
        people: ['u7'],
        items: [
          { title: 'Moving the branches', purpose: 'DISCUSSION' },
          { title: 'Training dates', purpose: 'DISCUSSION' },
        ],
        send: true,
      },
    ])
    expect(keys[0]).toMatch(UUID)
    expect(await screen.findByText('The invitation is on its way.')).toBeInTheDocument()
  }, 30_000)

  it('names the people the server refuses, under the field, and creates nothing', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(() =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 422,
            title: 'Some fields need attention.',
            errors: [{ field: 'people[1]', code: 'CLASSIFICATION', message: 'Not cleared.' }],
          },
          { status: 422 },
        ),
      ),
    )
    const { router } = renderRoute('/meetings/new')
    const form = await screen.findByRole('region', { name: 'Schedule a meeting' })
    await fill(user, form)
    await invite(user, form, 'Farah Begum')
    await invite(user, form, 'Faisal Karim')
    await user.click(within(form).getByRole('button', { name: 'Send invitation' }))
    await vi.waitFor(() => {
      expect(within(form).getByRole('combobox', { name: /^People to invite/ })).toHaveAccessibleDescription(
        /Not cleared for the meeting’s classification: Faisal Karim\./,
      )
    })
    expect(router.state.location.pathname).toBe('/meetings/new')
  }, 30_000)

  it('saves a draft that tells nobody, with nobody invited yet', async () => {
    const user = userEvent.setup()
    const bodies: OpenMeetingRequest[] = []
    server.use(
      ...handlers((body) => {
        bodies.push(body)
        return HttpResponse.json({ ...created, status: 'DRAFT' }, { status: 201 })
      }),
    )
    renderRoute('/meetings/new')
    const form = await screen.findByRole('region', { name: 'Schedule a meeting' })
    await fill(user, form)
    await user.click(within(form).getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText('Saved as a draft.')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ people: [], items: [], send: false })
  }, 20_000)

  it('starts with a memo: its people invited, its subject the first item (ADR-0086)', async () => {
    const user = userEvent.setup()
    const sent: OpenMeetingRequest[] = []
    server.use(
      ...handlers((body) => {
        sent.push(body)
        return HttpResponse.json(created, { status: 201 })
      }),
      http.get(`${API}/memos/k1`, () =>
        HttpResponse.json({
          id: 'k1',
          subject: 'Move the Dhaka office',
          initiator: { id: 'u2', name: 'Rahim Uddin' },
          coauthors: [{ id: 'u3', name: 'Imran Hossain' }],
          route: [{ approver: { id: 'u4', name: 'Nasrin Akter' } }],
        }),
      ),
      http.get(`${API}/memos/k1/shares`, () => HttpResponse.json([{ person: { id: 'u3', name: 'Imran Hossain' } }])),
    )
    renderRoute('/meetings/new?memo=k1')
    const form = await screen.findByRole('region', { name: 'Schedule a meeting' }, { timeout: 10_000 })
    await within(form).findByText('Rahim Uddin')
    expect(within(form).getAllByText('Imran Hossain')).toHaveLength(1)
    expect(within(form).getByRole('textbox', { name: /^Title/ })).toHaveValue('Move the Dhaka office')
    // Everyone invited sees the subject as the title: said until it is another one.
    const warning = /Everyone you invite sees the title, even before they may read the memo\./
    expect(within(form).getByText(warning)).toBeVisible()
    await fill(user, form)
    expect(within(form).queryByText(warning)).toBeNull()
    await user.click(within(form).getByRole('button', { name: 'Send invitation' }))
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]?.people).toEqual(['u2', 'u3', 'u4'])
    expect(sent[0]?.items).toEqual([expect.objectContaining({ memoId: 'k1' })])
  }, 20_000)
})
