import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { DoaPreviewView, MemoTypeForm, MemoView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession, watchStatusHandler } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession().user?.id ?? ''

/** A credit proposal drafted by the signed-in person: no document, no approvers, the tenor still empty. */
const draft: MemoView = {
  origin: 'NATIVE',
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
  ]
}

/** The readiness checklist, found by its title. */
async function checklist(title: string | RegExp) {
  const heading = await screen.findByRole('heading', { name: title }, { timeout: 5000 })
  return { heading, list: screen.getByRole('list', { name: title }) }
}

function lineOf(list: HTMLElement, title: string) {
  const line = within(list)
    .getAllByRole('listitem')
    .find((li) => li.textContent.startsWith(title))
  if (!line) throw new Error(`no line ${title}`)
  return line
}

describe('the draft page (redesign E05 T18)', () => {
  it('a new draft: stacked sections, "3 things before you submit", and Submit moves the focus to the list', async () => {
    const user = userEvent.setup()
    server.use(...handlers(draft))
    const { container } = renderRoute('/memos/m1')

    const { list } = await checklist('3 things before you submit')
    // No tabs on a draft (Rules §5): the sections are stacked.
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    for (const name of ['Document', 'Approvers', 'Credit proposal details', 'Optional']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
    expect(lineOf(list, 'Subject, type and classification')).toHaveTextContent(
      'Subject, type and classification (done)Credit proposal · Confidential',
    )
    expect(lineOf(list, 'Details')).toHaveTextContent('Details (to do)Tenor is still empty')
    expect(lineOf(list, 'Document')).toHaveTextContent('Document (to do)Start from the template or upload a Word file')
    expect(lineOf(list, 'Approvers')).toHaveTextContent('Approvers (to do)Add at least one approver')
    expect(screen.getByText('Only you and your co-authors can see this draft.')).toBeInTheDocument()

    // The document's two ways in.
    const document = screen.getByRole('region', { name: 'Document' })
    expect(within(document).getByRole('button', { name: /^Start from the template/ })).toHaveTextContent(
      'Fills the Credit proposal template with this memo’s details. You can still upload your own file.',
    )
    expect(within(document).getByLabelText('Upload a Word file')).toBeInTheDocument()

    // The details: the empty required field, and the optional one.
    const details = screen.getByRole('region', { name: 'Credit proposal details' })
    expect(within(details).getByText('BDT 250,000,000.00')).toBeInTheDocument()
    expect(within(details).getByText('Needed before you submit')).toBeInTheDocument()
    expect(within(details).getByText('Not given (optional)')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Submit stays enabled (D14); pressing it while the list is not done moves the focus there and opens nothing.
    const submit = screen.getByRole('button', { name: 'Submit for approval' })
    expect(submit).toBeEnabled()
    expect(submit).toHaveAccessibleDescription('Finish the list above to submit.')
    await user.click(submit)
    expect(list).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('"Add" on an empty detail opens Edit details on that field', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(draft),
      http.get(`${API}/memo-types`, () =>
        HttpResponse.json([
          {
            id: 't9',
            name: 'Credit proposal',
            hasFields: true,
            template: true,
            numberingMoment: 'ON_SUBMIT',
            stepUpOnApprove: false,
          },
        ]),
      ),
      http.get(`${API}/classification-levels`, () => HttpResponse.json([{ id: 'c2', rank: 1, name: 'Confidential' }])),
    )
    renderRoute('/memos/m1')

    await user.click(await screen.findByRole('button', { name: 'Add Tenor' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit details' })
    const tenor = await within(dialog).findByRole('textbox', { name: /Tenor/ })
    await waitFor(() => {
      expect(tenor).toHaveFocus()
    })
  })

  it('"Add Managing Director" adds the position unsaved; once saved, the checklist ticks Approvers', async () => {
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

    const { list } = await checklist('1 thing before you submit')
    expect(lineOf(list, 'Approvers')).toHaveTextContent(
      'Approvers (to do)Managing Director is required for this amount',
    )
    const approvers = screen.getByRole('region', { name: 'Approvers' })
    expect(
      await within(approvers).findByText(
        'The delegation of authority for credit above BDT 200 million ends with the Managing Director. Without them, submitting is refused.',
      ),
    ).toBeInTheDocument()
    expect(within(approvers).queryByText('Unsaved changes')).not.toBeInTheDocument()

    await user.click(within(approvers).getByRole('button', { name: 'Add Managing Director' }))
    // Added, still unsaved: the row, the bar, and the checklist asking for the save.
    const rows = within(approvers).getAllByRole('listitem')
    expect(rows.at(-1)).toHaveTextContent('PositionManaging DirectorNow Abdul Kader')
    expect(within(approvers).getByText('Unsaved changes')).toBeInTheDocument()
    expect(within(approvers).queryByRole('button', { name: 'Add Managing Director' })).not.toBeInTheDocument()
    expect(lineOf(list, 'Approvers')).toHaveTextContent('Save your changes to the approvers')
    await expectNoA11yViolations(container)

    await user.click(within(approvers).getByRole('button', { name: 'Save approvers' }))
    expect(await screen.findByText('Approvers saved.')).toBeInTheDocument()
    expect(bodies).toEqual([{ entries: [{ userId: 'u2' }, { positionId: 'p-md' }] }])
    const done = await checklist('Ready to submit')
    await waitFor(() => {
      expect(lineOf(done.list, 'Approvers')).toHaveTextContent(
        'Approvers (done)2 approvers, delegation of authority met',
      )
    })

    // Everything done: Submit opens its dialog, and the memo goes to the first approver.
    const submit = screen.getByRole('button', { name: 'Submit for approval' })
    expect(submit).toHaveAccessibleDescription('Goes to Farhana Rahman first.')
    await user.click(submit)
    const dialog = await screen.findByRole('dialog', { name: 'Submit for approval?' })
    await user.click(within(dialog).getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText('Done.')).toBeInTheDocument()
  }, 20_000)

  it('the unsaved bar: Undo puts the saved route back', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...draft, route: [headOfCredit, md] }, () => preview(true)))
    renderRoute('/memos/m1')

    const approvers = await screen.findByRole('region', { name: 'Approvers' }, { timeout: 5000 })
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

    const approvers = await screen.findByRole('region', { name: 'Approvers' }, { timeout: 5000 })
    await user.click(within(approvers).getByRole('button', { name: 'Add approver' }))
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
  })

  it('a group needs two members', async () => {
    const user = userEvent.setup()
    server.use(...handlers(draft))
    renderRoute('/memos/m1')

    const approvers = await screen.findByRole('region', { name: 'Approvers' }, { timeout: 5000 })
    await user.click(within(approvers).getByRole('button', { name: 'Add approver' }))
    await user.click(await screen.findByRole('menuitem', { name: /^A group/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a group' })
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('Add at least two members.')).toBeInTheDocument()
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

    const approvers = await screen.findByRole('region', { name: 'Approvers' }, { timeout: 5000 })
    const rows = await within(approvers).findAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      '1PositionGM CreditNow Bob Approver',
      '2GroupCarol Approver, DMDAny one of them approves',
    ])
    // The DoA is not checked at submit for this type: no "Add …", and the approvers are done.
    expect(within(approvers).queryByRole('button', { name: /^Add Managing/ })).not.toBeInTheDocument()
    const { list } = await checklist('2 things before you submit')
    expect(lineOf(list, 'Approvers')).toHaveTextContent('Approvers (done)2 approvers')

    await user.click(within(approvers).getByRole('button', { name: 'Move GM Credit down' }))
    await user.click(within(approvers).getByRole('button', { name: 'Save approvers' }))
    await screen.findByText('Approvers saved.')
    expect(bodies).toEqual([
      {
        entries: [{ group: { mode: 'ANY', members: [{ userId: 'u3' }, { positionId: 'p2' }] } }, { positionId: 'p1' }],
      },
    ])
  })

  it('"Who approves this?" shows each group, the members the rule names and whether the route reaches them', async () => {
    const user = userEvent.setup()
    server.use(...handlers({ ...draft, route: [headOfCredit] }))
    const { container } = renderRoute('/memos/m1')

    await user.click(await screen.findByRole('button', { name: 'Who approves this?' }, { timeout: 5000 }))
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

  it('the optional parts: a row each with its summary and one action, which opens the memo page’s dialog', async () => {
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
    renderRoute('/memos/m1')

    const optional = await screen.findByRole('region', { name: 'Optional' }, { timeout: 5000 })
    const rows = within(optional).getAllByRole('listitem')
    expect(rows.map((r) => r.querySelector('span')?.textContent)).toEqual([
      'AttachmentsNone yet. Supporting files go here, not in the document.',
      expect.stringMatching(/^Linked memosFollows up .?CR\/2025\/0388.? · Credit line for Meghna Agro, 2025$/),
      'Co-authorsNusrat Jahan: can edit this draft with you',
      'CopiesNobody is copied. Copies can read the memo and its notes, sent at submit or after approval.',
      'Shared withNobody. Share it with someone who needs to read it.',
      'Declared interestsNobody. List anyone with an interest; they cannot approve it.',
    ])
    await user.click(within(optional).getByRole('button', { name: 'Add a co-author' }))
    expect(await screen.findByRole('dialog', { name: 'Add a co-author' })).toBeInTheDocument()
  })
})
