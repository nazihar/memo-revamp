import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  AdminTaskPage,
  AdminTaskResponse,
  DirectorySearchResult,
  OpenTaskSearch,
  ReassignCheckRequest,
  ReassignCheckResponse,
} from '@/api/generated/types.gen'
import { partForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const blocked: AdminTaskResponse = {
  taskId: 'task-1',
  subject: {
    type: 'memo',
    id: 'memo-1',
    reference: 'FIN/2026/0329',
    title: 'Branch refurbishment budget',
    restricted: false,
    typeName: 'Budget request',
  },
  assignee: { id: 'u-nasir', name: 'Nasir Uddin' },
  round: 1,
  blocked: 'INACTIVE',
  createdAt: '2026-11-03T09:00:00Z',
  dueAt: '2026-11-10T09:00:00Z',
}
const restricted: AdminTaskResponse = {
  taskId: 'task-2',
  subject: { type: 'memo', id: 'memo-2', reference: 'BRD/2026/0012', restricted: true },
  assignee: { id: 'u-kamal', name: 'Kamal Hasan' },
  round: 2,
  createdAt: '2026-11-14T09:00:00Z',
}

/** A memo's reference as the page writes it: isolated, so it reads the same way in Arabic. */
const ref = (reference: string) => `\u2068${reference}\u2069`

const people = {
  mahmud: { id: 'u-mahmud', name: 'Mahmud Karim', position: 'Head of Retail Banking' },
  karim: { id: 'u-karim', name: 'Karim Reza', position: 'Deputy CFO' },
}

function handlers(sent: { query: OpenTaskSearch[]; checks: ReassignCheckRequest[]; reassigns: unknown[] }) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(['workflow.tasks.reassign']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/tasks/kinds`, () =>
      HttpResponse.json([
        { id: 'k-budget', name: 'Budget request' },
        { id: 'k-credit', name: 'Credit proposal' },
      ]),
    ),
    http.post(`${API_ORIGIN}/api/v1/admin/workflow/tasks/query`, async ({ request }) => {
      const query = (await request.json()) as OpenTaskSearch
      sent.query.push(query)
      const narrowed = query.filter === 'BLOCKED' || Boolean(query.q) || Boolean(query.kinds?.length)
      const items =
        query.filter === 'OVERDUE' || query.due === 'NONE' ? [] : narrowed ? [blocked] : [blocked, restricted]
      return HttpResponse.json<AdminTaskPage>({ items, total: 2, blocked: 1, overdue: 1, matching: items.length })
    }),
    http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
      HttpResponse.json<DirectorySearchResult>({
        users: Object.values(people).map((p) => ({
          person: { id: p.id, displayName: p.name, email: `${p.id}@bank.example` },
          position: { id: `pos-${p.id}`, title: p.position, unitName: 'Finance' },
        })),
        positions: [],
        units: [],
      }),
    ),
    http.post(`${API_ORIGIN}/api/v1/admin/workflow/tasks/task-1/reassign-check`, async ({ request }) => {
      const body = (await request.json()) as ReassignCheckRequest
      sent.checks.push(body)
      return HttpResponse.json<ReassignCheckResponse>({
        candidates: body.candidateIds.map((userId) =>
          userId === people.mahmud.id
            ? { userId, eligible: false, reason: 'ASSIGNEE_IN_ROUND' }
            : { userId, eligible: true },
        ),
      })
    }),
    http.post(`${API_ORIGIN}/api/v1/admin/workflow/tasks/task-1/reassign`, async ({ request }) => {
      sent.reassigns.push(await request.json())
      return HttpResponse.json({})
    }),
  ]
}

describe('open tasks', () => {
  it('lists the tasks blocked first, with the counts on the tabs, the type, and a menu per row', async () => {
    const sent = { query: [] as OpenTaskSearch[], checks: [], reassigns: [] }
    server.use(...handlers(sent))
    const user = userEvent.setup()
    const { container } = renderRoute('/admin/workflow/tasks')

    expect(await screen.findByRole('heading', { level: 1, name: 'Open tasks' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Open workflow tasks' })
    expect(await within(table).findByRole('link', { name: 'Branch refurbishment budget' })).toHaveAttribute(
      'href',
      '/memos/memo-1',
    )
    expect(within(table).getByText('Budget request')).toBeInTheDocument()
    expect(within(table).getByText('Cannot sign in')).toBeInTheDocument()
    // A restricted memo: no title and no link, but its reference names the row's menu.
    expect(within(table).getByText('You can reassign it without reading it.')).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: `Actions for ${ref('BRD/2026/0012')}` })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All open tasks 2' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Waiting for reassignment 1' })).toBeInTheDocument()
    expect(sent.query[0]).toMatchObject({ filter: 'OPEN' })
    expect(screen.getByText('2 results')).toBeInTheDocument()
    expect(partForPath('/admin/workflow/tasks')).toBe('admin')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Overdue 1' }))
    expect(await screen.findByText('No task is overdue.')).toBeInTheDocument()
    expect(sent.query.at(-1)?.filter).toBe('OVERDUE')
  }, 20_000)

  it('searches by words, memo type and due date in the request body, and clears them all', async () => {
    const sent = { query: [] as OpenTaskSearch[], checks: [], reassigns: [] }
    server.use(...handlers(sent))
    const user = userEvent.setup()
    renderRoute('/admin/workflow/tasks')

    await user.type(await screen.findByRole('searchbox', { name: 'Search open tasks' }), 'branch')
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(sent.query.at(-1)).toMatchObject({ filter: 'OPEN', q: 'branch' })
    await user.click(screen.getByRole('button', { name: 'Memo type' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Budget request' }))
    await waitFor(() => {
      expect(sent.query.at(-1)).toMatchObject({ q: 'branch', kinds: ['k-budget'] })
    })
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Due' }))
    await user.click(await screen.findByRole('radio', { name: 'No due date' }))
    expect(await screen.findByText('Try other words or filters.')).toBeInTheDocument()
    expect(sent.query.at(-1)).toMatchObject({ q: 'branch', kinds: ['k-budget'], due: 'NONE' })

    await user.click(screen.getAllByRole('button', { name: 'Clear filters' }).at(-1)!)
    expect(await screen.findByText('2 results')).toBeInTheDocument()
    expect(sent.query.at(-1)).toMatchObject({ filter: 'OPEN' })
    expect(sent.query.at(-1)).not.toHaveProperty('due')
    expect(screen.getByRole('searchbox', { name: 'Search open tasks' })).toHaveValue('')
  }, 20_000)

  it('reassigns: says who may not take it and why, and will not choose them', async () => {
    const sent = { query: [] as OpenTaskSearch[], checks: [] as ReassignCheckRequest[], reassigns: [] as unknown[] }
    server.use(...handlers(sent))
    const user = userEvent.setup()
    renderRoute('/admin/workflow/tasks')

    await user.click(await screen.findByRole('button', { name: `Actions for ${ref('FIN/2026/0329')}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Reassign' }))
    const dialog = await screen.findByRole('dialog', { name: `Reassign ${ref('FIN/2026/0329')}` })
    expect(within(dialog).getByText('Nasir Uddin · Cannot sign in')).toBeInTheDocument()

    // Nothing chosen: the dialog says so and sends nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }))
    expect(within(dialog).getAllByText('Required.').length).toBeGreaterThan(0)
    expect(sent.reassigns).toHaveLength(0)

    await user.type(within(dialog).getByRole('searchbox', { name: 'Find a person' }), 'Kar')
    const group = await within(dialog).findByRole('radiogroup', { name: 'New approver' })
    const onRoute = await within(group).findByRole('radio', { name: /Mahmud Karim/ })
    await waitFor(() => {
      expect(within(group).getByText('Already on the route')).toBeInTheDocument()
    })
    // Base UI keeps a disabled radio focusable in the group and says so with aria-disabled.
    expect(onRoute).toHaveAttribute('aria-disabled', 'true')
    expect(sent.checks.at(-1)?.candidateIds).toEqual([people.mahmud.id, people.karim.id])

    const karim = within(group).getByRole('radio', { name: /Karim Reza/ })
    expect(karim).not.toHaveAttribute('aria-disabled')
    expect(within(group).getByText('Cleared · active')).toBeInTheDocument()
    await user.click(karim)
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Nasir left the bank.')
    await expectNoA11yViolations(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }))

    await waitFor(() => {
      expect(sent.reassigns).toEqual([{ newAssigneeId: people.karim.id, reason: 'Nasir left the bank.' }])
    })
    expect(await screen.findByText('Done.')).toBeInTheDocument()
  }, 20_000)

  it('a release refused because nobody claimed the step says so in the dialog', async () => {
    const sent = { query: [] as OpenTaskSearch[], checks: [], reassigns: [] }
    server.use(
      ...handlers(sent),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/tasks/task-1/release`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', title: 'Refused', status: 409, reason: 'NOT_CLAIMED' },
          { status: 409 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/admin/workflow/tasks')

    await user.click(await screen.findByRole('button', { name: `Actions for ${ref('FIN/2026/0329')}` }))
    await user.click(await screen.findByRole('menuitem', { name: /^Release/ }))
    const dialog = await screen.findByRole('dialog', { name: `Give ${ref('FIN/2026/0329')} back to the queue?` })
    await user.click(within(dialog).getByRole('button', { name: 'Give it back' }))
    expect(
      await within(dialog).findByText('Nobody has claimed this step, so there is nothing to give back.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Not done')).toBeInTheDocument()
  }, 20_000)
})
