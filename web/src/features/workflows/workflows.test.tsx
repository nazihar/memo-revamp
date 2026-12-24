import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeAll, describe, expect, it } from 'vitest'
import type {
  ClassificationLevel,
  DefinitionResponse,
  DefinitionSummary,
  DirectorySearchResult,
  MigrationResponse,
  SimulationResponse,
  ValidationResponse,
  VersionResponse,
} from '@/api/generated/types.gen'
import { partForPath, partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { installReactFlowStubs } from '@/test/react-flow'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { versionShown } from '@/test/version'
import { typeInPicker } from '@/test/picker'

const MANAGE = 'workflow.definitions.manage'
const APPROVE = 'workflow.definitions.approve'

const summary: DefinitionSummary = {
  key: 'purchase',
  name: 'Purchase approval',
  description: 'Purchases above the budget line',
  fragment: false,
  builtIn: false,
  publishedVersion: 1,
  openVersion: { number: 2, state: 'IN_REVIEW', submittedBy: { id: 'u2', name: 'Maker Mo' } },
}

const fragment: DefinitionSummary = {
  key: 'legal-opinion',
  name: 'Legal opinion',
  fragment: true,
  builtIn: false,
  publishedVersion: 1,
}
const builtIn: DefinitionSummary = {
  key: 'simple',
  name: 'Simple approval',
  description: 'The approvers the author chooses, one after the other.',
  fragment: false,
  builtIn: true,
  publishedVersion: 1,
}

const definition: DefinitionResponse = {
  definition: summary,
  versions: [
    { number: 2, state: 'IN_REVIEW', submittedBy: { id: 'u2', name: 'Maker Mo' } },
    {
      number: 1,
      state: 'PUBLISHED',
      submittedBy: { id: 'u2', name: 'Maker Mo' },
      reviewedBy: { id: 'u3', name: 'Checker Cy' },
    },
  ],
}

const version = (number: number, state: VersionResponse['version']['state']): VersionResponse => ({
  id: `v${String(number)}`,
  key: 'purchase',
  version: { number, state },
  revision: 3,
  body: { schemaVersion: 2, start: 'route', steps: [{ id: 'route', type: 'route', next: 'end' }] },
  problems: [],
  labels: {},
})

function handlers(
  permissions: string[],
  shown: VersionResponse = version(2, 'IN_REVIEW'),
  detail: DefinitionResponse = definition,
) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow-definitions`, () =>
      HttpResponse.json<DefinitionSummary[]>([summary, fragment, builtIn]),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase`, () =>
      HttpResponse.json<DefinitionResponse>(detail),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/:number`, () =>
      HttpResponse.json<VersionResponse>(shown),
    ),
  ]
}

describe('workflow definitions', () => {
  beforeAll(installReactFlowStubs)

  it('lists definitions with their published and open versions', async () => {
    server.use(...handlers([MANAGE]))
    const { container } = renderRoute('/admin/workflows')

    const link = await screen.findByRole('link', { name: 'Purchase approval' })
    expect(link).toHaveAttribute('href', '/admin/workflows/purchase')
    const row = link.closest('tr')
    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getByText('Version 1')).toBeInTheDocument()
    expect(within(row as HTMLElement).getByText('Version 2 · In review')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New workflow' })).toBeInTheDocument()
    expect(screen.getByText('Memos keep the version they started on.')).toBeInTheDocument()
    expect(screen.getByText('Built-in')).toBeInTheDocument()
    // No "Import a file" in the list (design D10): Import is in the builder's draft bar.
    expect(screen.queryByRole('button', { name: 'Import a file' })).toBeNull()
    await expectNoA11yViolations(container)
  })

  it('narrows the list by tab and by name or key, and says when nothing matches', async () => {
    const user = userEvent.setup()
    server.use(...handlers([MANAGE]))
    renderRoute('/admin/workflows')

    await screen.findByRole('link', { name: 'Purchase approval' })
    await user.click(screen.getByRole('tab', { name: /^Sub-workflows \d+$/ }))
    expect(screen.getByRole('link', { name: 'Legal opinion' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Purchase approval' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Changes in progress 1' }))
    expect(screen.getByRole('link', { name: 'Purchase approval' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Legal opinion' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: /^All \d+$/ }))
    await user.type(screen.getByRole('searchbox', { name: 'Search workflows' }), 'SIMPLE')
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Simple approval' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Purchase approval' })).toBeNull()
    await user.type(screen.getByRole('searchbox', { name: 'Search workflows' }), 'x')
    expect(await screen.findByText('No workflow matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('link', { name: 'Purchase approval' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Actions for Purchase approval' }))
    expect(await screen.findByRole('menuitem', { name: 'Open' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Export' })).toBeInTheDocument()
  })

  it('offers a reviewer the decision on a version in review, and says why the submitter may not decide', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([APPROVE]),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/2/send-back`, () =>
        HttpResponse.json(
          { type: 'https://memo.example/problems/conflict', status: 409, reason: 'SAME_PERSON', detail: 'x' },
          { status: 409 },
        ),
      ),
    )
    renderRoute('/admin/workflows/purchase')

    // The shell's bar for a version in review (redesign E07 T7): Send back and Approve and publish, no Save.
    const bar = await screen.findByText(/Check the changes, then publish it or send it back\.$/)
    expect(screen.getByRole('button', { name: 'Approve and publish' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(bar).toBeInTheDocument()
    expect(await versionShown()).toBe('Version 2 · In review')
    expect(screen.getByText(/^In review: nothing can change until it is published or sent back\./)).toBeInTheDocument()
    // A reviewer opens a version in review on its changes against the published one (E06 T7); this fixture has none.
    expect(screen.getByRole('tab', { name: 'Changes' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('Nothing changed between these versions.')).toBeInTheDocument()
    // The diagram and the Steps view say the same in words.
    await user.click(screen.getByRole('tab', { name: 'Diagram' }))
    expect(screen.getByRole('group', { name: 'Workflow diagram' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Steps' }))
    const steps = screen.getByRole('list', { name: 'Steps, in the order they are written' })
    expect(within(steps).getByRole('heading', { name: '1. route' })).toBeInTheDocument()
    expect(within(steps).getByText('The approvers the initiator chooses')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'JSON' }))
    expect(screen.getByRole('textbox', { name: /Definition/ })).toHaveAttribute('readonly')

    await user.click(screen.getByRole('button', { name: 'Send back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send version 2 back?' })
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /Remark/ }), 'Name the steps')
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }))
    // The refusal is said inside the dialog, which stays open with the remark (redesign E02 T6b, Rules §6).
    expect(await within(dialog).findByText('Someone other than the submitter has to review it.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /Remark/ })).toHaveValue('Name the steps')
  })

  it('lets an author check an unsaved draft and shows each problem with its pointer', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([MANAGE], version(2, 'DRAFT')),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/2/validate`, () =>
        HttpResponse.json<ValidationResponse>({
          valid: false,
          problems: [{ field: '/steps/0/next', code: 'UNKNOWN_STEP', message: 'No step "nowhere".' }],
        }),
      ),
    )
    renderRoute('/admin/workflows/purchase?version=2')

    await user.click(await screen.findByRole('tab', { name: 'JSON' }))
    const editor = screen.getByRole('textbox', { name: /Definition/ })
    expect(editor).not.toHaveAttribute('readonly')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('No step "nowhere".')).toBeInTheDocument()
    expect(screen.getByText('/steps/0/next')).toBeInTheDocument()
    expect(screen.getByText('1 problem found.')).toHaveAttribute('role', 'status')
    // Submitting sends the saved version: with edits not saved, the bar says to save them first (Rules §6).
    await user.type(editor, ' ')
    await user.click(screen.getByRole('button', { name: 'Submit for review' }))
    expect(await screen.findByText('Save the changes before submitting.')).toBeInTheDocument()
  })

  it('builds a draft: adds a step, checks it as you go, undoes, and keeps the work when someone saved meanwhile', async () => {
    const user = userEvent.setup()
    const validated: unknown[] = []
    const saves: { ifMatch: string | null; body: unknown }[] = []
    let answer: () => void = () => undefined
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      ...handlers([MANAGE], version(2, 'DRAFT')),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/2/validate`, async ({ request }) => {
        validated.push(await request.json())
        await answered
        return HttpResponse.json<ValidationResponse>({
          valid: false,
          problems: [{ field: '/steps/0/assignee', code: 'REQUIRED', message: 'Say who approves.' }],
        })
      }),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/2`, async ({ request }) => {
        saves.push({ ifMatch: request.headers.get('If-Match'), body: await request.json() })
        return HttpResponse.json({ status: 412, title: 'Precondition failed' }, { status: 412 })
      }),
    )
    renderRoute('/admin/workflows/purchase?version=2')

    await user.click(await screen.findByRole('tab', { name: 'Steps' }))
    await user.click(screen.getByRole('combobox', { name: 'Add a step at the start' }))
    await user.click(await screen.findByRole('option', { name: 'Approval' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const list = screen.getByRole('list', { name: 'Steps, in the order they are written' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getByRole('heading', { name: '1. Approval' })).toBeInTheDocument()
    // From the edit until its answer the status line is busy: the answer can change the page's height (E10 T1).
    const status = screen.getByText(/^Approval added\./)
    expect(status).toHaveAttribute('aria-busy', 'true')
    // While the check runs, the status line keeps its box, so nothing under it moves (E10 T1).
    const checking = await screen.findByText(/Checking…/, {}, { timeout: 3000 })
    expect(checking).toHaveAttribute('data-tone', 'checking')
    expect(checking).toHaveClass('border', 'px-3', 'py-2')
    answer()
    // Checked half a second after the change, with the problem on the new step.
    expect(await screen.findByText(/1 problem found\./, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(status).toHaveAttribute('aria-busy', 'false')
    // The change is announced in the same polite status line (E06 T8).
    expect(screen.getByText(/^Approval added. /)).toHaveAttribute('role', 'status')
    expect(validated).toHaveLength(1)
    expect(within(list).getByText('1 problem')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Redo' }))
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this version meanwhile. Your changes are still here.',
    )
    expect(saves[0]?.ifMatch).toBe('"3"')
    expect((saves[0]?.body as { body: { steps: unknown[] } }).body.steps).toHaveLength(2)
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Reload the saved version' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy my changes as JSON' })).toBeInTheDocument()
    // Saving again still sends the revision the edits started from: the other save is not overwritten unseen.
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(saves).toHaveLength(2)
    })
    expect(saves[1]?.ifMatch).toBe('"3"')
  }, 20_000)

  it('simulates the version for a sample item, and marks the steps it reaches', async () => {
    const user = userEvent.setup()
    const requests: unknown[] = []
    const shown: VersionResponse = {
      ...version(2, 'IN_REVIEW'),
      body: {
        schemaVersion: 2,
        attributes: [{ name: 'classificationRank', type: 'int' }],
        start: 'size',
        steps: [
          {
            id: 'size',
            type: 'branch',
            name: 'By classification',
            branches: [{ when: 'item.classificationRank >= 2', next: 'board' }],
            otherwise: 'buyer',
          },
          { id: 'board', type: 'approve', name: 'Board', assignee: { kind: 'person', userId: 'u9' }, next: 'end' },
          { id: 'buyer', type: 'approve', name: 'Buyer', assignee: { kind: 'person', userId: 'u8' }, next: 'end' },
        ],
      },
    }
    server.use(
      ...handlers([APPROVE], shown),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json<DirectorySearchResult>({
          users: [{ person: { id: 'u1', displayName: 'Amina Initiator', email: 'a@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
        HttpResponse.json<ClassificationLevel[]>([
          { id: 'l0', rank: 0, name: 'Internal', version: 0 },
          { id: 'l1', rank: 1, name: 'Confidential', version: 0 },
          { id: 'l2', rank: 2, name: 'Secret', version: 0 },
        ]),
      ),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/2/simulate`, async ({ request }) => {
        requests.push(await request.json())
        return HttpResponse.json<SimulationResponse>({
          ended: 'BLOCKED',
          steps: [
            {
              stepId: 'size',
              name: 'By classification',
              type: 'branch',
              outcome: 'BRANCHED',
              people: [],
              branch: 0,
              condition: 'item.classificationRank >= 2',
              next: 'board',
            },
            {
              stepId: 'board',
              name: 'Board',
              type: 'approve',
              outcome: 'BLOCKED',
              people: [],
              blockedReason: 'NO_CLEARANCE',
              sla: { due: 'P2D' },
            },
          ],
        })
      }),
    )
    renderRoute('/admin/workflows/purchase?version=2')

    await user.click(await screen.findByRole('button', { name: 'Simulate' }))
    const panel = screen.getByRole('region', { name: 'Simulate' })
    await user.click(within(panel).getByRole('button', { name: 'Simulate' }))
    expect(await within(panel).findByText('Required.')).toBeInTheDocument()
    await typeInPicker(user, within(panel).getByRole('combobox', { name: /Started by/ }), 'Am')
    await user.click(await screen.findByRole('option', { name: /Amina Initiator/ }))
    await user.click(within(panel).getByRole('combobox', { name: 'Classification' }))
    await user.click(await screen.findByRole('option', { name: 'Secret' }))
    await user.click(within(panel).getByRole('button', { name: 'Simulate' }))

    expect(
      await within(panel).findByText('It would stop and wait for an administrator: someone it reaches cannot take it.'),
    ).toBeInTheDocument()
    expect(requests[0]).toMatchObject({ initiatorId: 'u1', attributes: { classificationRank: 2 }, route: [] })
    const path = within(panel).getByRole('list', { name: 'Steps it would reach, in order' })
    expect(within(path).getByText('Condition 1 was true: Classification is at least Secret')).toBeInTheDocument()
    expect(within(path).getByText('Not cleared for this classification.')).toBeInTheDocument()
    expect(within(path).getByText('Due in 2 working days')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Steps' }))
    const steps = screen.getByRole('list', { name: 'Steps, in the order they are written' })
    expect(within(steps).getAllByText('Reached in the simulation')).toHaveLength(2)
  }, 20_000)

  it('previews memos on older versions with why some cannot move', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([APPROVE], version(1, 'PUBLISHED')),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/migrations/preview`, () =>
        HttpResponse.json<MigrationResponse>({
          toVersion: 2,
          items: [
            {
              instanceId: 'i1',
              subject: { type: 'memo', id: 'm1', reference: 'M-1', title: 'Laptops', restricted: false },
              fromVersion: 1,
              migratable: true,
              migrated: false,
              openSteps: ['Buyer'],
            },
            {
              instanceId: 'i2',
              subject: { type: 'memo', id: 'm2', reference: 'M-2', restricted: true },
              fromVersion: 1,
              migratable: false,
              migrated: false,
              reason: 'STEP_MISSING',
              openSteps: ['Board'],
            },
          ],
        }),
      ),
    )
    renderRoute('/admin/workflows/purchase?version=1')

    await user.click(await screen.findByRole('button', { name: 'Find memos' }))
    expect(await screen.findByRole('checkbox', { name: 'Select M-1' })).toBeChecked()
    expect(screen.getByText('Its current step is not in the new version')).toBeInTheDocument()
    expect(screen.getByText('M-2 · Restricted memo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move selected' })).toBeEnabled()
  })

  it('says how many memos run on a version (X9), and a built-in workflow is read-only with its reason', async () => {
    // X9 from E07 T2: `running` on each version summary.
    const published = { ...definition.versions[1]!, running: 14 }
    const counted: DefinitionResponse = {
      definition: { ...summary, builtIn: true, openVersion: null },
      versions: [published],
    }
    server.use(...handlers([MANAGE, APPROVE], version(1, 'PUBLISHED'), counted))
    const { container } = renderRoute('/admin/workflows/purchase?version=1')

    expect(await screen.findByText('14 memos run on it.')).toBeInTheDocument()
    expect(
      screen.getByText('This workflow is built in and cannot change. Make a new workflow to use other steps.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New draft' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Export' })).toHaveAttribute(
      'href',
      '/api/v1/admin/workflow-definitions/purchase/versions/1/export',
    )
    await expectNoA11yViolations(container)
  })

  it('retires a published version after a confirmation, and keeps a refusal in the dialog', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([APPROVE], version(1, 'PUBLISHED')),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow-definitions/purchase/versions/1/retire`, () =>
        HttpResponse.json(
          { type: 'https://memo.example/problems/conflict', status: 409, reason: 'IN_USE', detail: 'x' },
          { status: 409 },
        ),
      ),
    )
    renderRoute('/admin/workflows/purchase?version=1')

    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    const dialog = await screen.findByRole('dialog', { name: 'Retire this version?' })
    await user.click(within(dialog).getByRole('button', { name: 'Retire' }))
    expect(await within(dialog).findByText('A memo type still uses this workflow.')).toBeInTheDocument()
  })

  it('loads the admin part of the Arabic catalogue for admin pages', async () => {
    server.use(...handlers([MANAGE]))
    renderRoute('/admin/workflows', { locale: 'ar' })
    expect(await screen.findByRole('heading', { name: 'مسارات العمل' })).toBeInTheDocument()
    expect(partForPath('/admin/workflows/purchase')).toBe('admin')
    expect(partForPath('/administrator')).toBe('core')
    expect(partForPath('/platform')).toBe('platform')
  })

  it('loads the admin, workflow admin and builder parts of the Arabic catalogue for a definition', async () => {
    server.use(...handlers([APPROVE]))
    renderRoute('/admin/workflows/purchase?version=2', { locale: 'ar' })
    expect(await screen.findByRole('tab', { name: 'المخطط' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'المحاكاة' })).toHaveAttribute('aria-pressed', 'false')
    expect(partsForPath('/admin/workflows/purchase')).toEqual([
      'admin',
      'workflowAdmin',
      'builder',
      'listKit',
      'adminKit',
    ])
    await expectNoA11yViolations(document.body)
    expect(partsForPath('/admin/users')).toEqual(['admin', 'listKit', 'adminKit'])
  })
})
