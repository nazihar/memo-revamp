import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  ClassificationLevel,
  DefinitionChoice,
  MemoType,
  MemoTypeTemplateView,
  MemoTypeVersionResponse,
  NumberRegisterView,
  NumberSeriesView,
  NumberingPreview,
} from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { againstVersion, typeChanges } from './changes'
import { settingsOf } from './settings'

const type: MemoType = {
  id: 't1',
  name: 'Credit proposal',
  code: 'CP',
  active: true,
  publishedVersion: 1,
  definitionKey: 'sequential-approval',
  routePolicy: 'INITIATOR_DEFINED',
  stepUpOnApprove: true,
  doaCheck: false,
  allowedApprovers: {},
  allowedNames: {},
  version: 3,
  pending: { number: 2, state: 'IN_REVIEW', submittedBy: { id: 'u2', name: 'Maker Mo' } },
}

const leave: MemoType = {
  ...type,
  id: 't2',
  name: 'Leave request',
  code: 'LV',
  active: false,
  publishedVersion: null,
  pending: null,
}

const published: MemoTypeVersionResponse = {
  number: 1,
  state: 'PUBLISHED',
  revision: 4,
  name: 'Credit proposal',
  code: 'CP',
  definitionKey: 'sequential-approval',
  routePolicy: 'INITIATOR_DEFINED',
  allowedApprovers: {},
  allowedNames: {},
  doaCheck: false,
  stepUpOnApprove: true,
  fields: [
    {
      key: 'amount',
      label: 'Facility amount',
      type: 'AMOUNT',
      required: true,
      attribute: true,
      inbox: false,
      rules: { currencies: ['BDT', 'USD'] },
    },
  ],
  raiseScope: {},
  numbering: {
    series: 'credit',
    parts: [
      { kind: 'TEXT', text: 'CR/' },
      { kind: 'SEQUENCE', digits: 4 },
    ],
    reset: 'NEVER',
    countPer: 'SERIES',
    moment: 'ON_SUBMIT',
    fyStartMonth: 7,
  },
  attachmentRules: { required: false, min: 0 },
  createdAt: '2026-11-14T08:00:00Z',
  publishedAt: '2026-11-15T08:00:00Z',
  reviewedBy: { id: 'u3', name: 'Checker Chandra' },
}

const draft: MemoTypeVersionResponse = {
  ...published,
  number: 2,
  state: 'DRAFT',
  revision: 0,
  publishedAt: null,
  reviewedBy: null,
}
const inReview: MemoTypeVersionResponse = {
  ...draft,
  state: 'IN_REVIEW',
  submittedBy: { id: 'u2', name: 'Maker Mo' },
  submittedAt: '2026-11-17T10:00:00Z',
}

const noTemplate: MemoTypeTemplateView = { available: [], owner: 'memo-type:t1', template: null }

function handlers(
  versions: () => MemoTypeVersionResponse[],
  permissions = ['memo.types.manage', 'memo.types.approve'],
  types: MemoType[] = [type],
) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types`, () => HttpResponse.json<MemoType[]>(types)),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions`, () => HttpResponse.json(versions())),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/:number`, ({ params }) =>
      HttpResponse.json(versions().find((v) => String(v.number) === params.number) ?? published),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/:number/template`, () =>
      HttpResponse.json<MemoTypeTemplateView>(noTemplate),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([{ id: 'l0', name: 'Internal', rank: 0 } as ClassificationLevel]),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types/definitions`, () =>
      HttpResponse.json<DefinitionChoice[]>([
        { key: 'sequential-approval', name: 'Sequential approval', routed: true },
      ]),
    ),
    http.post(`${API_ORIGIN}/api/v1/admin/memo-types/numbering/preview`, () =>
      HttpResponse.json<NumberingPreview>({ samples: ['CR/0001', 'CR/0001'], problems: [] }),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/roles`, () => HttpResponse.json([])),
  ]
}

describe('what a memo-type version changes (redesign E07 T5)', () => {
  it('compares a draft with the published version, and a published one with the version before', () => {
    const versions = [{ ...draft, number: 3 }, published, { ...published, number: 1, state: 'RETIRED' as const }]
    expect(againstVersion([draft, published], 2)).toBe(1)
    expect(
      againstVersion(
        [
          { number: 2, state: 'PUBLISHED' },
          { number: 1, state: 'RETIRED' },
        ],
        2,
      ),
    ).toBe(1)
    expect(againstVersion([{ number: 1, state: 'DRAFT' }], 1)).toBeUndefined()
    expect(againstVersion(versions, 3)).toBe(1)
  })

  it('lists a renamed field once, a reordering not at all, and each numbering part on its own', () => {
    const before = settingsOf({
      ...published,
      fields: [
        ...published.fields,
        { key: 'tenor', label: 'Tenor', type: 'NUMBER', required: false, attribute: false, inbox: false, rules: {} },
      ],
    })
    const after = {
      ...before,
      fields: [{ ...before.fields[1]!, label: 'Tenor in months' }, before.fields[0]!],
      numbering: { ...before.numbering, series: 'credit-2' },
    }
    expect(typeChanges(before, after).map((c) => [c.id, c.kind])).toEqual([
      ['field:tenor', 'changed'],
      ['numbering:series', 'changed'],
    ])
  })
})

describe('memo types (Phase 3 E01 T6; redesign E07 T5)', () => {
  it('lists types in tabs with counts, narrows by name or code, and says when nothing matches', async () => {
    const user = userEvent.setup()
    server.use(...handlers(() => [published], undefined, [type, leave]))
    const { container } = renderRoute('/admin/memo-types')

    const row = await screen.findByRole('row', { name: /Credit proposal/ }, { timeout: 5000 })
    const cells = within(row)
    expect(cells.getByText('CP')).toBeInTheDocument()
    expect(cells.getByText('v1')).toBeInTheDocument()
    expect(cells.getByText('Version 2 in review, submitted by Maker Mo')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'In use 1' })).toBeInTheDocument()
    expect(screen.getByText(/^2 memo types\./)).toBeInTheDocument()
    expect(partsForPath('/admin/memo-types')).toContain('memoAdmin')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'Switched off 1' }))
    expect(screen.getByRole('row', { name: /Leave request/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /Credit proposal/ })).not.toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Filter memo types' }), 'zz')
    expect(screen.getByText('No memo type matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear the filter' }))
    expect(screen.getByRole('row', { name: /Leave request/ })).toBeInTheDocument()
  }, 20_000)

  it('switching off the last type in use is refused inside its confirmation', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    server.use(
      ...handlers(() => [published], undefined, [type, leave]),
      http.put(`${API_ORIGIN}/api/v1/admin/memo-types/t1/active`, async ({ request }) => {
        sent.push({ ifMatch: request.headers.get('If-Match'), body: await request.json() })
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'LAST_ACTIVE' },
          { status: 409 },
        )
      }),
    )
    const { container } = renderRoute('/admin/memo-types')

    await user.click(await screen.findByRole('button', { name: 'Actions for Credit proposal' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Switch off' }))
    const dialog = await screen.findByRole('dialog', { name: 'Switch off Credit proposal?' })
    expect(within(dialog).getByText(/Memos already written keep it/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Switch off' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('Keep at least one memo type in use.')
    expect(sent).toEqual([{ ifMatch: '"3"', body: { active: false } }])
    await expectNoA11yViolations(container)
    await user.click(within(dialog).getByRole('button', { name: 'Keep' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }, 20_000)

  it('a draft is edited, a field added in its dialog and marked new, the form previewed, and saved behind its revision', async () => {
    const user = userEvent.setup()
    const matches: (string | null)[] = []
    const bodies: { name: string; fields: { key: string; type: string }[] }[] = []
    server.use(
      ...handlers(() => [draft, published]),
      http.put(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2`, async ({ request }) => {
        matches.push(request.headers.get('If-Match'))
        const body = (await request.json()) as MemoTypeVersionResponse
        bodies.push(body)
        return HttpResponse.json<MemoTypeVersionResponse>({ ...draft, ...body, revision: 1 })
      }),
    )
    const { container } = renderRoute('/admin/memo-types/t1?version=2')

    expect(await screen.findByRole('combobox', { name: 'Version' }, { timeout: 5000 })).toHaveTextContent(
      'Version 2 · Draft',
    )
    const name = screen.getByRole('textbox', { name: /Name/ })
    await user.clear(name)
    await user.type(name, 'Credit proposals')
    expect(screen.getByText('Unsaved changes. Save before submitting.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Form' }))
    // The preview shows the form as authors see it.
    const preview = screen.getByRole('region', { name: 'Preview' })
    expect(within(preview).getByRole('textbox', { name: /Facility amount/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add field' })
    await user.type(within(dialog).getByRole('textbox', { name: /Label/ }), 'Customer name')
    expect(within(dialog).getByRole('textbox', { name: /Key/ })).toHaveValue('customerName')
    await user.click(within(dialog).getByRole('button', { name: 'Keep field' }))
    const fields = screen.getByRole('region', { name: 'Fields' })
    expect(within(fields).getByText('Customer name')).toBeInTheDocument()
    expect(within(fields).getByText('Added in this version')).toBeInTheDocument()
    expect(within(preview).getByRole('textbox', { name: /Customer name/ })).toBeInTheDocument()
    // Changes counts the two changes against version 1.
    expect(screen.getByRole('tab', { name: 'Changes 2' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(matches).toEqual(['"0"'])
    expect(bodies[0]?.name).toBe('Credit proposals')
    expect(bodies[0]?.fields.map((f) => f.key)).toEqual(['amount', 'customerName'])
  }, 30_000)

  it('submitting a draft whose template is not previewed is refused in the bar', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(() => [draft, published]),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/submit`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'TEMPLATE_NOT_PREVIEWED' },
          { status: 409 },
        ),
      ),
    )
    renderRoute('/admin/memo-types/t1?version=2')
    await user.click(await screen.findByRole('button', { name: 'Submit for review' }, { timeout: 5000 }))
    const bar = await screen.findByRole('alert')
    expect(bar).toHaveTextContent('Preview the template before submitting the version. It is on the Form tab.')
  }, 20_000)

  it('a new memo type is checked in its dialog, and a taken code is refused under its field (redesign E02 T6b)', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(() => [published]),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-types`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            errors: [{ field: 'code', code: 'TAKEN', message: 'This code is taken.' }],
          },
          { status: 400 },
        ),
      ),
    )
    const { container } = renderRoute('/admin/memo-types')

    await user.click(await screen.findByRole('button', { name: 'New memo type' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New memo type' })
    expect(within(dialog).getByText(/It starts as a draft/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Create draft' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Create draft' })).toBeEnabled()

    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Leave request')
    await user.type(within(dialog).getByRole('textbox', { name: /Code/ }), 'lr')
    expect(within(dialog).getByRole('textbox', { name: /Code/ })).toHaveValue('LR')
    await user.click(within(dialog).getByRole('button', { name: 'Create draft' }))
    expect(await within(dialog).findByText('This code is taken.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /Code/ })).toHaveFocus()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('the numbering tab shows the server’s sample as an example (D5)', async () => {
    const user = userEvent.setup()
    server.use(...handlers(() => [draft, published]))
    renderRoute('/admin/memo-types/t1?version=2')
    await user.click(await screen.findByRole('tab', { name: 'Numbering' }, { timeout: 5000 }))
    const example = screen.getByRole('region', { name: 'Example' })
    // Now and at the start of the next period (a series that never restarts reads the same).
    expect(await within(example).findAllByText('CR/0001', {}, { timeout: 3000 })).toHaveLength(2)
    expect(within(example).getByText(/they are not the next numbers/)).toBeInTheDocument()
  }, 20_000)

  it('a reviewer opens on Changes, sees a renamed field before and after, and approves with a remark', async () => {
    const user = userEvent.setup()
    const approved: unknown[] = []
    const renamed: MemoTypeVersionResponse = {
      ...inReview,
      fields: [{ ...published.fields[0]!, label: 'Loan amount' }],
    }
    server.use(
      ...handlers(() => [renamed, published]),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/approve`, async ({ request }) => {
        approved.push(await request.json())
        return HttpResponse.json<MemoTypeVersionResponse>({ ...renamed, state: 'PUBLISHED' })
      }),
    )
    const { container } = renderRoute('/admin/memo-types/t1?version=2')

    const table = await screen.findByRole('table', { name: 'Changes in this version' }, { timeout: 5000 })
    const row = within(table).getByRole('row', { name: /Field “Loan amount”/ })
    expect(within(row).getByText('Changed')).toBeInTheDocument()
    expect(within(row).getByText(/^“Facility amount”/)).toBeInTheDocument()
    expect(within(row).getByText(/^“Loan amount”/)).toBeInTheDocument()
    expect(screen.getByText('What version 2 changes compared with version 1.')).toBeInTheDocument()
    // In review nothing can change.
    expect(screen.getByText('In review: nothing can change until it is published or sent back.')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Send back' }))
    const back = await screen.findByRole('dialog', { name: 'Send version 2 back?' })
    await user.click(within(back).getByRole('button', { name: 'Send back' }))
    expect(within(back).getByText('Say what needs to change.')).toBeInTheDocument()
    await user.click(within(back).getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'Approve and publish' }))
    const publish = await screen.findByRole('dialog', { name: 'Publish version 2?' })
    await user.type(within(publish).getByRole('textbox', { name: /Remark/ }), 'Fine')
    await user.click(within(publish).getByRole('button', { name: 'Approve and publish' }))
    await screen.findByText('Done.')
    expect(approved).toEqual([{ remark: 'Fine' }])
  }, 30_000)

  it('a published version is read-only; New draft opens a draft that can change, and Changes says "No changes."', async () => {
    const user = userEvent.setup()
    let versions = [published]
    server.use(
      ...handlers(() => versions, undefined, [{ ...type, pending: null }]),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions`, () => {
        versions = [draft, published]
        return HttpResponse.json<MemoTypeVersionResponse>(draft)
      }),
    )
    const { container } = renderRoute('/admin/memo-types/t1')

    expect(await screen.findByRole('combobox', { name: 'Version' }, { timeout: 5000 })).toHaveTextContent(
      'Version 1 · Published',
    )
    expect(screen.getByText('Only a draft can change. Start a new draft to change it.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Add a unit' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Form' }))
    expect(screen.queryByRole('button', { name: 'Add field' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Facility amount' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'New draft' }))
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Version' })).toHaveTextContent('Version 2 · Draft')
    })
    await user.click(screen.getByRole('tab', { name: 'Settings' }))
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeEnabled()
    await user.click(screen.getByRole('tab', { name: 'Changes' }))
    expect(await screen.findByText('No changes.')).toBeInTheDocument()
  }, 30_000)

  it('a published field’s key stays as it is in the field dialog', async () => {
    const user = userEvent.setup()
    server.use(...handlers(() => [draft, published]))
    renderRoute('/admin/memo-types/t1?version=2')
    await user.click(await screen.findByRole('tab', { name: 'Form' }, { timeout: 5000 }))
    await user.click(screen.getByRole('button', { name: 'Edit Facility amount' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit field' })
    expect(within(dialog).getByText(/Rules use its key, so it cannot change once published/)).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /Key/ })).toBeDisabled()
  }, 20_000)

  it('the numbering register shows void numbers and whether any number is missing', async () => {
    server.use(
      ...handlers(() => [published], ['memo.types.approve']),
      http.get(`${API_ORIGIN}/api/v1/admin/memo-numbering`, () =>
        HttpResponse.json<NumberSeriesView[]>([
          {
            series: 'credit',
            types: [{ id: 't1', name: 'Credit proposal' }],
            counters: [{ period: 'ALL', scope: '', lastNumber: 2, startedByAdmin: false }],
          },
        ]),
      ),
      http.get(`${API_ORIGIN}/api/v1/admin/memo-numbering/credit/register`, () =>
        HttpResponse.json<NumberRegisterView>({
          series: 'credit',
          period: 'ALL',
          scope: '',
          lastNumber: 2,
          entries: [
            {
              number: 'CR/0001',
              sequence: 1,
              memoId: 'm1',
              status: 'APPROVED',
              void: false,
              subject: 'Working capital',
            },
            { number: 'CR/0002', sequence: 2, memoId: 'm2', status: 'WITHDRAWN', void: true },
          ],
          missing: [],
          missingFormatted: [],
          missingCount: 0,
        }),
      ),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/admin/memo-numbering')
    expect(await screen.findByText('Used by: Credit proposal', {}, { timeout: 5000 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Register' }))
    expect(await screen.findByText('Complete: every number up to the last has its memo.')).toBeInTheDocument()
    expect(screen.getByText('Void')).toBeInTheDocument()
    expect(screen.getByText('Not visible to you')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set a starting number' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a starting number the server refuses shows in the dialog’s Not done alert (redesign E02 T6b)', async () => {
    server.use(
      ...handlers(() => [published], ['memo.types.approve']),
      http.get(`${API_ORIGIN}/api/v1/admin/memo-numbering`, () =>
        HttpResponse.json<NumberSeriesView[]>([
          {
            series: 'credit',
            types: [{ id: 't1', name: 'Credit proposal' }],
            counters: [{ period: 'ALL', scope: '', lastNumber: 2, startedByAdmin: false }],
          },
        ]),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-numbering/credit/start`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'ALREADY_STARTED' },
          { status: 409 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/admin/memo-numbering')
    await user.click(await screen.findByRole('button', { name: 'Set a starting number' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Set a starting number' })
    await user.click(within(dialog).getByRole('button', { name: 'Set' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    await user.type(within(dialog).getByRole('textbox', { name: /^Period/ }), '2026')
    await user.type(within(dialog).getByRole('textbox', { name: /^First number/ }), '100')
    await user.click(within(dialog).getByRole('button', { name: 'Set' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('This counter has given numbers already')
    expect(within(dialog).getByRole('textbox', { name: /^Period/ })).toHaveValue('2026')
  }, 20_000)
})
