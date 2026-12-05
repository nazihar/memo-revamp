import { screen, waitFor, within } from '@testing-library/react'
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
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const published: DoaVersionResponse = {
  number: 1,
  state: 'PUBLISHED',
  effectiveFrom: '2026-11-01',
  revision: 4,
  submittedBy: { id: 'u2', name: 'Maker Mo' },
  reviewedBy: { id: 'u3', name: 'Checker Cy' },
  publishedAt: '2026-10-30T09:00:00Z',
  positions: { p1: 'DMD', p2: 'AMD' },
  // E07-b: who holds each position today; AMD is vacant.
  holders: { p1: { id: 'u6', name: 'Dina Director' } },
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
const inReview: DoaVersionResponse = {
  ...published,
  number: 2,
  state: 'IN_REVIEW',
  effectiveFrom: '2026-12-01',
  revision: 1,
  reviewedBy: null,
  submittedAt: '2026-11-16T09:00:00Z',
}

function handlers(shown: DoaVersionResponse[]) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(['workflow.doa.manage', 'workflow.doa.approve']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/doa`, () =>
      HttpResponse.json<DoaVersionResponse[]>(shown.map((v) => ({ ...v, rules: null, holders: {} }))),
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
  it('lists the versions and shows the one in force read-only, its groups with who holds each position', async () => {
    server.use(...handlers([published]))
    const { container } = renderRoute('/admin/workflow/doa')

    expect(await screen.findByRole('heading', { name: 'Version 1' }, { timeout: 5000 })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Versions, newest first' })
    expect(within(table).getByRole('button', { name: 'Showing version 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('Published · in force').length).toBeGreaterThan(0)
    expect(screen.getByText('In force since 1 Nov 2026.')).toBeInTheDocument()
    expect(screen.getByText('Rule 1 · Credit')).toBeInTheDocument()
    expect(screen.getByText('2 approvals')).toBeInTheDocument()
    expect(screen.getByText('Dina Director')).toBeInTheDocument()
    expect(screen.getByText('Vacant')).toBeInTheDocument()
    // Read-only: no Change, no Save; the shell offers a new draft.
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New draft' })).toBeInTheDocument()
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

    // The draft opens with its first rule open for change.
    const name = await screen.findByRole('textbox', { name: /Name/ }, { timeout: 5000 })
    await user.clear(name)
    await user.type(name, 'Large credit')
    expect(screen.getByText('Unsaved changes. Save before submitting.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(matches).toEqual(['"0"'])
    expect(bodies).toHaveLength(1)
    expect((bodies[0] as { rules: { name: string }[] }).rules[0]?.name).toBe('Large credit')
    await expectNoA11yViolations(container)

    // Done closes the rule to its summary.
    await user.click(screen.getByRole('button', { name: 'Done with Rule 1' }))
    expect(screen.queryByRole('textbox', { name: /Name/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change Rule 1' })).toHaveAttribute('aria-expanded', 'false')
  }, 20_000)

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
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    const saved = bodies[0] as { effectiveFrom: string; rules: Record<string, unknown>[] }
    expect(saved.effectiveFrom).toBe('2026-12-01')
    expect(saved.rules[0]).toMatchObject({ memoTypeId: 't1', unitId: 'u1', includeSubtree: false })
    expect((saved.rules[0]?.groups as { of: unknown[] }[])[0]?.of).toContainEqual({
      kind: 'role',
      roleId: 'r1',
      unit: 'initiator',
    })
  }, 20_000)

  it('names the rule and the group of a problem the server finds on submit', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([draft, published]),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/2/submit`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Invalid',
            status: 400,
            errors: [{ field: 'rules/0/groups/0/of', code: 'REQUIRED', message: 'At least one member.' }],
          },
          { status: 400 },
        ),
      ),
    )
    renderRoute('/admin/workflow/doa')

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }, { timeout: 5000 }))
    expect(await screen.findByText('Rule 1, group 1: At least one member.')).toBeInTheDocument()
  }, 20_000)

  it('a version in review: approving on a date another version has is refused in the dialog', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([inReview, published]),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/2/approve`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', title: 'Refused', status: 409, reason: 'EFFECTIVE_DATE_TAKEN' },
          { status: 409 },
        ),
      ),
    )
    renderRoute('/admin/workflow/doa?version=2')

    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish version 2?' })
    expect(
      within(dialog).getByText(
        'It takes effect on 1 Dec 2026. Memos started before then keep version 1. You may be asked to confirm it is you.',
      ),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }))
    expect(await within(dialog).findByText('Another version takes effect on that date.')).toBeInTheDocument()
  }, 20_000)

  it('simulates who would approve a memo, with who acts for a holder who is away (X6)', async () => {
    const asked: unknown[] = []
    server.use(
      ...handlers([published]),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'u9', displayName: 'Ina Initiator', email: 'ina@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/doa/simulate`, async ({ request }) => {
        asked.push(await request.json())
        return HttpResponse.json<DoaSimulationResponse>({
          version: 1,
          rule: 0,
          ruleName: 'Credit',
          groups: [
            {
              needed: 1,
              people: [{ id: 'u7', name: 'Nusrat Jahan' }],
              members: [
                {
                  kind: 'POSITION',
                  id: 'p1',
                  title: 'Head of Credit',
                  holder: { id: 'u6', name: 'Arif Rahman' },
                  onRoute: false,
                  substitute: { person: { id: 'u7', name: 'Nusrat Jahan' }, until: '2026-11-25' },
                },
                { kind: 'POSITION', id: 'p2', title: 'AMD', holder: null, onRoute: false },
              ],
            },
          ],
        })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/admin/workflow/doa')

    const simulator = await screen.findByRole('region', { name: 'Who approves this?' }, { timeout: 5000 })
    await user.click(within(simulator).getByRole('button', { name: 'Simulate' }))
    expect(within(simulator).getByText('Choose the initiator.')).toBeInTheDocument()

    await typeInPicker(user, within(simulator).getByRole('combobox', { name: /^Initiator/ }), 'Ina')
    await user.click(await screen.findByRole('option', { name: /Ina Initiator/ }))
    await user.click(within(simulator).getByRole('button', { name: 'Simulate' }))
    expect(
      await within(simulator).findByText('Nusrat Jahan, acting for Arif Rahman until 25 Nov 2026'),
    ).toBeInTheDocument()
    expect(within(simulator).getByText('Group 1 · 1 approval from: Head of Credit, AMD')).toBeInTheDocument()
    expect(within(simulator).getByText('Vacant')).toBeInTheDocument()
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ subjectType: 'memo', initiatorId: 'u9' })
  }, 20_000)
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
