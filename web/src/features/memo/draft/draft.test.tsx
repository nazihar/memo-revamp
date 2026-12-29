import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { DoaPreviewView, MemoTypeForm, MemoView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession().user?.id ?? ''

/** A credit proposal drafted by the signed-in person: no document, no approvers, the tenor still empty. */
const draft: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  progress: [],
  id: 'm1',
  subject: 'Credit line renewal for Meghna Agro',
  type: { id: 't9', name: 'Credit proposal' },
  classification: { id: 'c2', rank: 1, name: 'Confidential' },
  status: 'DRAFT',
  numberedWhen: 'ON_SUBMIT',
  readingAs: 'INITIATOR',
  initiator: { id: ME, name: 'Nadia Karim' },
  route: [],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'EDIT_ROUTE', 'SUBMIT', 'DISCARD', 'FILL_FROM_TEMPLATE'],
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  version: 3,
  interests: [],
  details: [
    {
      key: 'amount',
      label: 'Amount',
      type: 'AMOUNT',
      value: { value: '250000000.00', currency: 'BDT' },
    },
  ],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: true,
  coauthors: [],
  rendition: 'NONE',
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
}

const form: MemoTypeForm = {
  id: 't9',
  name: 'Credit proposal',
  numberingMoment: 'ON_SUBMIT',
  version: 1,
  fields: [
    { key: 'amount', label: 'Amount', type: 'AMOUNT', required: true, attribute: true, inbox: false, rules: {} },
    { key: 'tenor', label: 'Tenor', type: 'TEXT', required: true, attribute: false, inbox: false, rules: {} },
    { key: 'purpose', label: 'Purpose', type: 'LONG_TEXT', required: false, attribute: false, inbox: false, rules: {} },
  ],
}

const documentV1: NonNullable<MemoView['document']> = {
  fileId: 'f1',
  fileVersion: 1,
  versionId: 'v1',
  number: 1,
  name: 'Credit memo.docx',
  sizeBytes: 1200,
  sha256: 'a'.repeat(64),
  uploadedAt: '2026-12-01T09:00:00Z',
}

const headOfCredit: MemoView['route'][number] = { ordinal: 1, approver: { id: 'u2', name: 'Farhana Rahman' } }
const md: MemoView['route'][number] = {
  ordinal: 2,
  position: { id: 'p-md', title: 'Managing Director', holder: { id: 'u9', name: 'Abdul Kader' } },
}

/** The DoA's large-credit rule: its second group ends with the Managing Director, on the route or not. */
function preview(mdOnRoute: boolean, enforced = true): DoaPreviewView {
  return {
    version: 4,
    ruleName: 'credit above BDT 200 million',
    enforced,
    groups: [
      {
        needed: 1,
        covered: 1,
        people: [{ id: 'u2', name: 'Farhana Rahman' }],
        members: [
          {
            kind: 'POSITION',
            id: 'p-hoc',
            title: 'Head of Credit',
            holder: { id: 'u2', name: 'Farhana Rahman' },
            onRoute: true,
          },
        ],
      },
      {
        needed: 1,
        covered: mdOnRoute ? 1 : 0,
        people: [{ id: 'u9', name: 'Abdul Kader' }],
        members: [
          {
            kind: 'POSITION',
            id: 'p-md',
            title: 'Managing Director',
            holder: { id: 'u9', name: 'Abdul Kader' },
            onRoute: mdOnRoute,
          },
        ],
      },
    ],
  }
}

function handlers(view: MemoView, doa: () => DoaPreviewView = () => preview(false)) {
  return [
    sessionHandler(signedInSession()),
    accessHandler([]),
    watchStatusHandler({ watching: true, reason: 'INITIATED' }),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API}/memo-types/t9/form`, () => HttpResponse.json<MemoTypeForm>(form)),
    http.post(`${API}/memos/m1/doa-preview`, () => HttpResponse.json<DoaPreviewView>(doa())),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: true })),
    http.get(`${API}/memos/m1/approvals`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/attachments`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: true, canAdd: true, memoVersion: view.version }),
    ),
    http.get(`${API}/memos/m1/shares`, () => HttpResponse.json([])),
    http.get(`${API}/memos/m1/submit-check`, () => HttpResponse.json({ ready: true, problems: [] })),
  ]
}

/** A step of the draft, found by its title and whether it is done ("Approvers (to do)"). */
function findStep(title: string, state: 'done' | 'to do') {
  // The state is the heading's hidden suffix, which jsdom joins to the title without a space.
  const names = [`${title} (${state})`, `${title}(${state})`]
  return screen.findByRole('region', { name: (name) => names.includes(name) })
}

/** Opens a closed step with its Edit. */
async function editStep(user: ReturnType<typeof userEvent.setup>, title: string, state: 'done' | 'to do') {
  const step = await findStep(title, state)
  await user.click(within(step).getByRole('button', { name: 'Edit' }))
  return step
}

describe('the draft page (redesign E05 T18, the Draft board of 2026-12-13)', () => {
  it('a new draft: three steps, the first still to do open, and Submit pressed early opens it and moves the focus there', async () => {
    const user = userEvent.setup()
    server.use(...handlers(draft))
    const { container } = renderRoute('/memos/m1')

    // No tabs on a draft (Rules §5): the steps, then More options, beside the submit panel.
    const panel = await screen.findByRole('region', { name: '3 steps left' })
    expect(within(panel).getByText('Still to do: Details, Document, and Approvers.')).toBeInTheDocument()
    expect(within(panel).getByText('Only you and your co-authors can see this draft.')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    // Step 1, the details, is open: the type's fields in place, the amount given and the tenor still empty.
    const details = await findStep('Credit proposal details', 'to do')
    expect(
      within(details).getByText('What the approvers need to know. The template is filled from these.'),
    ).toBeInTheDocument()
    expect(await within(details).findByRole('textbox', { name: /Amount/ })).toHaveValue('250000000.00')
    expect(within(details).getByRole('textbox', { name: /Tenor/ })).toHaveValue('')
    expect(within(details).getByRole('button', { name: 'Save and continue' })).toBeInTheDocument()

    // Steps 2 and 3 are closed: a line each and the action that opens it.
    const document = await findStep('Document', 'to do')
    expect(within(document).getByText('Start from the template or upload a Word file')).toBeInTheDocument()
    expect(within(document).getByRole('button', { name: 'Add the document' })).toHaveAttribute('aria-expanded', 'false')
    const approvers = await findStep('Approvers', 'to do')
    expect(within(approvers).getByText('Add at least one approver')).toBeInTheDocument()
    expect(within(approvers).getByRole('button', { name: 'Who approves this?' })).toBeInTheDocument()
    expect(within(approvers).queryByRole('button', { name: 'Add approver' })).not.toBeInTheDocument()

    // More options starts closed.
    expect(screen.getByRole('button', { name: /^More options/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Attachments')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    // The document's two ways in; opening it closes the details.
    await user.click(within(document).getByRole('button', { name: 'Add the document' }))
    expect(within(document).getByRole('button', { name: /^Start from the template/ })).toHaveTextContent(
      'The Credit proposal template, filled with your details from step 1. Then you edit it in the browser.',
    )
    expect(within(document).getByLabelText(/^Choose a file ?Upload your own Word file$/)).toHaveAttribute(
      'type',
      'file',
    )
    expect(within(details).queryByRole('textbox', { name: /Tenor/ })).not.toBeInTheDocument()

    // Submit stays enabled (D14); pressed early it opens the first step still to do, moves the focus there and opens
    // no dialog. jsdom lays nothing out, so it has no scrolling either.
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const submit = within(panel).getByRole('button', { name: 'Submit for approval' })
    expect(submit).toBeEnabled()
    expect(submit).toHaveAccessibleDescription('Pressing it takes you to the next step to finish.')
    await user.click(submit)
    // The details say what is missing under each field, in the kit's look, and the first takes the focus (owner
    // feedback 2026-12-19); saving with gaps still works.
    const tenor = await within(details).findByRole('textbox', { name: /Tenor/ })
    expect(tenor).toHaveAccessibleDescription('Required.')
    expect(tenor).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => {
      expect(tenor).toHaveFocus()
    })
    expect(scrollIntoView.mock.contexts).toEqual([details])
    // The other steps say what they need at the same time.
    expect(within(document).getByRole('alert')).toHaveTextContent('Add the document before you submit.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.type(tenor, '12 months')
    expect(tenor).not.toHaveAttribute('aria-invalid')
  }, 20_000)

  it('the details step: Save and continue sends the details with the version, then the template fills the document', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const versions: (string | null)[] = []
    let fills = 0
    const filled: MemoView = {
      ...draft,
      version: 4,
      details: [...draft.details, { key: 'tenor', label: 'Tenor', type: 'TEXT', value: '12 months' }],
    }
    const withDocument: MemoView = { ...filled, version: 5, document: documentV1 }
    server.use(
      ...handlers(draft),
      http.put(`${API}/memos/m1`, async ({ request }) => {
        bodies.push(await request.json())
        versions.push(request.headers.get('If-Match'))
        server.use(http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(filled)))
        return HttpResponse.json<MemoView>(filled)
      }),
      http.post(`${API}/memos/m1/document/from-template`, () => {
        fills += 1
        server.use(http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(withDocument)))
        return HttpResponse.json<MemoView>(withDocument)
      }),
    )
    const { container } = renderRoute('/memos/m1')

    const details = await findStep('Credit proposal details', 'to do')
    await user.type(await within(details).findByRole('textbox', { name: /Tenor/ }), '12 months')
    await user.click(within(details).getByRole('button', { name: 'Save and continue' }))
    await waitFor(() => {
      expect(bodies).toEqual([
        {
          subject: 'Credit line renewal for Meghna Agro',
          typeId: 't9',
          classificationId: 'c2',
          metadata: { amount: { value: '250000000.00', currency: 'BDT' }, tenor: '12 months' },
        },
      ])
    })
    expect(versions).toEqual(['"3"'])

    // Saved: the details close with what they say, and the document opens with its two ways in.
    const done = await findStep('Credit proposal details', 'done')
    expect(within(done).getByText('BDT 250,000,000.00 · 12 months')).toBeInTheDocument()
    const document = await findStep('Document', 'to do')
    await user.click(await within(document).findByRole('button', { name: /^Start from the template/ }))

    // Filled from the template: the document is done, and the approvers open.
    const documentDone = await findStep('Document', 'done')
    expect(within(documentDone).getByText('Credit memo.docx')).toBeInTheDocument()
    expect(fills).toBe(1)
    const approvers = await findStep('Approvers', 'to do')
    expect(await within(approvers).findByRole('button', { name: 'Add approver' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '1 step left' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('"Add Managing Director" adds the position unsaved; once saved, the approvers step is done and Submit opens its dialog', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const ready: MemoView = {
      ...draft,
      document: documentV1,
      details: [...draft.details, { key: 'tenor', label: 'Tenor', type: 'TEXT', value: '12 months' }],
      route: [headOfCredit],
    }
    const saved: MemoView = {
      ...ready,
      version: 4,
      route: [headOfCredit, md],
      progress: [
        {
          ordinal: 1,
          of: 2,
          round: 1,
          state: 'PLANNED',
          title: 'Farhana Rahman',
          who: [{ id: 'u2', name: 'Farhana Rahman' }],
        },
        {
          ordinal: 2,
          of: 2,
          round: 1,
          state: 'PLANNED',
          title: 'Managing Director',
          who: [{ id: 'u9', name: 'Abdul Kader' }],
        },
      ],
    }
    server.use(
      ...handlers(ready, () => preview(bodies.length > 0)),
      http.put(`${API}/memos/m1/route`, async ({ request }) => {
        bodies.push(await request.json())
        server.use(http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(saved)))
        return HttpResponse.json<MemoView>(saved)
      }),
      http.post(`${API}/memos/m1/submit`, () => HttpResponse.json<MemoView>({ ...saved, status: 'IN_REVIEW' })),
    )
    const { container } = renderRoute('/memos/m1')

    // Only the approvers are left, and they are open: the DoA ends with a position the route does not reach.
    const panel = await screen.findByRole('region', { name: '1 step left' })
    expect(await within(panel).findByText('Still to do: Approvers.')).toBeInTheDocument()
    let approvers = await findStep('Approvers', 'to do')
    expect(
      await within(approvers).findByText(
        'The delegation of authority for credit above BDT 200 million ends with the Managing Director. Without them, submitting is refused.',
      ),
    ).toBeInTheDocument()
    expect(within(approvers).queryByText('Unsaved changes')).not.toBeInTheDocument()

    // Closed, its line says what is missing.
    await editStep(user, 'Credit proposal details', 'done')
    expect(await within(approvers).findByText('Managing Director is required for this amount')).toBeInTheDocument()
    await user.click(within(approvers).getByRole('button', { name: 'Edit' }))

    await user.click(await within(approvers).findByRole('button', { name: 'Add Managing Director' }))
    // Added, still unsaved: the row and the bar, and no "Add …" any more.
    const rows = within(approvers).getAllByRole('listitem')
    expect(rows.at(-1)).toHaveTextContent('PositionManaging DirectorNow Abdul Kader')
    expect(within(approvers).getByText('Unsaved changes')).toBeInTheDocument()
    expect(within(approvers).queryByRole('button', { name: 'Add Managing Director' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Closed with the change unsaved, its line asks for the save; opened again, the change is still there.
    await editStep(user, 'Credit proposal details', 'done')
    expect(await within(approvers).findByText('Save your changes to the approvers')).toBeInTheDocument()
    await user.click(within(approvers).getByRole('button', { name: 'Edit' }))
    expect(await within(approvers).findByText('Unsaved changes')).toBeInTheDocument()

    await user.click(within(approvers).getByRole('button', { name: 'Save approvers' }))
    expect(await screen.findByText('Approvers saved.')).toBeInTheDocument()
    expect(bodies).toEqual([{ entries: [{ userId: 'u2' }, { positionId: 'p-md' }] }])
    approvers = await findStep('Approvers', 'done')
    await waitFor(() => {
      expect(within(approvers).getByText('2 approvers, delegation of authority met')).toBeInTheDocument()
    })
    const ready2 = await screen.findByRole('region', { name: 'Ready to submit' })
    expect(within(ready2).getByText('Every step is done.')).toBeInTheDocument()

    // Every step done: Submit opens its dialog, and the memo goes to the first approver.
    const submit = within(ready2).getByRole('button', { name: 'Submit for approval' })
    expect(submit).toHaveAccessibleDescription('Goes to Farhana Rahman first.')
    await user.click(submit)
    const dialog = await screen.findByRole('dialog', { name: 'Submit for approval?' })
    await user.click(within(dialog).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText('Done.')).toBeInTheDocument()
  }, 30_000)

  it('the unsaved bar: Undo puts the saved route back', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...draft, route: [headOfCredit, md] }, () => preview(true)))
    renderRoute('/memos/m1')

    const approvers = await editStep(user, 'Approvers', 'done')
    await within(approvers).findByText('Managing Director')
    await user.click(within(approvers).getByRole('button', { name: 'Move Managing Director up' }))
    expect(within(approvers).getAllByRole('listitem')[0]).toHaveTextContent('Managing Director')
    expect(within(approvers).getByText('Unsaved changes')).toBeInTheDocument()
    await user.click(within(approvers).getByRole('button', { name: 'Undo' }))
    expect(within(approvers).getAllByRole('listitem')[0]).toHaveTextContent('Farhana Rahman')
    expect(within(approvers).queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('Add approver is a menu of the three kinds; a person is picked in its dialog and checked against the route', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers({ ...draft, route: [headOfCredit] }),
      http.get(`${API}/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'u2', displayName: 'Farhana Rahman', email: 'f@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
    )
    const { container } = renderRoute('/memos/m1')

    const approvers = await editStep(user, 'Approvers', 'to do')
    await user.click(await within(approvers).findByRole('button', { name: 'Add approver' }))
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'A personThis person approves, wherever they move',
      'A positionWhoever holds the position when the memo reaches it',
      'A groupAll of them, or any one of them, approves',
    ])
    await user.click(screen.getByRole('menuitem', { name: /^A person/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a person' })
    await typeInPicker(user, within(dialog).getByRole('combobox', { name: /Person/ }), 'Far')
    await user.click(await screen.findByRole('option', { name: /Farhana Rahman/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('Already on the route.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a group needs two members', async () => {
    const user = userEvent.setup()
    server.use(...handlers(draft))
    renderRoute('/memos/m1')

    const approvers = await editStep(user, 'Approvers', 'to do')
    await user.click(await within(approvers).findByRole('button', { name: 'Add approver' }))
    await user.click(await screen.findByRole('menuitem', { name: /^A group/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a group' })
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('At least two members.')).toBeInTheDocument()
  })

  it('positions and groups on the route are rows with their kind and who holds them; saving sends them as entries', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    const view: MemoView = {
      ...draft,
      route: [
        { ordinal: 1, position: { id: 'p1', title: 'GM Credit', holder: { id: 'u2', name: 'Bob Approver' } } },
        {
          ordinal: 2,
          group: {
            mode: 'ANY',
            members: [
              { ordinal: 1, approver: { id: 'u3', name: 'Carol Approver' } },
              { ordinal: 2, position: { id: 'p2', title: 'DMD' } },
            ],
          },
        },
      ],
    }
    server.use(
      ...handlers(view, () => preview(false, false)),
      http.put(`${API}/memos/m1/route`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<MemoView>(view)
      }),
    )
    renderRoute('/memos/m1')

    // The DoA is not checked at submit for this type: the approvers are done, and there is no "Add …".
    const approvers = await findStep('Approvers', 'done')
    await waitFor(() => {
      expect(within(approvers).getByText('2 approvers')).toBeInTheDocument()
    })
    await user.click(within(approvers).getByRole('button', { name: 'Edit' }))
    const rows = await within(approvers).findAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      '1PositionGM CreditNow Bob Approver',
      '2GroupCarol Approver, DMDAny one of them approves',
    ])
    expect(within(approvers).queryByRole('button', { name: /^Add Managing/ })).not.toBeInTheDocument()

    await user.click(within(approvers).getByRole('button', { name: 'Move GM Credit down' }))
    await user.click(within(approvers).getByRole('button', { name: 'Save approvers' }))
    await screen.findByText('Approvers saved.')
    expect(bodies).toEqual([
      {
        entries: [{ group: { mode: 'ANY', members: [{ userId: 'u3' }, { positionId: 'p2' }] } }, { positionId: 'p1' }],
      },
    ])
  }, 20_000)

  it('Add a committee puts the picked committee on the route; saving sends its key', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers({ ...draft, route: [headOfCredit] }, () => preview(false, false)),
      http.get(`${API}/forums/names`, () =>
        HttpResponse.json([{ id: 'f-mcc', key: 'mcc', name: 'Management Credit Committee', code: 'MCC' }]),
      ),
      http.put(`${API}/memos/m1/route`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<MemoView>({ ...draft, route: [headOfCredit] })
      }),
    )
    renderRoute('/memos/m1')

    const approvers = await editStep(user, 'Approvers', 'done')
    await user.click(await within(approvers).findByRole('button', { name: 'Add a committee' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a committee' })
    await user.click(within(dialog).getByRole('combobox', { name: /^Committee/ }))
    await user.click(await screen.findByRole('option', { name: /^Management Credit Committee/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))

    expect(await within(approvers).findByText('The memo waits for its decision')).toBeInTheDocument()
    await user.click(within(approvers).getByRole('button', { name: 'Save approvers' }))
    await screen.findByText('Approvers saved.')
    expect(bodies).toEqual([{ entries: [{ userId: 'u2' }, { forumKey: 'mcc' }] }])
  }, 20_000)

  it('"Who approves this?" shows each group, the members the rule names and whether the route reaches them', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...draft, route: [headOfCredit] }))
    const { container } = renderRoute('/memos/m1')

    await user.click(await screen.findByRole('button', { name: 'Who approves this?' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delegation of authority' })
    expect(await within(dialog).findByText('Group 2: 1 approval needed; your route has 0.')).toBeInTheDocument()
    expect(within(dialog).getByText('Version 4, rule “credit above BDT 200 million”')).toBeInTheDocument()
    const members = within(dialog)
      .getAllByRole('listitem')
      .filter((li) => !li.textContent.startsWith('Group'))
    expect(members.map((m) => m.textContent)).toEqual([
      'Head of Credit · now Farhana RahmanOn your route',
      'Managing Director · now Abdul KaderNot on your route',
    ])
    await expectNoA11yViolations(container)
  })

  it('More options: closed, its line names what is set; open, a row each with its summary and actions, which open the memo page’s dialogs', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers({
        ...draft,
        coauthors: [{ id: 'u5', name: 'Nusrat Jahan' }],
        links: [
          {
            id: 'l1',
            kind: 'FOLLOWS_UP',
            memoId: 'm0',
            reference: 'CR/2025/0388',
            subject: 'Credit line for Meghna Agro, 2025',
            status: 'APPROVED',
            removable: true,
          },
        ],
      }),
    )
    const { container } = renderRoute('/memos/m1')

    const toggle = await screen.findByRole('button', { name: /^More options/ })
    expect(toggle).toHaveAccessibleName(
      /^More options ?Attachments, linked memos, co-authors, sharing, interests and notes · Linked memos and Co-authors$/,
    )
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const more = screen.getByRole('region', { name: /^More options/ })
    const list = within(more).getAllByRole('list')[0]!
    const rows = [...list.children]
    expect(rows.map((r) => r.querySelector('span')?.textContent)).toEqual([
      'AttachmentsNone yet. Supporting files go here, not in the document.',
      expect.stringMatching(/^Linked memosFollows up .?CR\/2025\/0388.? · Credit line for Meghna Agro, 2025$/),
      'Co-authorsThey edit the document and the attachments with you while it is a draft. Only you submit it.',
      'Sharing and copiesNobody yet. Share it to let someone read it; copies are sent when you submit or after approval.',
      'Declared interestsNobody. List anyone with an interest; they cannot approve it.',
      'NotesNotes are kept with the memo and cannot be edited.',
    ])
    // The co-author is listed in their row, with Remove for the initiator.
    expect(within(more).getByRole('button', { name: 'Remove Nusrat Jahan' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(within(more).getByRole('button', { name: 'Add a co-author' }))
    expect(await screen.findByRole('dialog', { name: 'Add a co-author' })).toBeInTheDocument()
  }, 20_000)

  const complete: MemoView = {
    ...draft,
    document: documentV1,
    route: [headOfCredit],
    details: [...draft.details, { key: 'tenor', label: 'Tenor', type: 'TEXT', value: '12 months' }],
    allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'EDIT_ROUTE', 'SUBMIT', 'DISCARD', 'VIEW_DOCUMENT'],
  }
  const noDoa = http.post(`${API}/memos/m1/doa-preview`, () =>
    HttpResponse.json<DoaPreviewView>({ version: 1, ruleName: null, enforced: false, groups: [] }),
  )

  it('a type that asks for attachments has a step for them, with the administrator’s note; Submit goes there and says how many', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const user = userEvent.setup()
    server.use(
      noDoa,
      ...handlers({
        ...complete,
        attachmentRules: { required: true, min: 2, note: 'The board resolution and the valuation' },
        counts: { ...draft.counts, attachments: 1 },
      }),
    )
    const { container } = renderRoute('/memos/m1')

    const panel = await screen.findByRole('region', { name: '1 step left' })
    expect(within(panel).getByText('Still to do: Attachments.')).toBeInTheDocument()
    const step = await findStep('Attachments', 'to do')
    expect(within(step).getByText('1 of 2 added')).toBeInTheDocument()
    expect(within(step).getByText('Needed: The board resolution and the valuation')).toBeInTheDocument()
    expect(within(step).queryByRole('alert')).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Submit for approval' }))
    expect(await within(step).findByRole('alert')).toHaveTextContent(
      'This memo type needs at least 2 attachments before you submit. 1 is added.',
    )
    await waitFor(() => {
      expect(step).toHaveFocus()
    })
    expect(within(step).getByLabelText(/Add attachments/)).toHaveAttribute('type', 'file')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    // They have one place: not in More options as well.
    await user.click(screen.getByRole('button', { name: /^More options/ }))
    expect(screen.queryByText('None yet. Supporting files go here, not in the document.')).not.toBeInTheDocument()
  }, 20_000)

  it('Submit pressed before the type’s fields have come goes to the document, not to a details step that then goes', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const user = userEvent.setup()
    let held = true
    server.use(
      http.get(`${API}/memo-types/t9/form`, async () => {
        while (held) await delay(20)
        return HttpResponse.json<MemoTypeForm>({ ...form, fields: [] })
      }),
      noDoa,
      ...handlers({ ...draft, details: [] }),
    )
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Submit for approval' }))
    const step = await findStep('Document', 'to do')
    expect(await within(step).findByRole('alert')).toHaveTextContent('Add the document before you submit.')
    await waitFor(() => {
      expect(step).toHaveFocus()
    })
    held = false
    // The type has no fields: the details step goes, and the author stays where they were taken.
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /^Credit proposal details/ })).not.toBeInTheDocument()
    })
    expect(await findStep('Document', 'to do')).toHaveFocus()
  }, 20_000)

  it('Submit asks the server before the form opens: each problem beside its step, the author at the first, then the form once ready', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const user = userEvent.setup()
    let problems = [
      { field: 'route[0]', code: 'approver-inactive', message: 'This person cannot sign in at the moment.' },
      { field: 'document', code: 'BEING_EDITED', message: 'Open.' },
      { field: 'metadata.tenor', code: 'invalid', message: 'Choose one of the values.' },
    ]
    server.use(
      http.get(`${API}/memos/m1/submit-check`, () => HttpResponse.json({ ready: problems.length === 0, problems })),
      noDoa,
      ...handlers(complete),
    )
    renderRoute('/memos/m1')
    const panel = await screen.findByRole('region', { name: 'Ready to submit' })
    const submit = within(panel).getByRole('button', { name: 'Submit for approval' })
    await user.click(submit)

    const details = await findStep('Credit proposal details', 'done')
    expect(await within(details).findByRole('alert')).toHaveTextContent('Tenor: Choose one of the values.')
    await waitFor(() => {
      expect(details).toHaveFocus()
    })
    expect(within(await findStep('Document', 'done')).getByRole('alert')).toHaveTextContent(
      'The document is open in the editor. Close it and wait for the save.',
    )
    expect(within(await findStep('Approvers', 'done')).getByRole('alert')).toHaveTextContent(
      'Farhana Rahman: This person cannot sign in at the moment.',
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    problems = []
    await user.click(submit)
    expect(await screen.findByRole('dialog', { name: 'Submit for approval?' })).toBeInTheDocument()
  }, 20_000)

  it('a problem with no step of its own is said above them; a check that cannot be made still opens the form', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const user = userEvent.setup()
    let down = false
    server.use(
      http.get(`${API}/memos/m1/submit-check`, () =>
        down
          ? HttpResponse.error()
          : HttpResponse.json({ ready: false, problems: [{ field: 'typeId', code: 'inactive', message: 'Off.' }] }),
      ),
      noDoa,
      ...handlers(complete),
    )
    renderRoute('/memos/m1')
    const submit = await screen.findByRole('button', { name: 'Submit for approval' })
    await screen.findByRole('region', { name: 'Ready to submit' })
    await user.click(submit)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This memo type is no longer used, so this memo cannot be submitted.')
    await waitFor(() => {
      expect(alert).toHaveFocus()
    })
    down = true
    await user.click(submit)
    expect(await screen.findByRole('dialog', { name: 'Submit for approval?' })).toBeInTheDocument()
  }, 20_000)

  it('Resubmit checks the same way, beside the parts of the returned memo', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const user = userEvent.setup()
    let problems = [{ field: 'attachments', code: 'ATTACHMENTS_REQUIRED', message: 'Two.' }]
    server.use(
      http.get(`${API}/memos/m1/submit-check`, () => HttpResponse.json({ ready: problems.length === 0, problems })),
      http.post(`${API}/memos/m1/visits`, () => HttpResponse.json({})),
      http.get(`${API}/memos/m1/forum-submissions`, () => HttpResponse.json([])),
      ...handlers({
        ...complete,
        status: 'RETURNED',
        allowedActions: ['RESUBMIT', 'WITHDRAW', 'EDIT_ROUTE', 'UPLOAD_DOCUMENT'],
        attachmentRules: { required: true, min: 2, note: null },
      }),
    )
    renderRoute('/memos/m1')
    const resubmit = await screen.findByRole('button', { name: 'Resubmit' })
    await user.click(resubmit)
    const alert = await screen.findByText(
      'This memo type needs at least 2 attachments before you submit. None is added.',
    )
    await waitFor(() => {
      expect(alert.closest('[role=alert]')).toHaveFocus()
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    problems = []
    await user.click(resubmit)
    expect(await screen.findByRole('dialog', { name: /Resubmit/ })).toBeInTheDocument()
  }, 20_000)

  it('Write it in the browser: one click makes the headed document and opens the editor', async () => {
    const user = userEvent.setup()
    let started = 0
    const view: MemoView = {
      ...draft,
      allowedActions: ['EDIT', 'UPLOAD_DOCUMENT', 'EDIT_ROUTE', 'SUBMIT', 'WRITE_DOCUMENT'],
    }
    server.use(
      http.post(`${API}/memos/m1/document/blank`, () => {
        started += 1
        return HttpResponse.json<MemoView>({
          ...view,
          document: documentV1,
          allowedActions: ['EDIT', 'EDIT_DOCUMENT', 'VIEW_DOCUMENT'],
        })
      }),
      ...handlers(view),
    )
    const { router } = renderRoute('/memos/m1')
    const step = await findStep('Document', 'to do')
    expect(within(step).getByText('Write it in the browser or upload a Word file')).toBeInTheDocument()
    await user.click(within(step).getByRole('button', { name: 'Add the document' }))
    expect(within(step).getByLabelText(/Upload your own Word file$/)).toHaveAttribute('type', 'file')
    await user.click(within(step).getByRole('button', { name: /^Write it in the browser/ }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1/document')
    })
    expect(router.state.location.search).toEqual({ mode: 'edit' })
    expect(started).toBe(1)
  }, 20_000)
})
