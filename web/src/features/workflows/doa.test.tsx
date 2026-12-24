import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  BuilderCatalogue,
  ClassificationLevel,
  DoaSimulationResponse,
  DoaVersionResponse,
  MemoTypeOption,
  OrgUnit,
  Role,
  SubstitutionResponse,
} from '@/api/generated/types.gen'
import { partForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { expectFocused } from '@/test/focus'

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
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([
        { id: 'l0', rank: 0, name: 'Internal', version: 0 },
        { id: 'l1', rank: 1, name: 'Confidential', version: 0 },
        { id: 'l2', rank: 2, name: 'Secret', version: 0 },
      ]),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow-builder/catalogue`, () =>
      HttpResponse.json<BuilderCatalogue>({
        subjectTypes: [
          {
            type: 'memo',
            attributes: [
              { name: 'classificationRank', type: 'int' },
              { name: 'amount', type: 'double' },
            ],
            slots: [],
            kinds: [{ id: 't1', name: 'Credit memo' }],
          },
        ],
        roles: [],
        queues: [],
        fragments: [],
        stepTypes: [],
      }),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/roles`, () => HttpResponse.json<Role[]>([])),
  ]
}

describe('delegation of authority', () => {
  it('lists the versions and shows the one in force read-only, its groups with who holds each position', async () => {
    server.use(...handlers([published]))
    const { container } = renderRoute('/admin/workflow/doa')

    expect(await screen.findByRole('heading', { name: 'Version 1' })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Versions, newest first' })
    expect(within(table).getByRole('button', { name: 'Open version 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('Published · in force').length).toBeGreaterThan(0)
    expect(await screen.findByText('In force since 1 Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('Rule 1 · Credit')).toBeInTheDocument()
    expect(await screen.findByText('Classification is at least Confidential')).toBeInTheDocument()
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
    const name = await screen.findByRole('textbox', { name: /Name/ })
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

  it('checks the rules on Save: nothing typed is changed, each problem under its field, nothing sent', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow/doa/versions/2`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<DoaVersionResponse>({ ...draft, revision: 1 })
      }),
    )
    renderRoute('/admin/workflow/doa')

    const name = await screen.findByRole('textbox', { name: /Name/ })
    await user.clear(name)
    const needed = screen.getByRole('spinbutton', { name: 'Approvals needed' })
    await user.clear(needed)
    await user.type(needed, '0')
    // No error before Save (owner feedback 2026-12-19), and the 0 stays.
    expect(screen.queryByText('Required.')).not.toBeInTheDocument()
    expect(needed).toHaveValue(0)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Rule 1: Required.')).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    await expectFocused(name)
    expect(needed).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Rule 1, group 1: Between 1 and 20.')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
    // Checked again as the rules change.
    await user.type(name, 'Large credit')
    expect(name).not.toHaveAttribute('aria-invalid')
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

    await screen.findByRole('textbox', { name: /Name/ })
    // Memo types, units and roles are Comboboxes; the member kind is a radio group (redesign E02 T6b).
    const [memoType] = screen.getAllByRole('combobox', { name: 'Memo type' })
    await user.click(memoType!)
    await user.click(await screen.findByRole('option', { name: 'Credit memo' }))
    await user.click(screen.getByRole('combobox', { name: 'Initiator’s unit' }))
    await user.click(await screen.findByRole('option', { name: 'Finance' }))
    const subtree = await screen.findByRole('checkbox', { name: 'Include the units below it' })
    expect(subtree).toBeChecked()
    await user.click(subtree)
    // The condition is built from names, and can be taken off (feature updates, item 20).
    const only = screen.getByRole('checkbox', { name: 'Only memos that meet a condition' })
    expect(only).toBeChecked()
    await user.click(only)
    expect(screen.queryByRole('combobox', { name: 'Compare' })).not.toBeInTheDocument()
    await user.click(only)
    await user.click(await screen.findByRole('combobox', { name: 'Compare' }))
    await user.click(await screen.findByRole('option', { name: 'Amount' }))
    await user.click(screen.getByRole('combobox', { name: 'Comparison' }))
    await user.click(await screen.findByRole('option', { name: 'is at least' }))
    await user.clear(screen.getByRole('spinbutton', { name: 'Value' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Value' }), '5000000')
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
    expect(saved.rules[0]).toMatchObject({
      memoTypeId: 't1',
      unitId: 'u1',
      includeSubtree: false,
      condition: 'item.amount >= 5000000.0',
    })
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

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Submit' }))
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

    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }))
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

    const simulator = await screen.findByRole('region', { name: 'Who approves this?' })
    await user.click(within(simulator).getByRole('button', { name: 'Simulate' }))
    expect(await within(simulator).findByText('Required.')).toBeInTheDocument()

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

// Queues have their own tests in queues.test.tsx (redesign E07 T9).
describe('substitutions', () => {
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

    await user.click((await screen.findAllByRole('button', { name: 'Add substitution' }))[0]!)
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

    const cell = await screen.findByRole('rowheader', { name: 'Bob Away substituted by Carol Cover' })
    const tr = cell.closest('tr') as HTMLElement
    expect(within(tr).getByText('In force')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    // Ending is in the row's menu and asks first (redesign E07 T9).
    await user.click(within(tr).getByRole('button', { name: 'Actions for Bob Away and Carol Cover' }))
    await user.click(await screen.findByRole('menuitem', { name: /End today/ }))
    const dialog = await screen.findByRole('dialog', { name: 'End Carol Cover substituting for Bob Away today?' })
    expect(ended).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'End today' }))
    await screen.findByText('Done.')
    expect(ended).toEqual(['s1'])
  })
})
