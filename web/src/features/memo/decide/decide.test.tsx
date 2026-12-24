import { useQuery } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { getMemoOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { HistoryRound, Me, MemoView, SigningPreviewView } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { useSession } from '@/features/auth/session'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { API_ORIGIN, server, sessionHandler, signedInSession, signingPreviewHandler } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { DecisionDialog } from './DecisionDialog'
import type { DecisionKind } from './decision-kinds'

const API = `${API_ORIGIN}/api/v1`
const ME = signedInSession().user?.id ?? ''

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'M-2026-00042',
  subject: 'Budget transfer to the treasury',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 0, name: 'Public' },
  status: 'IN_REVIEW',
  initiator: { id: 'u1', name: 'Alice Author' },
  document: {
    fileId: 'f1',
    fileVersion: 1,
    versionId: 'v1',
    number: 2,
    name: 'budget.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-11-10T08:00:00Z',
  },
  route: [],
  round: 2,
  holders: [{ id: 'u2', name: 'Bob Approver' }],
  myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: false },
  sendBackTargets: [
    { stepId: 's1', name: 'Department review', holder: { id: 'u2', name: 'Bob Approver' } },
    { stepId: 's2', name: 'Finance review', holder: { id: 'u3', name: 'Carol Approver' } },
  ],
  allowedActions: ['APPROVE', 'RETURN', 'REJECT'],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-10T08:00:00Z',
  version: 4,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: true,
  coauthors: [],
  rendition: 'NONE',
}

const history: HistoryRound[] = [
  {
    round: 2,
    current: true,
    reminders: [],
    actions: [
      {
        seq: 4,
        kind: 'ASK',
        actor: { id: 'u2', name: 'Farhana Rahman' },
        remark: 'Is the October valuation from the panel valuer?',
        occurredAt: '2026-11-17T09:12:00Z',
        to: [{ id: ME, name: 'Nadia Karim' }],
        details: {},
      },
      {
        seq: 5,
        kind: 'REFER',
        actor: { id: 'u2', name: 'Farhana Rahman' },
        remark: 'Is 1.4× cover enough?',
        occurredAt: '2026-11-17T09:20:00Z',
        to: [{ id: ME, name: 'Nadia Karim' }],
        details: {},
      },
    ],
  },
]

/** What the dialog sent: the address, the body and the `Idempotency-Key`. */
interface Sent {
  path: string
  body: unknown
  key: string
}

/** Every decision endpoint answers with the memo; [answer] may refuse a call instead. */
function decisionHandlers(sent: Sent[], answer?: (n: number) => Response | undefined) {
  const record = async ({ request }: { request: Request }) => {
    const text = await request.text()
    sent.push({
      path: new URL(request.url).pathname.replace('/api/v1', ''),
      body: text ? (JSON.parse(text) as unknown) : undefined,
      key: request.headers.get('Idempotency-Key') ?? '',
    })
    return answer?.(sent.length) ?? HttpResponse.json<MemoView>({ ...memo, version: 5, myTask: null })
  }
  return [http.post(`${API}/tasks/k1/:action`, record), http.post(`${API}/memos/m1/:action`, record)]
}

const directory = http.get(`${API}/directory/search`, ({ request }) => {
  const q = new URL(request.url).searchParams.get('q') ?? ''
  const person = q.startsWith('Car')
    ? { id: 'u3', displayName: 'Carol Approver', email: 'carol@bank.example' }
    : { id: 'u4', displayName: 'Dina Director', email: 'dina@bank.example' }
  return HttpResponse.json({ users: [{ person }], positions: [], units: [] })
})

/** The page's read of the memo, so a reload after a conflict has someone to fetch it for. */
function MemoReader() {
  useQuery(getMemoOptions({ path: { id: 'm1' } }))
  return null
}

/** The dialog opens in a page of a signed-in person, whose session is known by then. */
function SignedIn({ children }: { children: ReactNode }) {
  return useSession().data ? children : null
}

function open(kind: DecisionKind, view: MemoView = memo) {
  const onDone = vi.fn()
  const onClose = vi.fn()
  const result = renderWithProviders(
    <ToastProvider>
      <StepUpProvider>
        <MemoReader />
        <SignedIn>
          <DecisionDialog memo={view} kind={kind} onClose={onClose} onDone={onDone} />
        </SignedIn>
      </StepUpProvider>
    </ToastProvider>,
  )
  return { ...result, onDone, onClose }
}

function baseHandlers(sent: Sent[], answer?: (n: number) => Response | undefined) {
  return [
    sessionHandler(signedInSession()),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>(memo)),
    http.get(`${API}/memos/m1/history`, () => HttpResponse.json<HistoryRound[]>(history)),
    http.get(`${API}/me`, () =>
      HttpResponse.json<Me>({
        id: ME,
        email: 'nadia@bank.example',
        displayName: 'Nadia Karim',
        mfaEnrolled: true,
        tenantAdmin: false,
      }),
    ),
    directory,
    ...decisionHandlers(sent, answer),
  ]
}

describe('decision dialogs', () => {
  it('needs a remark to return: the error is under the field, the focus goes there, the button stays enabled', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    const { onDone, container } = open('return')

    const dialog = await screen.findByRole('dialog', { name: /^Return .?M-2026-00042.? to its author[?]$/ })
    expect(within(dialog).getByText('Say what needs to change. They can resubmit it.')).toBeInTheDocument()
    expect(within(dialog).getByText('Goes on the note sheet with your name and position.')).toBeInTheDocument()
    const remark = await within(dialog).findByRole('textbox', { name: 'Remark' })
    await user.click(within(dialog).getByRole('button', { name: 'Return' }))

    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    await waitFor(() => {
      expect(remark).toHaveFocus()
    })
    expect(remark).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('button', { name: 'Return' })).toBeEnabled()
    expect(sent).toEqual([])
    await expectNoA11yViolations(container)

    await user.type(remark, 'Please add annex B')
    await user.click(within(dialog).getByRole('button', { name: 'Return' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    // A note-sheet remark goes as the note (ADR-0049).
    expect(sent).toHaveLength(1)
    expect(sent[0]?.path).toBe('/tasks/k1/return')
    expect(sent[0]?.body).toMatchObject({ remarkBody: { type: 'doc' } })
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/)
    expect(await screen.findByText('Done.')).toBeInTheDocument()
  }, 20_000)

  it('on a conflict says the memo changed, reloads it and keeps the text', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    let reads = 0
    server.use(
      http.get(`${API}/memos/m1`, () => {
        reads += 1
        return HttpResponse.json<MemoView>(memo)
      }),
      ...baseHandlers(sent, (n) =>
        n === 1 ? HttpResponse.json({ type: 'urn:memo:problem:conflict', status: 409 }, { status: 409 }) : undefined,
      ),
    )
    const { onDone } = open('sendBack')

    const dialog = await screen.findByRole('dialog', { name: /^Send .?M-2026-00042.? back[?]$/ })
    // The first step done this round is chosen to start with.
    expect(within(dialog).getByRole('combobox', { name: /Send back to/ })).toHaveTextContent(
      'Department review (Bob Approver)',
    )
    const remark = within(dialog).getByRole('textbox', { name: 'Remark' })
    await user.type(remark, 'Recheck the figures')
    await waitFor(() => {
      expect(reads).toBe(1)
    })
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('This memo changed meanwhile. It has been reloaded; check it and try again.')
    await waitFor(() => {
      expect(reads).toBe(2)
    })
    expect(remark).toHaveValue('Recheck the figures')
    expect(onDone).not.toHaveBeenCalled()

    // The retry goes with the same key; the server rolled the refused one back.
    await user.click(within(dialog).getByRole('button', { name: 'Send back' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(sent.map((s) => s.body)).toEqual([
      { targetStepId: 's1', remark: 'Recheck the figures' },
      { targetStepId: 's1', remark: 'Recheck the figures' },
    ])
    expect(sent[1]?.key).toBe(sent[0]?.key)
  }, 20_000)

  it('keeps a remark that was closed without sending until the decision is sent (item 16)', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    const kept: MemoView = { ...memo, id: 'm1', myTask: { id: 'k1', role: 'DECIDE', waiting: false, shared: true } }
    const first = open('reject', kept)
    let dialog = await screen.findByRole('dialog', { name: /^Reject / })
    await user.type(await within(dialog).findByRole('textbox', { name: 'Remark' }), 'Not within the limits')
    await user.keyboard('{Escape}')
    // Nothing is lost, so nothing is asked.
    await waitFor(() => {
      expect(first.onClose).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    first.unmount()

    const second = open('reject', kept)
    dialog = await screen.findByRole('dialog', { name: /^Reject / })
    const remark = await within(dialog).findByRole('textbox', { name: 'Remark' })
    expect(remark).toHaveTextContent('Not within the limits')
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    await waitFor(() => {
      expect(second.onDone).toHaveBeenCalledTimes(1)
    })
    expect(JSON.stringify(sent[0]?.body)).toContain('Not within the limits')
    second.unmount()

    open('reject', kept)
    dialog = await screen.findByRole('dialog', { name: /^Reject / })
    expect(await within(dialog).findByRole('textbox', { name: 'Remark' })).not.toHaveTextContent('Not within')
  }, 30_000)

  it('approves through step-up with the same key', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(
      ...baseHandlers(sent, (n) =>
        n === 1
          ? HttpResponse.json({ type: 'urn:memo:problem:step-up-required', status: 401 }, { status: 401 })
          : undefined,
      ),
      http.post(`${API}/auth/step-up`, () => HttpResponse.json({ state: 'AUTHENTICATED' })),
    )
    const { onDone } = open('approve')

    const dialog = await screen.findByRole('dialog', { name: /^Approve .?M-2026-00042.?[?]$/ })
    expect(
      within(dialog).getByText('You approve document version 2. You may be asked to confirm it is you.'),
    ).toBeInTheDocument()
    expect(await within(dialog).findByRole('textbox', { name: 'Remark (optional)' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByRole('textbox', { name: /Code/ }), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(sent.map((s) => s.path)).toEqual(['/tasks/k1/approve', '/tasks/k1/approve'])
    expect(sent[1]?.key).toBe(sent[0]?.key)
    // No remark: nothing but the decision, and that there is no saved signature to place.
    expect(sent[1]?.body).toEqual({ signatureId: null })
  }, 20_000)

  it('shows the signature that is placed and sends it; one saved since is shown before trying again', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    let saved = 's1'
    server.use(
      ...baseHandlers(sent, (n) =>
        n === 1
          ? HttpResponse.json(
              { type: 'urn:memo:problem:conflict', status: 409, reason: 'SIGNATURE_CHANGED' },
              { status: 409 },
            )
          : undefined,
      ),
      http.get(`${API}/memos/m1/signing-preview`, () =>
        HttpResponse.json<SigningPreviewView>({
          required: true,
          name: 'Nadia Karim',
          position: 'Unit Head',
          actingFor: 'Head of Credit',
          signatureId: saved,
        }),
      ),
    )
    const { onDone } = open('approve')
    const dialog = await screen.findByRole('dialog', { name: /^Approve / })
    const placed = await within(dialog).findByRole('region', { name: 'What goes on the memo' })
    const picture = await within(placed).findByRole('img', { name: 'Signature of Nadia Karim' })
    expect(picture).toHaveAttribute('src', '/api/v1/me/signature/picture?v=s1')
    // Acting for another, their position is said instead of one's own.
    expect(placed).toHaveTextContent('Acting for Head of Credit')
    expect(placed).not.toHaveTextContent('Unit Head')
    expect(placed).toHaveTextContent('The date and time are added when you approve')

    saved = 's2'
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Your saved signature changed since you opened this',
    )
    await waitFor(() => {
      expect(within(dialog).getByRole('img', { name: 'Signature of Nadia Karim' })).toHaveAttribute(
        'src',
        '/api/v1/me/signature/picture?v=s2',
      )
    })
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(sent.map((s) => s.body)).toEqual([{ signatureId: 's1' }, { signatureId: 's2' }])
  })

  it('asks for a signature when the memo type needs one and there is none; without it nothing is sent', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent), signingPreviewHandler({ required: true }))
    open('approve')
    const dialog = await screen.findByRole('dialog', { name: /^Approve / })
    const add = await within(dialog).findByRole('region', { name: 'Add your signature to approve' })
    expect(add).toHaveTextContent('This memo type needs one. It is saved for next time.')
    expect(await within(add).findByRole('tab', { name: 'Draw' })).toHaveAttribute('aria-selected', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Save and approve' }))
    expect(await within(add).findByRole('alert')).toHaveTextContent('Draw your signature, or upload a picture of it.')
    expect(sent).toEqual([])
    await expectNoA11yViolations(dialog)
  })

  it('returning never shows a signature', async () => {
    server.use(...baseHandlers([]))
    open('return')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText('What goes on the memo')).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/date and time are added/)).not.toBeInTheDocument()
  })

  it('says so when the step-up is cancelled, keeps what was typed, and sends nothing more', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(
      ...baseHandlers(sent, () =>
        HttpResponse.json({ type: 'urn:memo:problem:step-up-required', status: 401 }, { status: 401 }),
      ),
    )
    const { onDone } = open('approve')
    const dialog = await screen.findByRole('dialog', { name: /^Approve / })
    await user.type(await within(dialog).findByRole('textbox', { name: 'Remark (optional)' }), 'Agreed with the cover')
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(stepUp).getByRole('button', { name: 'Cancel' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You did not confirm it is you, so nothing was sent.',
    )
    // Cancel returns to the dialog that asked, with what was typed (redesign E05 T9).
    expect(within(dialog).getByRole('textbox', { name: 'Remark (optional)' })).toHaveTextContent(
      'Agreed with the cover',
    )
    expect(sent).toHaveLength(1)
    expect(onDone).not.toHaveBeenCalled()
  }, 20_000)

  it('asks whom to forward to and focuses the first mistake, then forwards', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    const { onDone } = open('forward')

    const dialog = await screen.findByRole('dialog', { name: /^Forward .?M-2026-00042.?[?]$/ })
    await user.click(within(dialog).getByRole('button', { name: 'Forward' }))
    // The kit's one word for an empty field, under each (owner feedback 2026-12-19).
    expect(await within(dialog).findAllByText('Required.')).toHaveLength(2)
    const person = within(dialog).getByRole('combobox', { name: /Person/ })
    expect(person).toHaveAccessibleDescription('Required.')
    expect(within(dialog).getByRole('textbox', { name: 'Remark' })).toHaveAccessibleDescription('Required.')
    await waitFor(() => {
      expect(person).toHaveFocus()
    })

    await typeInPicker(user, person, 'Carol')
    await user.click(await screen.findByRole('option', { name: /Carol Approver/ }))
    await waitFor(() => {
      expect(person).not.toHaveAttribute('aria-invalid')
    })
    await user.type(within(dialog).getByRole('textbox', { name: 'Remark' }), 'Carol holds the budget')
    await user.click(within(dialog).getByRole('button', { name: 'Forward' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(calls(sent)).toEqual([{ path: '/tasks/k1/forward', body: { to: 'u3', remark: 'Carol holds the budget' } }])
  }, 20_000)

  it('asks for opinions of up to ten people, counting them', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    open('refer')

    const dialog = await screen.findByRole('dialog', { name: /^Ask for opinions on / })
    expect(within(dialog).getByText('0 of 10 chosen.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Ask for opinions' }))
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: /People/ })).toHaveAccessibleDescription(/Required\./)
    })

    await typeInPicker(user, within(dialog).getByRole('combobox', { name: /People/ }), 'Dina')
    await user.click(await screen.findByRole('option', { name: /Dina Director/ }))
    expect(await within(dialog).findByText('1 of 10 chosen.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Remove Dina Director' })).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: 'Remark' }), 'Is the collateral enough?')
    await user.click(within(dialog).getByRole('button', { name: 'Ask for opinions' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]?.body).toEqual({ to: ['u4'], remark: 'Is the collateral enough?' })
  }, 20_000)

  it('quotes the question an answer replies to and needs the answer', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    open('answer', { ...memo, myTask: { id: 'k1', role: 'CLARIFY', waiting: false, shared: false } })

    const dialog = await screen.findByRole('dialog', { name: /^Answer the question on / })
    expect(await within(dialog).findByText('Is the October valuation from the panel valuer?')).toBeInTheDocument()
    expect(within(dialog).getByText(/^Farhana Rahman asked · /)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Answer' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: 'Your answer' }), 'Yes, the panel valuer.')
    await user.click(within(dialog).getByRole('button', { name: 'Answer' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(sent[0]).toMatchObject({ path: '/tasks/k1/answer', body: { remark: 'Yes, the panel valuer.' } })
  }, 20_000)

  it('quotes the request an opinion is given on', async () => {
    server.use(...baseHandlers([]))
    open('opinion', { ...memo, myTask: { id: 'k1', role: 'OPINION', waiting: false, shared: false } })
    const dialog = await screen.findByRole('dialog', { name: /^Your opinion on / })
    expect(await within(dialog).findByText('Is 1.4× cover enough?')).toBeInTheDocument()
    expect(within(dialog).getByText(/^Farhana Rahman asked for opinions · /)).toBeInTheDocument()
  })

  it('puts a refusal in "Not done" and a field’s problem under its field, keeping the dialog open', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(
      ...baseHandlers(sent, (n) =>
        n === 1
          ? HttpResponse.json(
              { status: 409, reason: 'DOCUMENT_BEING_EDITED', type: 'urn:memo:problem:document-being-edited' },
              { status: 409 },
            )
          : HttpResponse.json(
              { status: 422, errors: [{ field: 'remark', code: 'too-long', message: 'The remark is too long.' }] },
              { status: 422 },
            ),
      ),
    )
    const { onDone } = open('recuse')
    const dialog = await screen.findByRole('dialog', { name: /^Stand aside from / })
    // Standing aside needs a reason, said before anything is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Declare an interest' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(sent).toEqual([])
    await user.type(within(dialog).getByRole('textbox', { name: 'Remark' }), 'I am the guarantor')
    await user.click(within(dialog).getByRole('button', { name: 'Declare an interest' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The document is open in the editor. Close it and wait for the save, then submit.',
    )

    await user.click(within(dialog).getByRole('button', { name: 'Declare an interest' }))
    expect(await within(dialog).findByText('The remark is too long.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Remark' })).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).queryByRole('alert')).toBeNull()
    expect(sent.map((s) => s.body)).toEqual([{ remark: 'I am the guarantor' }, { remark: 'I am the guarantor' }])
    expect(onDone).not.toHaveBeenCalled()
  }, 20_000)

  it('discards a draft with "Keep it" beside the red button', async () => {
    const user = userEvent.setup()
    const sent: Sent[] = []
    server.use(...baseHandlers(sent))
    const { onClose, onDone } = open('discard', { ...memo, status: 'DRAFT', reference: null, myTask: null })
    const dialog = await screen.findByRole('dialog', { name: 'Discard this draft?' })
    expect(within(dialog).queryByRole('textbox')).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(onClose).toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Discard draft' }))
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(calls(sent)).toEqual([{ path: '/memos/m1/discard', body: undefined }])
  })

  // Every kind of design §7 sends what it sent before T8: its address, and its remark as the body.
  const plain: [DecisionKind, string, string, string][] = [
    ['ask', 'Ask a question', '/tasks/k1/ask', 'Remark'],
    ['delegate', 'Delegate', '/tasks/k1/delegate', 'Remark (optional)'],
    ['opinion', 'Give your opinion', '/tasks/k1/opinion', 'Your opinion'],
    ['recall', 'Recall', '/memos/m1/recall', 'Remark (optional)'],
    ['close', 'Close', '/memos/m1/close', 'Closing remark (optional)'],
  ]
  it.each(plain)(
    '%s sends its plain remark',
    async (kind, button, path, label) => {
      const user = userEvent.setup()
      const sent: Sent[] = []
      server.use(...baseHandlers(sent))
      const { onDone } = open(kind)
      const dialog = await screen.findByRole('dialog')
      if (kind === 'ask' || kind === 'delegate') {
        await typeInPicker(user, within(dialog).getByRole('combobox', { name: /Person/ }), 'Dina')
        await user.click(await screen.findByRole('option', { name: /Dina Director/ }))
      }
      await user.type(within(dialog).getByRole('textbox', { name: label }), 'A remark')
      await user.click(submitButton(dialog, button))
      await waitFor(() => {
        expect(onDone).toHaveBeenCalledTimes(1)
      })
      const person = kind === 'ask' || kind === 'delegate' ? { to: 'u4' } : {}
      expect(calls(sent)).toEqual([{ path, body: { ...person, remark: 'A remark' } }])
    },
    20_000,
  )

  const rich: [DecisionKind, string, string, string][] = [
    ['recommend', 'Recommend', '/tasks/k1/approve', 'Remark (optional)'],
    ['reject', 'Reject', '/tasks/k1/reject', 'Remark'],
    ['submit', 'Submit', '/memos/m1/submit', 'Covering note (optional)'],
    ['resubmit', 'Resubmit', '/memos/m1/resubmit', 'Covering note (optional)'],
    ['withdraw', 'Withdraw', '/memos/m1/withdraw', 'Reason (optional)'],
  ]
  it.each(rich)(
    '%s sends its remark as a note, or nothing when it is left empty',
    async (kind, button, path, label) => {
      const user = userEvent.setup()
      const sent: Sent[] = []
      server.use(...baseHandlers(sent))
      const { onDone } = open(kind)
      const dialog = await screen.findByRole('dialog')
      expect(await within(dialog).findByRole('textbox', { name: label })).toBeInTheDocument()
      if (kind === 'reject') await user.type(within(dialog).getByRole('textbox', { name: label }), 'Out of policy')
      await user.click(submitButton(dialog, button))
      await waitFor(() => {
        expect(onDone).toHaveBeenCalledTimes(1)
      })
      expect(sent).toHaveLength(1)
      expect(sent[0]?.path).toBe(path)
      if (kind === 'reject') expect(sent[0]?.body).toMatchObject({ remarkBody: { type: 'doc' } })
      else expect(sent[0]?.body).toEqual({})
    },
    20_000,
  )
})

/** The dialog's own button: Close is also the name of the dialog's close button. */
function submitButton(dialog: HTMLElement, name: string): HTMLElement {
  const buttons = within(dialog).getAllByRole('button', { name })
  const last = buttons[buttons.length - 1]
  if (!last) throw new Error(`no ${name} button`)
  return last
}

/** The calls without their keys, which are random. */
function calls(sent: Sent[]): { path: string; body: unknown }[] {
  return sent.map((s) => ({ path: s.path, body: s.body }))
}
