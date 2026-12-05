import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  DoaSimulationResponse,
  DoaVersionResponse,
  MemoTypeOption,
  OrgUnit,
  QueueResponse,
  Role,
  SubstitutionResponse,
} from '@/api/generated/types.gen'
import { partForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const published: DoaVersionResponse = {
  number: 1,
  state: 'PUBLISHED',
  effectiveFrom: '2026-11-01',
  revision: 4,
  submittedBy: { id: 'u2', name: 'Maker Mo' },
  reviewedBy: { id: 'u3', name: 'Checker Cy' },
  positions: { p1: 'DMD', p2: 'AMD' },
  holders: {},
  rules: [
    {
      name: 'Credit',
      subjectType: 'memo',
      includeSubtree: true,
      condition: 'item.classificationRank >= 1',
      groups: [
        {
          needed: 2,
          of: [
            { kind: 'position', positionId: 'p1' },
            { kind: 'position', positionId: 'p2' },
          ],
        },
      ],
    },
  ],
}

const draft: DoaVersionResponse = { ...published, number: 2, state: 'DRAFT', revision: 0, reviewedBy: null }

function handlers(shown: DoaVersionResponse[]) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(['workflow.doa.manage', 'workflow.doa.approve']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/doa`, () =>
      HttpResponse.json<DoaVersionResponse[]>(shown.map((v) => ({ ...v, rules: null }))),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/:number`, ({ params }) =>
      HttpResponse.json<DoaVersionResponse>(shown.find((v) => String(v.number) === params.number) ?? published),
    ),
    http.get(`${API_ORIGIN}/api/v1/memo-types`, () =>
      HttpResponse.json<MemoTypeOption[]>([
        {
          id: 't1',
          name: 'Credit memo',
          stepUpOnApprove: true,
          hasFields: false,
          numberingMoment: 'ON_SUBMIT',
          template: false,
        },
      ]),
    ),
    http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([])),
    http.get(`${API_ORIGIN}/api/v1/authz/roles`, () => HttpResponse.json<Role[]>([])),
  ]
}

describe('delegation of authority', () => {
  it('lists versions and shows the rules of the newest, read-only once published', async () => {
    server.use(...handlers([published]))
    const { container } = renderRoute('/admin/workflow/doa')

    expect(await screen.findByRole('heading', { name: 'Version 1' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Rule 1 · Credit')).toBeInTheDocument()
    expect(screen.getByText('2 approvals from: DMD, AMD')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(partForPath('/admin/workflow/doa')).toBe('admin')
    await expectNoA11yViolations(container)
  }, 20_000)

  it('edits a draft and saves its rules with the revision it was read at', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const matches: (string | null)[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/2`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        bodies.push(await request.json())
        return HttpResponse.json<DoaVersionResponse>({ ...draft, revision: 1 })
      }),
    )
    const { container } = renderRoute('/admin/workflow/doa')

    const name = await screen.findByRole('textbox', { name: /Name/ }, { timeout: 5000 })
    await user.clear(name)
    await user.type(name, 'Large credit')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await screen.findByText('Done.')
    expect(matches).toEqual(['"0"'])
    expect(bodies).toHaveLength(1)
    expect((bodies[0] as { rules: { name: string }[] }).rules[0]?.name).toBe('Large credit')
    await expectNoA11yViolations(container)
  })

  it('scopes a draft rule through its pickers and adds a role to a group', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const unit: OrgUnit = {
      id: 'u1',
      code: 'FIN',
      name: 'Finance',
      legalEntityId: 'le1',
      validFrom: '2026-01-01',
      version: 0,
    }
    const role = { id: 'r1', name: 'Credit officer', grants: 0, permissions: [] } as unknown as Role
    server.use(
      // Before the shared handlers: the first match wins.
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([unit])),
      http.get(`${API_ORIGIN}/api/v1/authz/roles`, () => HttpResponse.json<Role[]>([role])),
      ...handlers([draft, published]),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/2`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<DoaVersionResponse>({ ...draft, revision: 1 })
      }),
    )
    const { container } = renderRoute('/admin/workflow/doa')

    await screen.findByRole('textbox', { name: /Name/ }, { timeout: 5000 })
    // Memo types, units and roles are Comboboxes; the member kind is a radio group (redesign E02 T6b).
    const [memoType] = screen.getAllByRole('combobox', { name: 'Memo type' })
    await user.click(memoType!)
    await user.click(await screen.findByRole('option', { name: 'Credit memo' }))
    await user.click(screen.getByRole('combobox', { name: 'Initiator’s unit' }))
    await user.click(await screen.findByRole('option', { name: 'Finance' }))
    const subtree = await screen.findByRole('checkbox', { name: 'Include the units below it' })
    expect(subtree).toBeChecked()
    await user.click(subtree)
    const effective = screen.getByRole('textbox', { name: 'Takes effect on' })
    expect(effective).toHaveValue('1 Nov 2026')
    await user.clear(effective)
    await user.type(effective, '01/12/2026{Enter}')
    const kind = screen.getByRole('radiogroup', { name: 'Add a' })
    await user.click(within(kind).getByRole('radio', { name: 'Role' }))
    await user.click(screen.getByRole('combobox', { name: 'Role' }))
    await user.click(await screen.findByRole('option', { name: 'Credit officer' }))
    await user.click(screen.getByRole('button', { name: 'Add member' }))
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await screen.findByText('Done.')
    const saved = bodies[0] as { effectiveFrom: string; rules: Record<string, unknown>[] }
    expect(saved.effectiveFrom).toBe('2026-12-01')
    expect(saved.rules[0]).toMatchObject({ memoTypeId: 't1', unitId: 'u1', includeSubtree: false })
    expect((saved.rules[0]?.groups as { of: unknown[] }[])[0]?.of).toContainEqual({
      kind: 'role',
      roleId: 'r1',
      unit: 'initiator',
    })
  }, 20_000)

  it('simulates who would approve a memo', async () => {
    server.use(
      ...handlers([published]),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/doa/simulate`, () =>
        HttpResponse.json<DoaSimulationResponse>({
          version: 1,
          rule: 0,
          ruleName: 'Credit',
          groups: [{ needed: 2, people: [{ id: 'u6', name: 'Dave DMD' }], members: [] }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/admin/workflow/doa')

    await user.click(await screen.findByRole('button', { name: 'Simulate' }, { timeout: 5000 }))
    expect(screen.getByText('Choose the initiator.')).toBeInTheDocument()
  })
})

describe('queues and substitutions', () => {
  it('lists queues with their members', async () => {
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['workflow.queues.manage']),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/queues`, () =>
        HttpResponse.json<QueueResponse[]>([
          {
            key: 'credit-desk',
            name: 'Credit desk',
            version: 0,
            members: [{ user: { id: 'u2', name: 'Bob' } }, { positionId: 'p1', positionTitle: 'DMD' }],
          },
        ]),
      ),
    )
    const { container } = renderRoute('/admin/workflow/queues')

    expect(await screen.findByText('Credit desk', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Bob, DMD')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // The member kind is a radio group (redesign E02 T6b); switching it starts the member picker again.
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add queue' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add queue' })
    const kind = within(dialog).getByRole('radiogroup', { name: 'Add a' })
    expect(within(kind).getByRole('radio', { name: 'Person' })).toBeChecked()
    await user.click(within(kind).getByRole('radio', { name: 'Position' }))
    expect(within(kind).getByRole('radio', { name: 'Position' })).toBeChecked()
    expect(within(dialog).getByRole('combobox', { name: 'Member' })).toBeInTheDocument()
    await expectNoA11yViolations(dialog)
  })

  it('checks a new queue on the form and shows a taken key under its field (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['workflow.queues.manage']),
      csrfHandler(),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/queues`, () => HttpResponse.json<QueueResponse[]>([])),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/queues`, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'KEY_TAKEN' },
          { status: 409 },
        )
      }),
    )
    renderRoute('/admin/workflow/queues')

    await user.click(await screen.findByRole('button', { name: 'Add queue' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Add queue' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    // Both fields say so, focus is on the first, the button stays enabled and nothing was sent.
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(within(dialog).getByRole('textbox', { name: /^Key/ })).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(sent).toHaveLength(0)

    await user.type(within(dialog).getByRole('textbox', { name: /^Key/ }), 'Credit Desk')
    expect(
      await within(dialog).findByText('Lower case letters, digits and dashes, starting with a letter.'),
    ).toBeInTheDocument()
    await user.clear(within(dialog).getByRole('textbox', { name: /^Key/ }))
    await user.type(within(dialog).getByRole('textbox', { name: /^Key/ }), 'credit-desk')
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Credit desk')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await within(dialog).findByText('A queue with this key exists.')).toBeInTheDocument()
    expect(sent).toEqual([{ key: 'credit-desk', name: 'Credit desk', members: [] }])
    expect(within(dialog).getByRole('textbox', { name: /^Key/ })).toHaveValue('credit-desk')
    await expectNoA11yViolations(dialog)
  })

  it('asks for both people before adding a substitution (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['workflow.tasks.reassign']),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/substitutions`, () =>
        HttpResponse.json<SubstitutionResponse[]>([]),
      ),
    )
    renderRoute('/admin/workflow/substitutions')

    await user.click(await screen.findByRole('button', { name: 'Add substitution' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Add substitution' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(within(dialog).getByRole('combobox', { name: /^Person away/ })).toHaveFocus()
    await expectNoA11yViolations(dialog)
  })

  it('lists substitutions and ends one', async () => {
    const user = userEvent.setup()
    const ended: string[] = []
    const row: SubstitutionResponse = {
      id: 's1',
      principal: { id: 'u2', name: 'Bob Away' },
      substitute: { id: 'u3', name: 'Carol Cover' },
      validFrom: '2026-01-01',
      validTo: null,
      reason: 'Annual leave',
    }
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['workflow.tasks.reassign']),
      csrfHandler(),
      http.get(`${API_ORIGIN}/api/v1/admin/workflow/substitutions`, () =>
        HttpResponse.json<SubstitutionResponse[]>([row]),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/substitutions/s1/end`, () => {
        ended.push('s1')
        return HttpResponse.json<SubstitutionResponse>({ ...row, validTo: '2026-11-13' })
      }),
    )
    const { container } = renderRoute('/admin/workflow/substitutions')

    const cell = await screen.findByText('Carol Cover', {}, { timeout: 5000 })
    const table = cell.closest('table') as HTMLElement
    expect(within(table).getByText('In force')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(table).getByRole('button', { name: 'End today' }))
    await screen.findByText('Done.')
    expect(ended).toEqual(['s1'])
  })
})
