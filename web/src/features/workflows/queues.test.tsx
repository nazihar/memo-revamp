import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { QueueRequest, QueueResponse, SubstitutionResponse } from '@/api/generated/types.gen'
import { orgToday } from '@/lib/org-today'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const desk: QueueResponse = {
  key: 'credit-desk',
  name: 'Credit desk',
  version: 3,
  members: [
    {
      positionId: 'p1',
      positionTitle: 'Credit Risk Manager',
      holder: { id: 'u1', name: 'Nusrat Jahan' },
    },
    { positionId: 'p2', positionTitle: 'IT Support Officer' },
    { user: { id: 'u2', name: 'Abdul Kader' }, jobTitle: 'Legal Counsel' },
    { user: { id: 'u3', name: 'Nasrin Akter' } },
  ],
}

function base(permissions: string[]) {
  return [sessionHandler(signedInSession(true)), accessHandler(permissions), csrfHandler()]
}

describe('queues (redesign E07 T9)', () => {
  it('lists queues with their members as chips; the dialog says who holds a position, or Vacant, and job titles', async () => {
    const user = userEvent.setup()
    server.use(
      ...base(['workflow.queues.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/queues`, () => HttpResponse.json<QueueResponse[]>([desk])),
    )
    const { container } = renderRoute('/admin/workflow/queues')

    const row = (await screen.findByRole('rowheader', { name: /Credit desk/ }, { timeout: 10_000 })).closest(
      'tr',
    ) as HTMLElement
    expect(within(row).getByText('4 members')).toBeInTheDocument()
    expect(within(row).getByText('credit-desk')).toBeInTheDocument()
    expect(within(row).getByText('+1 more')).toBeInTheDocument()
    expect(screen.getByText(/^1 queue\. Workflow steps name a queue by its key\./)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(row).getByRole('button', { name: 'Actions for Credit desk' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit Credit desk' })
    expect(within(dialog).getByText('Position · Nusrat Jahan holds it now')).toBeInTheDocument()
    expect(within(dialog).getByText('Position · Vacant')).toBeInTheDocument()
    expect(within(dialog).getByText('Person · Legal Counsel')).toBeInTheDocument()
    // The key cannot change: it is shown, not a field.
    expect(within(dialog).queryByRole('textbox', { name: /^Key/ })).not.toBeInTheDocument()
    expect(within(dialog).getByText('It cannot change.')).toBeInTheDocument()
    // The member kind is a radio group (redesign E02 T6b).
    const kind = within(dialog).getByRole('radiogroup', { name: 'Add a' })
    expect(within(kind).getByRole('radio', { name: 'Person' })).toBeChecked()
    await user.click(within(kind).getByRole('radio', { name: 'Position' }))
    expect(within(kind).getByRole('radio', { name: 'Position' })).toBeChecked()
    expect(within(dialog).getByRole('combobox', { name: 'Member' })).toBeInTheDocument()
    await expectNoA11yViolations(document.body)
  }, 20_000)

  it('checks Name and Key each on its own field, and a key in use comes back under Key', async () => {
    const user = userEvent.setup()
    const bodies: QueueRequest[] = []
    server.use(
      ...base(['workflow.queues.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/queues`, () => HttpResponse.json<QueueResponse[]>([])),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/queues`, async ({ request }) => {
        bodies.push((await request.json()) as QueueRequest)
        if (bodies.length === 1) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:refused', status: 409, reason: 'KEY_TAKEN' },
            { status: 409 },
          )
        }
        return HttpResponse.json<QueueResponse>({ key: 'legal-team', name: 'Legal', version: 0, members: [] })
      }),
    )
    renderRoute('/admin/workflow/queues')

    expect(await screen.findByText('No queues yet.', {}, { timeout: 10_000 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add queue' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add queue' })
    await user.type(within(dialog).getByRole('textbox', { name: /^Key/ }), 'Legal Team')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Lower case letters, digits and dashes, starting with a letter.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /^Name/ })).toHaveFocus()

    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Legal')
    await user.clear(within(dialog).getByRole('textbox', { name: /^Key/ }))
    await user.type(within(dialog).getByRole('textbox', { name: /^Key/ }), 'legal-team')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('A queue with this key exists.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /^Key/ })).toHaveAttribute('aria-invalid', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(bodies[1]).toEqual({ key: 'legal-team', name: 'Legal', members: [] })
  }, 20_000)
})

/** A day [days] from the organisation's today. */
function day(days: number): string {
  const d = new Date(`${orgToday()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const substitutions: SubstitutionResponse[] = [
  {
    id: 's1',
    principal: { id: 'u1', name: 'Farhana Rahman' },
    substitute: { id: 'u2', name: 'Nusrat Jahan' },
    validFrom: day(-2),
    validTo: day(5),
    reason: 'Annual leave',
  },
  {
    id: 's2',
    principal: { id: 'u3', name: 'Mahmud Karim' },
    substitute: { id: 'u4', name: 'Tanvir Ahmed' },
    validFrom: day(10),
    validTo: day(17),
    reason: 'Training abroad',
  },
  {
    id: 's3',
    principal: { id: 'u5', name: 'Rafiq Chowdhury' },
    substitute: { id: 'u6', name: 'Karim Reza' },
    validFrom: day(-20),
    validTo: day(-12),
  },
]

describe('substitutions (redesign E07 T9)', () => {
  function handlers(ended: string[] = []) {
    return [
      ...base(['workflow.tasks.reassign']),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/substitutions`, () =>
        HttpResponse.json<SubstitutionResponse[]>(substitutions),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/substitutions/:id/end`, ({ params }) => {
        ended.push(String(params.id))
        return HttpResponse.json(substitutions.find((s) => s.id === params.id))
      }),
    ]
  }

  it('shows tabs with the count in force and a status per row', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/admin/workflow/substitutions')

    await screen.findByRole('rowheader', { name: 'Farhana Rahman substituted by Nusrat Jahan' }, { timeout: 10_000 })
    const tabs = screen.getByRole('tablist', { name: 'Show' })
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['All', 'In force 1', 'Planned', 'Ended'])
    expect(screen.getAllByRole('rowheader')).toHaveLength(3)
    const now = screen.getByRole('rowheader', { name: 'Farhana Rahman substituted by Nusrat Jahan' }).closest('tr')
    expect(now).toHaveTextContent('In force')
    await expectNoA11yViolations(container)

    await user.click(within(tabs).getByRole('tab', { name: /^Planned/ }))
    expect(screen.getAllByRole('rowheader')).toHaveLength(1)
    expect(screen.getByRole('rowheader')).toHaveTextContent('Mahmud Karim substituted by Tanvir Ahmed')
  }, 20_000)

  it('cancels a planned one after a confirmation; one that has ended has no actions', async () => {
    const user = userEvent.setup()
    const ended: string[] = []
    server.use(...handlers(ended))
    renderRoute('/admin/workflow/substitutions')

    expect(
      await screen.findByRole('rowheader', { name: 'Rafiq Chowdhury substituted by Karim Reza' }, { timeout: 10_000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Actions for Rafiq Chowdhury and Karim Reza' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Actions for Mahmud Karim and Tanvir Ahmed' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(1)
    await user.click(within(menu).getByRole('menuitem', { name: /Cancel it/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel Tanvir Ahmed substituting for Mahmud Karim?' })
    expect(ended).toEqual([])
    await expectNoA11yViolations(document.body)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel it' }))
    await screen.findByText('Done.')
    expect(ended).toEqual(['s2'])
  }, 20_000)

  it('offers Move open tasks and End today for one in force; a refusal stays in the dialog', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/substitutions/s1/apply`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:refused', status: 409, reason: 'NOT_IN_FORCE' }, { status: 409 }),
      ),
    )
    renderRoute('/admin/workflow/substitutions')

    await user.click(
      await screen.findByRole('button', { name: 'Actions for Farhana Rahman and Nusrat Jahan' }, { timeout: 10_000 }),
    )
    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual(['Move open tasksTasks waiting now go to the substitute', 'End todayNew tasks go to the person again'])
    await user.click(within(menu).getByRole('menuitem', { name: /Move open tasks/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Move Farhana Rahman’s open tasks to Nusrat Jahan?' })
    await user.click(within(dialog).getByRole('button', { name: 'Move open tasks' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This substitution is not in force today.')
  }, 20_000)
})
