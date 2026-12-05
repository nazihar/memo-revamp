import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type {
  CoauthorsRequest,
  CopiesRequest,
  CopiesView,
  DistributionListRequest,
  DistributionListView,
  InterestRequest,
  MemoTypeTemplateView,
  MemoView,
  ReceiptsView,
  ShareRequest,
  ShareView,
} from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { TemplateBlock } from '@/features/memo-types/TemplateBlock'
import { accessHandler, API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders as renderBare } from '@/test/render'
import { typeInPicker } from '@/test/picker'
import { PeopleWithAccess } from './aside/PeopleWithAccess'
import { DistributionListsPage } from './DistributionListsPage'
import { MemoCoauthors } from './MemoCoauthors'
import { MemoInterests } from './MemoInterests'

const renderWithProviders = (ui: React.ReactElement) => renderBare(<ToastProvider>{ui}</ToastProvider>)

const memo = {
  id: 'm1',
  version: 7,
  status: 'DRAFT',
  readingAs: 'INITIATOR',
  initiator: { id: 'u1', name: 'Demo User' },
  coauthors: [{ id: 'u3', name: 'Demo Branch Admin' }],
  interests: [],
  route: [{ ordinal: 1, approver: { id: 'u2', name: 'Demo Head of Credit' } }],
  allowedActions: ['EDIT', 'EDIT_COPIES'],
} as unknown as MemoView

const copies: CopiesView = {
  canEdit: true,
  canAdd: false,
  memoVersion: 7,
  copies: [
    {
      id: 'c1',
      recipient: { kind: 'LIST', id: 'l1', name: 'Credit committee' },
      sendWhen: 'AFTER_APPROVAL',
      sent: 0,
      read: 0,
      addedAt: '2026-11-15T08:00:00Z',
      addedBy: { id: 'u1', name: 'Demo User' },
    },
    {
      id: 'c2',
      recipient: { kind: 'USER', id: 'u5', name: 'Demo Auditor' },
      sendWhen: 'AT_SUBMIT',
      sent: 1,
      read: 1,
      sentAt: '2026-11-15T09:00:00Z',
      addedAt: '2026-11-15T08:00:00Z',
      addedBy: { id: 'u1', name: 'Demo User' },
    },
    {
      id: 'c3',
      recipient: { kind: 'POSITION', id: 'p1', name: 'Credit Administration' },
      sendWhen: 'AT_SUBMIT',
      sent: 2,
      read: 0,
      sentAt: '2026-11-15T09:00:00Z',
      addedAt: '2026-11-15T08:00:00Z',
      addedBy: { id: 'u1', name: 'Demo User' },
    },
  ],
}

const share: ShareView = {
  id: 's1',
  person: { id: 'u7', name: 'Demo Legal Counsel' },
  grantedBy: { id: 'u1', name: 'Demo User' },
  reason: 'Review of the guarantee',
  grantedAt: '2026-11-15T08:00:00Z',
  expiresAt: '2026-12-30T12:00:00Z',
  canRevoke: true,
}

const directory = (people: { id: string; name: string }[]) =>
  http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
    HttpResponse.json({
      users: people.map((p) => ({ person: { id: p.id, displayName: p.name, email: `${p.id}@bank.example` } })),
      positions: [],
      units: [],
    }),
  )

function accessHandlers(over: { copies?: CopiesView; shares?: ShareView[] } = {}) {
  return [
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () => HttpResponse.json(over.copies ?? copies)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json(over.shares ?? [share])),
    http.get(`${API_ORIGIN}/api/v1/distribution-lists`, () =>
      HttpResponse.json<DistributionListView[]>([{ id: 'l2', name: 'Risk team', version: 0, members: [] }]),
    ),
  ]
}

/** The list of one group of People with access, by its heading. */
function group(box: HTMLElement, name: string) {
  const heading = within(box).getByRole('heading', { name })
  const list = heading.parentElement?.querySelector('ul')
  if (!list) throw new Error(`no list under ${name}`)
  return list
}

describe('people with access', () => {
  it('groups the authors, the copies with when they go, and the shares with by whom, until when and why', async () => {
    const user = userEvent.setup()
    let revoked = false
    server.use(
      ...accessHandlers(),
      http.delete(`${API_ORIGIN}/api/v1/memos/m1/shares/s1`, () => {
        revoked = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderWithProviders(<PeopleWithAccess memo={memo} me="u1" onProblem={() => undefined} />)
    const box = screen.getByRole('region', { name: 'People with access' })
    const authors = group(box, 'Authors')
    expect(within(authors).getByText('Demo User (you)')).toBeInTheDocument()
    expect(within(authors).getByText('Initiator')).toBeInTheDocument()
    expect(within(authors).getByText('Demo Branch Admin')).toBeInTheDocument()
    expect(within(authors).getByText('Co-author')).toBeInTheDocument()

    await within(box).findByRole('heading', { name: 'Copies' })
    const rows = within(group(box, 'Copies')).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Credit committeelist · after approvalAfter approval'),
      expect.stringContaining('Demo Auditorperson · at submitSent'),
      expect.stringContaining('Credit Administrationposition · 2 people · at submitSent'),
    ])

    const shared = group(box, 'Shared with')
    expect(within(shared).getByText('Demo Legal Counsel')).toBeInTheDocument()
    expect(within(shared).getByText(/^by Demo User · until .*30.*2026$/)).toBeInTheDocument()
    expect(within(shared).getByText('Review of the guarantee')).toBeInTheDocument()
    expect(within(box).getByText('Approvers on the route can read it too.')).toBeInTheDocument()

    expect(within(box).getByRole('button', { name: 'Share' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Copy to…' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Copies and receipts' })).toBeInTheDocument()
    await user.click(within(shared).getByRole('button', { name: 'Revoke Demo Legal Counsel' }))
    await vi.waitFor(() => {
      expect(revoked).toBe(true)
    })
    await expectNoA11yViolations(container)
  })

  it('says copies due after approval were not sent when the memo was rejected', async () => {
    server.use(...accessHandlers({ shares: [] }))
    renderWithProviders(
      <PeopleWithAccess
        memo={{ ...memo, status: 'REJECTED', allowedActions: [] }}
        me="u1"
        onProblem={() => undefined}
      />,
    )
    const box = screen.getByRole('region', { name: 'People with access' })
    await within(box).findByRole('heading', { name: 'Copies' })
    const unsent = within(group(box, 'Copies')).getAllByRole('listitem')[0]
    expect(unsent).toHaveTextContent('Credit committee')
    expect(unsent).toHaveTextContent('Not sent')
    expect(within(box).getByText('Copies due after approval are not sent: it was rejected.')).toBeInTheDocument()
    expect(within(box).queryByRole('heading', { name: 'Shared with' })).not.toBeInTheDocument()
  })

  it('says a copy can change again when it comes back, to the initiator of a memo in review', async () => {
    server.use(...accessHandlers({ copies: { ...copies, canEdit: false }, shares: [] }))
    renderWithProviders(
      <PeopleWithAccess memo={{ ...memo, status: 'IN_REVIEW' }} me="u1" onProblem={() => undefined} />,
    )
    expect(await screen.findByText('Copies can be changed again if the memo comes back to you.')).toBeInTheDocument()
  })

  it('tells a copy recipient they read for information, and offers them neither sharing, copies nor receipts', async () => {
    server.use(...accessHandlers({ copies: { ...copies, canEdit: false }, shares: [] }))
    renderWithProviders(<PeopleWithAccess memo={{ ...memo, readingAs: 'COPY' }} me="u5" onProblem={() => undefined} />)
    expect(screen.getByRole('note')).toHaveTextContent('You received a copy of this memo for information')
    expect(await screen.findByRole('heading', { name: 'Copies' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy to…' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copies and receipts' })).not.toBeInTheDocument()
  })

  it('offers the receipts to an auditor who reads the memo', async () => {
    server.use(...accessHandlers({ copies: { ...copies, canEdit: false }, shares: [] }), accessHandler(['audit.read']))
    renderWithProviders(<PeopleWithAccess memo={{ ...memo, readingAs: 'FORUM' }} me="u9" onProblem={() => undefined} />)
    expect(await screen.findByRole('button', { name: 'Copies and receipts' })).toBeInTheDocument()
  })

  it('shares with a reason', async () => {
    const user = userEvent.setup()
    let body: ShareRequest | undefined
    server.use(
      ...accessHandlers({ shares: [] }),
      directory([{ id: 'u7', name: 'Demo Legal Counsel' }]),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/shares`, async ({ request }) => {
        body = (await request.json()) as ShareRequest
        return HttpResponse.json({ ...share }, { status: 201 })
      }),
    )
    renderWithProviders(<PeopleWithAccess memo={memo} me="u1" onProblem={() => undefined} />)
    await user.click(screen.getByRole('button', { name: 'Share' }))
    const dialog = await screen.findByRole('dialog', { name: 'Share this memo' })
    const share_ = within(dialog).getByRole('button', { name: 'Share' })
    // Never disabled for a mistake (redesign E02 T4): the two required fields say so.
    await user.click(share_)
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    await typeInPicker(user, within(dialog).getByRole('combobox', { name: /Person/ }), 'Demo Le')
    await user.click(await screen.findByRole('option', { name: /Demo Legal Counsel/ }))
    await user.type(within(dialog).getByLabelText(/Reason/), 'Review of the guarantee')
    await user.click(share_)
    await vi.waitFor(() => {
      expect(body).toEqual({ userId: 'u7', reason: 'Review of the guarantee', expiresAt: null })
    })
  })

  it('edits copies before submit: unsent recipients with when to send, saved with the memo version', async () => {
    const user = userEvent.setup()
    let sent: { body: CopiesRequest; ifMatch: string | null } | undefined
    server.use(
      ...accessHandlers(),
      http.put(`${API_ORIGIN}/api/v1/memos/m1/copies`, async ({ request }) => {
        sent = { body: (await request.json()) as CopiesRequest, ifMatch: request.headers.get('If-Match') }
        return HttpResponse.json(copies)
      }),
    )
    renderWithProviders(<PeopleWithAccess memo={memo} me="u1" onProblem={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Copy to…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Copy to' })
    // The copies already sent are listed but cannot change.
    expect(within(dialog).getByText('Demo Auditor')).toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox', { name: 'When to send to Demo Auditor' })).not.toBeInTheDocument()
    await expectNoA11yViolations(document.body)
    await user.click(within(dialog).getByRole('combobox', { name: /distribution list/ }))
    await user.click(await screen.findByRole('option', { name: 'Risk team' }))
    await user.click(within(dialog).getByRole('combobox', { name: 'When to send to Credit committee' }))
    await user.click(await screen.findByRole('option', { name: 'At submit' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => {
      expect(sent).toEqual({
        ifMatch: '"7"',
        body: {
          copies: [
            { kind: 'LIST', id: 'l1', sendWhen: 'AT_SUBMIT' },
            { kind: 'LIST', id: 'l2', sendWhen: 'AFTER_APPROVAL' },
          ],
        },
      })
    })
  })

  it('removes an unsent copy, and keeps the list the server refused with its reason', async () => {
    const user = userEvent.setup()
    let sent: CopiesRequest | undefined
    server.use(
      ...accessHandlers(),
      http.put(`${API_ORIGIN}/api/v1/memos/m1/copies`, async ({ request }) => {
        sent = (await request.json()) as CopiesRequest
        return HttpResponse.json(
          { status: 400, title: 'Invalid', errors: [{ field: 'copies', code: 'X', message: 'Not today.' }] },
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
    )
    renderWithProviders(<PeopleWithAccess memo={memo} me="u1" onProblem={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Copy to…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Copy to' })
    await user.click(within(dialog).getByRole('button', { name: 'Remove Credit committee' }))
    expect(within(dialog).queryByText('Credit committee')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Not today.')).toBeInTheDocument()
    expect(sent).toEqual({ copies: [] })
  })

  it('after approval adds copies only, and asks for someone before saving', async () => {
    const user = userEvent.setup()
    let added: CopiesRequest | undefined
    server.use(
      ...accessHandlers({ copies: { ...copies, canEdit: false, canAdd: true } }),
      directory([{ id: 'u8', name: 'Demo Head of Finance' }]),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/copies/additions`, async ({ request }) => {
        added = (await request.json()) as CopiesRequest
        return HttpResponse.json(copies)
      }),
    )
    renderWithProviders(<PeopleWithAccess memo={{ ...memo, status: 'APPROVED' }} me="u1" onProblem={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Copy to…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Copy to' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByText('Add a person, a position or a list.')).toBeInTheDocument()
    const person = within(dialog).getByRole('combobox', { name: 'Add a person' })
    expect(person).toHaveAttribute('aria-invalid', 'true')
    await typeInPicker(user, person, 'Head of Fin')
    await user.click(await screen.findByRole('option', { name: /Demo Head of Finance/ }))
    // After approval a copy goes at once: no "when" to choose.
    expect(within(dialog).queryByRole('combobox', { name: /When to send/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => {
      expect(added).toEqual({ copies: [{ kind: 'USER', id: 'u8', sendWhen: 'AFTER_APPROVAL' }] })
    })
  })

  it('lists receipts in a table: who opened which version, when it was sent, and who was not sent the copy', async () => {
    const user = userEvent.setup()
    server.use(
      ...accessHandlers(),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/receipts`, () =>
        HttpResponse.json<ReceiptsView>({
          copies: [
            {
              person: { id: 'u5', name: 'Demo Auditor' },
              openedAt: '2026-11-15T09:30:00Z',
              documentVersion: 2,
              outcome: 'SENT',
            },
            { person: { id: 'u8', name: 'Demo Teller' }, via: 'Credit Administration', outcome: 'SENT' },
            { person: { id: 'u9', name: 'Demo Clerk' }, via: 'Credit committee', outcome: 'NOT_CLEARED' },
          ],
          approvers: [{ person: { id: 'u2', name: 'Demo Head of Credit' } }],
        }),
      ),
    )
    renderWithProviders(<PeopleWithAccess memo={memo} me="u1" onProblem={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Copies and receipts' }))
    const dialog = await screen.findByRole('dialog', { name: 'Copies and receipts' })
    const table = await within(dialog).findByRole('table', { name: 'Copies' })
    const auditor = within(table).getByRole('rowheader', { name: 'Demo Auditor' }).closest('tr')
    expect(auditor).toHaveTextContent(/Sent .*15.*2026/)
    expect(auditor).toHaveTextContent(/Opened .*15.*2026.*\(v2\)/)
    const teller = within(table).getByRole('rowheader', { name: 'Demo Teller' }).closest('tr')
    expect(teller).toHaveTextContent('Credit Administration')
    expect(teller).toHaveTextContent('Not opened yet')
    expect(within(table).getByRole('rowheader', { name: 'Demo Clerk' }).closest('tr')).toHaveTextContent(
      'Not sent: not cleared',
    )
    const approvers = within(dialog).getByRole('table', { name: 'Approvers' })
    expect(within(approvers).getByRole('rowheader', { name: 'Demo Head of Credit' }).closest('tr')).toHaveTextContent(
      'Not opened yet',
    )
  })
})

describe('co-authors', () => {
  it('adds a co-author in a dialog that checks the person first, and removes one', async () => {
    const user = userEvent.setup()
    const bodies: CoauthorsRequest[] = []
    server.use(
      directory([
        { id: 'u3', name: 'Demo Branch Admin' },
        { id: 'u4', name: 'Demo Credit Analyst' },
      ]),
      http.put(`${API_ORIGIN}/api/v1/memos/m1/coauthors`, async ({ request }) => {
        bodies.push((await request.json()) as CoauthorsRequest)
        return HttpResponse.json(memo)
      }),
    )
    const changed = vi.fn()
    renderWithProviders(<MemoCoauthors memo={memo} me="u1" onChanged={changed} onProblem={() => undefined} />)
    const box = screen.getByRole('region', { name: 'Co-authors' })
    expect(within(box).getByText(/Only you submit it/)).toBeInTheDocument()

    await user.click(within(box).getByRole('button', { name: 'Add a co-author' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a co-author' })
    const add = within(dialog).getByRole('button', { name: 'Add' })
    await user.click(add)
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    const person = within(dialog).getByRole('combobox', { name: /Person/ })
    await typeInPicker(user, person, 'Demo Br')
    await user.click(await screen.findByRole('option', { name: /Demo Branch Admin/ }))
    expect(within(dialog).getByText('Already a co-author.')).toBeInTheDocument()
    await typeInPicker(user, person, 'Demo Cr')
    await user.click(await screen.findByRole('option', { name: /Demo Credit Analyst/ }))
    await user.click(add)
    await vi.waitFor(() => {
      expect(bodies).toEqual([{ userIds: ['u3', 'u4'] }])
    })
    expect(changed).toHaveBeenCalled()

    await user.click(within(box).getByRole('button', { name: 'Remove Demo Branch Admin' }))
    await vi.waitFor(() => {
      expect(bodies).toEqual([{ userIds: ['u3', 'u4'] }, { userIds: [] }])
    })
  })

  it('tells a co-author what they may do, and gives them nothing to change', () => {
    renderWithProviders(
      <MemoCoauthors memo={{ ...memo, readingAs: 'COAUTHOR' }} me="u3" onChanged={vi.fn()} onProblem={vi.fn()} />,
    )
    const box = screen.getByRole('region', { name: 'Co-authors' })
    expect(within(box).getByRole('note')).toHaveTextContent('You are a co-author')
    expect(within(box).getByText('Demo Branch Admin (you)')).toBeInTheDocument()
    expect(within(box).getByText('The initiator named them to help write the draft.')).toBeInTheDocument()
    expect(within(box).queryByRole('button')).not.toBeInTheDocument()
  })

  it('is not shown once submitted without co-authors', () => {
    renderWithProviders(
      <MemoCoauthors
        memo={{ ...memo, status: 'IN_REVIEW', coauthors: [] }}
        me="u1"
        onChanged={vi.fn()}
        onProblem={vi.fn()}
      />,
    )
    expect(screen.queryByRole('region', { name: 'Co-authors' })).not.toBeInTheDocument()
  })
})

describe('declared interests', () => {
  it('declares an interest with a person and a reason, both required, and removes one', async () => {
    const user = userEvent.setup()
    let declared: InterestRequest | undefined
    let removed = false
    const after = { ...memo, interests: [{ id: 'u6', name: 'Demo Risk Officer' }] }
    server.use(
      directory([{ id: 'u6', name: 'Demo Risk Officer' }]),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/interests`, async ({ request }) => {
        declared = (await request.json()) as InterestRequest
        return HttpResponse.json(after)
      }),
      http.delete(`${API_ORIGIN}/api/v1/memos/m1/interests/u6`, () => {
        removed = true
        return HttpResponse.json(memo)
      }),
    )
    const changed = vi.fn()
    function Harness() {
      const [view, setView] = useState(memo)
      return (
        <MemoInterests
          memo={view}
          editable
          onChanged={(next) => {
            changed(next)
            setView(next)
          }}
          onProblem={vi.fn()}
        />
      )
    }
    renderWithProviders(<Harness />)
    const box = screen.getByRole('region', { name: 'Declared interests' })
    expect(within(box).getByText('Nobody has declared an interest.')).toBeInTheDocument()
    await user.click(within(box).getByRole('button', { name: 'Declare interest' }))
    const dialog = await screen.findByRole('dialog', { name: 'Declare interest' })
    const declare = within(dialog).getByRole('button', { name: 'Declare interest' })
    await user.click(declare)
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    await typeInPicker(user, within(dialog).getByRole('combobox', { name: /Person/ }), 'Demo Ri')
    await user.click(await screen.findByRole('option', { name: /Demo Risk Officer/ }))
    await user.type(within(dialog).getByLabelText(/Reason/), 'Holds shares in a supplier of the client.')
    await user.click(declare)
    await vi.waitFor(() => {
      expect(declared).toEqual({ userId: 'u6', reason: 'Holds shares in a supplier of the client.' })
    })
    expect(changed).toHaveBeenCalledWith(after)

    await user.click(screen.getByRole('button', { name: 'Remove Demo Risk Officer' }))
    await vi.waitFor(() => {
      expect(removed).toBe(true)
    })
  })

  it('shows the list read-only to others', () => {
    renderWithProviders(
      <MemoInterests
        memo={{ ...memo, interests: [{ id: 'u6', name: 'Demo Risk Officer' }] }}
        editable={false}
        onChanged={vi.fn()}
        onProblem={vi.fn()}
      />,
    )
    const box = screen.getByRole('region', { name: 'Declared interests' })
    expect(within(box).getByText('Demo Risk Officer')).toBeInTheDocument()
    expect(within(box).queryByRole('button')).not.toBeInTheDocument()
  })

  it('is not shown to others when there is none', () => {
    renderWithProviders(<MemoInterests memo={memo} editable={false} onChanged={vi.fn()} onProblem={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Declared interests' })).not.toBeInTheDocument()
  })
})

describe('memo-type template', () => {
  const info: MemoTypeTemplateView = {
    owner: 'tv1',
    template: {
      fileId: 'f1',
      versionId: 'fv1',
      name: 'letterhead.docx',
      sizeBytes: 20480,
      uploadedAt: '2026-11-15T08:00:00Z',
      tags: ['subject', 'amout'],
      problems: [
        {
          code: 'UNKNOWN_TAG',
          part: 'Body',
          paragraph: 4,
          excerpt: 'Amount: {{amout}}',
          tag: 'amout',
          suggestion: 'amount',
        },
      ],
      previewed: false,
    },
    available: [{ tag: 'subject', label: 'Subject', kind: 'VALUE' }],
  }

  it('lists what the check found, with where and a suggestion, and holds the preview back until fixed', async () => {
    server.use(http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/template`, () => HttpResponse.json(info)))
    renderWithProviders(<TemplateBlock typeId="t1" number={2} revision={3} draft />)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(/Unknown tag amout/)).toBeInTheDocument()
    expect(within(alert).getByText(/Body, paragraph 4: “Amount: \{\{amout\}\}”/)).toBeInTheDocument()
    expect(within(alert).getByText('Did you mean amount?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview as PDF' })).toBeDisabled()
    expect(screen.getByText('Preview it before submitting the version')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy {{subject}}' })).toBeInTheDocument()
  })

  it('removes the template with the version revision', async () => {
    const user = userEvent.setup()
    let ifMatch: string | null = null
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/template`, () =>
        HttpResponse.json({ ...info, template: { ...info.template, problems: [] } }),
      ),
      http.delete(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/template`, ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<TemplateBlock typeId="t1" number={2} revision={3} draft />)
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await vi.waitFor(() => {
      expect(ifMatch).toBe('"3"')
    })
  })

  it('is read-only outside a draft', async () => {
    server.use(http.get(`${API_ORIGIN}/api/v1/admin/memo-types/t1/versions/2/template`, () => HttpResponse.json(info)))
    renderWithProviders(<TemplateBlock typeId="t1" number={2} revision={3} draft={false} />)
    expect(await screen.findByText(/letterhead\.docx/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(screen.queryByText('Replace the template')).not.toBeInTheDocument()
  })
})

describe('distribution lists', () => {
  it('creates a list of people and positions', async () => {
    const user = userEvent.setup()
    let body: DistributionListRequest | undefined
    server.use(
      http.get(`${API_ORIGIN}/api/v1/distribution-lists`, () => HttpResponse.json([])),
      http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
        HttpResponse.json({
          users: [{ person: { id: 'u5', displayName: 'Demo Auditor', email: 'audit@bank.example' } }],
          positions: [],
          units: [],
        }),
      ),
      http.post(`${API_ORIGIN}/api/v1/distribution-lists`, async ({ request }) => {
        body = (await request.json()) as DistributionListRequest
        return HttpResponse.json({ id: 'l9', name: 'Audit', version: 0, members: [] }, { status: 201 })
      }),
    )
    renderWithProviders(<DistributionListsPage />)
    expect(await screen.findByText('No distribution lists yet.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add list' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add list' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('A name and at least one member are required.')
    await user.type(within(dialog).getByLabelText(/^Name/), 'Audit')
    await typeInPicker(user, within(dialog).getByRole('combobox', { name: 'Member' }), 'Demo Au')
    await user.click(await screen.findByRole('option', { name: /Demo Auditor/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add member' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => {
      expect(body).toEqual({ name: 'Audit', members: [{ kind: 'USER', id: 'u5' }] })
    })
  })
})
