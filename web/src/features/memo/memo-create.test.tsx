import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  ClassificationLevel,
  HistoryRound,
  MemoRequest,
  MemoTypeForm,
  MemoTypeOption,
  MemoView,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const types: MemoTypeOption[] = [
  {
    id: 't0',
    name: 'General memo',
    hasFields: false,
    numberingMoment: 'ON_SUBMIT',
    stepUpOnApprove: true,
    template: false,
  },
  {
    id: 't1',
    name: 'Credit proposal',
    hasFields: true,
    numberingMoment: 'ON_APPROVAL',
    stepUpOnApprove: true,
    template: false,
  },
]

const creditForm: MemoTypeForm = {
  id: 't1',
  name: 'Credit proposal',
  version: 2,
  numberingMoment: 'ON_APPROVAL',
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
    {
      key: 'purpose',
      label: 'Purpose',
      type: 'CHOICE',
      required: false,
      attribute: false,
      inbox: false,
      rules: {
        choices: [
          { key: 'wc', label: 'Working capital' },
          { key: 'term', label: 'Term loan' },
        ],
      },
    },
  ],
}

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: null,
  numberedWhen: 'ON_APPROVAL',
  subject: 'Working capital line',
  type: { id: 't1', name: 'Credit proposal' },
  typeVersion: 2,
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'DRAFT',
  initiator: { id: 'u1', name: 'Alice Author' },
  route: [],
  round: 1,
  holders: [],
  sendBackTargets: [],
  allowedActions: ['EDIT', 'DISCARD'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  version: 3,
  interests: [],
  details: [
    {
      key: 'amount',
      label: 'Facility amount',
      type: 'AMOUNT',
      value: { value: '6000000.00', currency: 'BDT' },
    },
    { key: 'purpose', label: 'Purpose', type: 'CHOICE', value: 'wc', display: 'Working capital' },
  ],
  staleDetails: [],
  links: [],
  linkedFrom: [
    {
      id: 'l9',
      kind: 'FOLLOWS_UP',
      memoId: 'm9',
      reference: 'CP/0009',
      subject: 'Renewal',
      status: 'DRAFT',
      removable: false,
    },
  ],
  canLink: true,
  coauthors: [],
  rendition: 'NONE',
}

function handlers(view: MemoView = memo) {
  return [
    sessionHandler(signedInSession()),
    accessHandler(['memo.create']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/memo-types`, () => HttpResponse.json<MemoTypeOption[]>(types)),
    http.get(`${API_ORIGIN}/api/v1/memo-types/t1/form`, () => HttpResponse.json<MemoTypeForm>(creditForm)),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>([{ id: 'c1', name: 'Internal', rank: 0 } as ClassificationLevel]),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>([])),
  ]
}

describe('new memo (Phase 3 E01 T7)', () => {
  it('asks for the type first and a subject, and creates the draft with them; the type’s details wait for the draft', async () => {
    const user = userEvent.setup()
    const bodies: MemoRequest[] = []
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/memos`, async ({ request }) => {
        bodies.push((await request.json()) as MemoRequest)
        return HttpResponse.json<MemoView>(memo, { status: 201 })
      }),
    )
    const { container } = renderRoute('/memos/new')

    const credit = await screen.findByRole('radio', { name: /Credit proposal/ })
    expect(screen.getByRole('radio', { name: /General memo/ })).toBeChecked()
    expect(credit).toHaveAccessibleName(/^Credit proposal ?No template ?Asks for details ?Numbered on approval$/)

    // The type's details are step 1 of the draft (2026-12-13): not asked here, named in what comes next.
    await user.click(credit)
    const next = await screen.findByRole('region', { name: 'Next, on the draft' })
    await waitFor(() => {
      expect(
        within(next)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual(['1Credit proposal details', '2Document', '3Approvers'])
    })
    expect(
      within(next).getByText('This type has no template: you add the document yourself, on the draft.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Facility amount/ })).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /Subject/ }), 'Working capital line')
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Create draft' }))

    await screen.findByRole('heading', { name: 'Working capital line' })
    expect(bodies).toEqual([{ subject: 'Working capital line', typeId: 't1' }])
  }, 20_000)

  it('shows the server’s message under the field it names', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/memos`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unprocessable',
            status: 422,
            errors: [{ field: 'subject', code: 'TOO_LONG', message: 'At most 200 characters.' }],
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    renderRoute('/memos/new')
    await user.click(await screen.findByRole('radio', { name: /Credit proposal/ }))
    await user.type(screen.getByRole('textbox', { name: /Subject/ }), 'Line')
    await user.click(screen.getByRole('button', { name: 'Create draft' }))
    expect(await screen.findByText('At most 200 characters.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveAccessibleDescription(/At most 200 characters\./)
  }, 20_000)
})

/** A step of the draft, found by its title and whether it is done ("Approvers (to do)"). */
function findStep(title: string, state: 'done' | 'to do') {
  // The state is the heading's hidden suffix, which jsdom joins to the title without a space.
  const names = [`${title} (${state})`, `${title}(${state})`]
  return screen.findByRole('region', { name: (name) => names.includes(name) })
}

describe('memo view details and links (Phase 3 E01 T7)', () => {
  it('shows the details formatted, when it gets its number, and the memos linking to it', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    const { container } = renderRoute('/memos/m1')

    // A draft (the Draft board, 2026-12-13): the details are step 1, closed once done, its line what they say; the
    // links a row of More options.
    const details = await findStep('Credit proposal details', 'done')
    expect(await within(details).findByText(/^BDT\s6,000,000\.00 · Working capital$/)).toBeInTheDocument()
    expect(screen.getByText(/^Unnumbered — numbered when finally approved/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^More options/ }))
    await user.click(await screen.findByRole('button', { name: 'Add link' }))
    const links = await screen.findByRole('dialog', { name: 'Linked memos' })
    expect(await within(links).findByText('Follows up this memo')).toBeInTheDocument()
    expect(within(links).getByRole('link', { name: /CP\/0009/ })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('reads in Arabic, right to left, with no axe findings', async () => {
    server.use(...handlers())
    const { container } = renderRoute('/memos/m1', { locale: 'ar' })
    expect(await screen.findByRole('region', { name: /^المعتمدون/ })).toBeInTheDocument()
    expect(screen.getByText(/بلا رقم — تُرقَّم عند الاعتماد النهائي/)).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a draft whose type dropped fields says so in its details step and lists those values apart', async () => {
    server.use(
      ...handlers({
        ...memo,
        staleDetails: [{ key: 'branch', label: 'Branch code', type: 'TEXT', value: 'HO-01' }],
      }),
    )
    renderRoute('/memos/m1')
    const details = await findStep('Credit proposal details', 'done')
    expect(await within(details).findByText(/This memo type changed since the draft was written/)).toHaveAttribute(
      'role',
      'note',
    )
    expect(within(details).getByRole('heading', { name: 'No longer on this form' })).toBeInTheDocument()
    expect(within(details).getByText('Branch code')).toBeInTheDocument()
    expect(within(details).getByText('HO-01')).toBeInTheDocument()
  })

  it('edits a draft’s details in its details step, starting from what it has', async () => {
    const user = userEvent.setup()
    const bodies: MemoRequest[] = []
    const versions: (string | null)[] = []
    server.use(
      ...handlers(),
      http.put(`${API_ORIGIN}/api/v1/memos/m1`, async ({ request }) => {
        bodies.push((await request.json()) as MemoRequest)
        versions.push(request.headers.get('If-Match'))
        return HttpResponse.json<MemoView>({ ...memo, version: 4 })
      }),
    )
    renderRoute('/memos/m1')

    const details = await findStep('Credit proposal details', 'done')
    await user.click(within(details).getByRole('button', { name: 'Edit' }))
    const amount = await within(details).findByRole('textbox', { name: /Facility amount/ }, { timeout: 3000 })
    expect(amount).toHaveValue('6000000.00')
    expect(within(details).getByRole('radio', { name: 'Working capital' })).toBeChecked()
    await user.click(within(details).getByRole('radio', { name: 'Term loan' }))
    await user.click(within(details).getByRole('button', { name: 'Save and continue' }))
    await waitFor(() => {
      expect(bodies).toHaveLength(1)
    })
    expect(bodies[0]?.metadata).toEqual({ amount: { value: '6000000.00', currency: 'BDT' }, purpose: 'term' })
    expect(versions).toEqual(['"3"'])
  }, 20_000)

  it('links a memo found by searching, and shows why one cannot be linked', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    const asked: unknown[] = []
    const found = (memoId: string, number: string | null, subject: string) => ({
      memoId,
      number,
      subject,
      typeName: 'General memo',
      authorName: 'Rahim Uddin',
      status: 'CLOSED',
      createdAt: '2026-10-02T09:00:00Z',
    })
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/search/memos`, async ({ request }) => {
        asked.push(await request.json())
        return HttpResponse.json([found('m6', null, 'Vendor line'), found('m7', 'CP/0007', 'Old line')])
      }),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/links`, async ({ request }) => {
        const body = (await request.json()) as { targetId: string }
        sent.push(body)
        if (body.targetId === 'm6') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable',
              status: 422,
              errors: [
                {
                  field: 'targetReference',
                  code: 'LINK_TARGET_UNREADABLE',
                  message: 'You cannot open this memo.',
                },
              ],
            },
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          )
        }
        return HttpResponse.json<MemoView>({
          ...memo,
          links: [
            {
              id: 'l1',
              kind: 'SUPERSEDES',
              memoId: 'm7',
              reference: 'CP/0007',
              subject: 'Old line',
              status: 'APPROVED',
              removable: true,
            },
          ],
        })
      }),
    )
    renderRoute('/memos/m1')

    // On a draft the links open from a row of More options (the Draft board); "Link a memo" opens its own dialog (T17).
    await user.click(await screen.findByRole('button', { name: /^More options/ }))
    await user.click(await screen.findByRole('button', { name: 'Add link' }))
    await user.click(await screen.findByRole('button', { name: 'Link a memo' }))
    const dialog = await screen.findByRole('dialog', { name: 'Link a memo' })
    // Nothing chosen: said under the search.
    const box = within(dialog).getByRole('searchbox', { name: 'Find the memo' })
    await user.click(within(dialog).getByRole('button', { name: 'Link' }))
    await waitFor(() => {
      expect(box).toHaveAccessibleDescription(/Choose the memo to link\./)
    })
    await expectNoA11yViolations(dialog)

    // Part of the author's name finds it; each memo says enough to tell it from the others.
    await user.type(box, 'rahim')
    const list = await within(dialog).findByRole('list', { name: 'Memos found' })
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(
      /Unnumbered.*Closed.*Vendor line.*General memo · Rahim Uddin · 2 Oct 2026/,
    )
    expect(asked.at(-1)).toEqual({ q: 'rahim', linkFrom: 'm1' })
    await user.click(within(list).getByRole('button', { name: /^Choose .*Vendor line$/ }))
    const change = within(dialog).getByRole('button', { name: 'Change' })
    expect(change).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Link' }))
    expect(await within(dialog).findByText('You cannot open this memo.')).toBeInTheDocument()

    await user.click(change)
    const again = within(dialog).getByRole('searchbox', { name: 'Find the memo' })
    expect(again).toHaveFocus()
    await user.click(await within(dialog).findByRole('button', { name: /^Choose .*CP\/0007.* · Old line$/ }))
    await user.click(
      within(within(dialog).getByRole('radiogroup', { name: 'How it relates' })).getByRole('radio', {
        name: 'Supersedes',
      }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Link' }))
    expect(await screen.findByRole('link', { name: /CP\/0007/ })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Link a memo' })).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Remove the link to .?CP\/0007/ })).toBeInTheDocument()
    expect(sent).toEqual([
      { targetId: 'm6', kind: 'REFERS_TO' },
      { targetId: 'm7', kind: 'SUPERSEDES' },
    ])
  }, 20_000)

  it('the initiator closes an approved memo', async () => {
    const user = userEvent.setup()
    const closed: unknown[] = []
    const approved: MemoView = { ...memo, status: 'APPROVED', reference: 'CP/0010', allowedActions: ['CLOSE'] }
    server.use(
      ...handlers(approved),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/close`, async ({ request }) => {
        closed.push(await request.json())
        return HttpResponse.json<MemoView>({ ...approved, status: 'CLOSED', allowedActions: [], canLink: false })
      }),
    )
    renderRoute('/memos/m1')

    // Close memo is a page action in the header (redesign E05 §4.1).
    await user.click(await screen.findByRole('button', { name: 'Close memo' }))
    const dialog = await screen.findByRole('dialog', { name: /^Close .?CP\/0010.?[?]$/ })
    await user.type(within(dialog).getByRole('textbox', { name: 'Closing remark (optional)' }), 'Disbursed')
    await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)
    await screen.findByText('Done.')
    expect(closed).toEqual([{ remark: 'Disbursed' }])
  }, 20_000)
})

const FOLLOWED = '0190a8f0-0000-7000-8000-000000000042'

/** A rejected credit proposal the person can read: the memo a follow-up starts from. */
const rejected: MemoView = {
  ...memo,
  id: FOLLOWED,
  reference: 'CP/0042',
  subject: 'Overdraft for Meghna Agro',
  status: 'REJECTED',
  allowedActions: [],
}

const levels: ClassificationLevel[] = [
  { id: 'c1', name: 'Internal', rank: 0 } as ClassificationLevel,
  { id: 'c2', name: 'Confidential', rank: 1 } as ClassificationLevel,
  { id: 'c3', name: 'Secret', rank: 2 } as ClassificationLevel,
]

/** Cleared to Confidential; the credit type defaults to Internal. */
function boundedHandlers() {
  return [
    http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
      HttpResponse.json({
        permissions: [{ key: 'memo.create', tenantWide: true, scopeUnitIds: [] }],
        clearance: { rank: 1, name: 'Confidential' },
      }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memo-types`, () =>
      HttpResponse.json<MemoTypeOption[]>(types.map((t) => ({ ...t, defaultClassificationId: 'c1' }))),
    ),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
      HttpResponse.json<ClassificationLevel[]>(levels),
    ),
  ]
}

describe('new memo and Edit details (redesign E05 T10)', () => {
  it('asks for a subject: "Required." under it, the focus there, and nothing sent', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/memos`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<MemoView>(memo, { status: 201 })
      }),
    )
    const { container } = renderRoute('/memos/new')
    await screen.findByRole('radio', { name: /General memo/ })
    // The NewMemo board (2026-12-13): the type and the subject, then what comes next on the draft.
    expect(await screen.findByRole('heading', { level: 2, name: 'Next, on the draft' })).toBeInTheDocument()
    expect(screen.getByText('Nobody else sees it until you submit.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Create draft' }))
    const subject = screen.getByRole('textbox', { name: /Subject/ })
    expect(await screen.findByText('Required.')).toBeInTheDocument()
    expect(subject).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => {
      expect(subject).toHaveFocus()
    })
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeEnabled()
    expect(bodies).toEqual([])
    await expectNoA11yViolations(container)
  }, 20_000)

  it('a line with the type’s default level; Change offers it and the levels from it up to the person’s clearance', async () => {
    const user = userEvent.setup()
    server.use(...boundedHandlers(), ...handlers())
    renderRoute('/memos/new')
    await user.click(await screen.findByRole('radio', { name: /Credit proposal/ }))
    // The classification is one line (the NewMemo board), the list only once Change is pressed.
    expect(screen.queryByRole('combobox', { name: /Classification/ })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Change the classification (Internal)' }))
    await user.click(await screen.findByRole('combobox', { name: /Classification/ }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      'The type’s default (Internal)',
      'Internal',
      'Confidential',
    ])
  }, 20_000)

  it('follows up a rejected memo: names it, chooses its type and sends followsUpId', async () => {
    const user = userEvent.setup()
    const bodies: MemoRequest[] = []
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/${FOLLOWED}`, () => HttpResponse.json<MemoView>(rejected)),
      http.post(`${API_ORIGIN}/api/v1/memos`, async ({ request }) => {
        bodies.push((await request.json()) as MemoRequest)
        return HttpResponse.json<MemoView>(memo, { status: 201 })
      }),
    )
    const { container, router } = renderRoute(`/memos/new?followsUp=${FOLLOWED}`)

    expect(await screen.findByText(/^Follows up .?CP\/0042.? · Overdraft for Meghna Agro$/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: /Credit proposal/ })).toBeChecked()
    })
    await expectNoA11yViolations(container)
    await user.type(screen.getByRole('textbox', { name: /Subject/ }), 'Overdraft, second try')
    await user.click(screen.getByRole('button', { name: 'Create draft' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect(bodies).toEqual([{ subject: 'Overdraft, second try', typeId: 't1', followsUpId: FOLLOWED }])
  }, 20_000)

  it('a refused follow-up says so in the alert and keeps the form; Remove drops it and keeps what was typed', async () => {
    const user = userEvent.setup()
    const bodies: MemoRequest[] = []
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/${FOLLOWED}`, () => HttpResponse.json<MemoView>(rejected)),
      http.post(`${API_ORIGIN}/api/v1/memos`, async ({ request }) => {
        const body = (await request.json()) as MemoRequest
        bodies.push(body)
        if ('followsUpId' in body) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unprocessable',
              status: 422,
              errors: [{ field: 'followsUpId', code: 'FOLLOW_UP_TARGET_STATE', message: 'Not followable.' }],
            },
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          )
        }
        return HttpResponse.json<MemoView>(memo, { status: 201 })
      }),
    )
    const { router } = renderRoute(`/memos/new?followsUp=${FOLLOWED}`)
    await screen.findByText(/^Follows up /)
    await user.type(screen.getByRole('textbox', { name: /Subject/ }), 'Overdraft, second try')
    await user.click(screen.getByRole('button', { name: 'Create draft' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('That memo cannot be followed up.')
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('Overdraft, second try')

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(screen.queryByText(/^Follows up /)).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Subject/ })).toHaveValue('Overdraft, second try')
    await user.click(screen.getByRole('button', { name: 'Create draft' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/memos/m1')
    })
    expect(bodies.at(-1)).toEqual({ subject: 'Overdraft, second try', typeId: 't1' })
  }, 20_000)

  it('a draft cannot be followed up: the alert says so in place of the banner', async () => {
    server.use(
      ...handlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/${FOLLOWED}`, () =>
        HttpResponse.json<MemoView>({ ...rejected, status: 'DRAFT', reference: null }),
      ),
    )
    renderRoute(`/memos/new?followsUp=${FOLLOWED}`)
    expect(await screen.findByText('That memo cannot be followed up.')).toBeInTheDocument()
    expect(screen.queryByText(/^Follows up /)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
  }, 20_000)

  it('Edit details on a returned memo: a side sheet; a concurrent change is its alert, and the values stay', async () => {
    const user = userEvent.setup()
    const returned: MemoView = { ...memo, status: 'RETURNED', reference: 'CP/0010', allowedActions: ['EDIT'] }
    let reads = 0
    const versions: (string | null)[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => {
        reads += 1
        return HttpResponse.json<MemoView>({ ...returned, version: reads > 1 ? 4 : 3 })
      }),
      http.put(`${API_ORIGIN}/api/v1/memos/m1`, ({ request }) => {
        versions.push(request.headers.get('If-Match'))
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', title: 'Conflict', status: 409 },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
      ...handlers(),
    )
    renderRoute('/memos/m1')

    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit details' })
    // Submitted: no type to change, no details here, the classification fixed.
    expect(within(sheet).queryByRole('combobox', { name: /Memo type/ })).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('textbox', { name: /Facility amount/ })).not.toBeInTheDocument()
    expect(within(sheet).getByRole('combobox', { name: /Classification/ })).toHaveAttribute('data-disabled')
    expect(within(sheet).getByText('Fixed once the memo is submitted.')).toBeInTheDocument()

    const subject = within(sheet).getByRole('textbox', { name: /Subject/ })
    await user.clear(subject)
    await user.type(subject, 'Working capital line, revised')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'This memo changed meanwhile. It has been reloaded; check it and try again.',
    )
    expect(subject).toHaveValue('Working capital line, revised')
    await waitFor(() => {
      expect(reads).toBeGreaterThan(1)
    })
    // The next try carries the version read again.
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(versions).toEqual(['"3"', '"4"'])
    })
  }, 20_000)
})
