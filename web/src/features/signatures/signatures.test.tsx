import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  MeetingResponse,
  MemberAgendaResponse,
  MemberResponse,
  MinutesApprovalResponse,
  MinutesPolicy,
  MinutesRecordResponse,
  MinutesResponse,
  ResolutionExtractResponse,
  ResolutionResponse,
  SignatureRequestView,
  SignatureSlotView,
  SigningStatusView,
} from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { MinutesTab } from '@/features/forum-types/MinutesTab'
import { partsForPath } from '@/i18n/catalogue-parts'
import {
  accessHandler,
  API_ORIGIN,
  csrfHandler,
  server,
  sessionHandler,
  signedInSession,
  mySigningCertificateHandler,
  signingStatusHandler,
} from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { POLL_FOR_MS } from './data'
import { SignaturesCard } from './SignaturesCard'

const API = `${API_ORIGIN}/api/v1`
const SHA = `c21b3fa9${'0'.repeat(56)}`

vi.mock('@/features/meetings/time', async (original) => ({
  ...(await original<typeof import('@/features/meetings/time')>()),
  viewerZone: () => 'Asia/Dhaka',
}))

const ON: SigningStatusView = {
  enabled: true,
  provider: 'TEST',
  level: 'PADES_B_B',
  anchors: [
    {
      id: 'an1',
      kind: 'TEST',
      root: true,
      subject: 'CN=Memo test root',
      sha256: 'ab'.repeat(32),
      notAfter: '2036-01-01T00:00:00Z',
    },
  ],
}

const certificate = {
  subject: 'CN=Dr F. Karim',
  issuer: 'CN=Memo test issuing CA',
  serial: '01',
  notAfter: '2028-12-01T00:00:00Z',
  sha256: `9f8e7d6c${'1'.repeat(56)}`,
  test: true,
}

const chair = (extra: Partial<SignatureSlotView> = {}): SignatureSlotView => ({
  id: 's1',
  ordinal: 1,
  role: 'CHAIR',
  state: 'WAITING',
  signer: { id: 'u2', name: 'Dr F. Karim' },
  ...extra,
})

const secretary = (extra: Partial<SignatureSlotView> = {}): SignatureSlotView => ({
  id: 's2',
  ordinal: 2,
  role: 'SECRETARY',
  state: 'SIGNED',
  signer: { id: 'u1', name: 'K. Secretary' },
  signedAt: '2027-01-09T08:05:00Z',
  certificate: { ...certificate, subject: 'CN=K. Secretary' },
  ...extra,
})

const request = (extra: Partial<SignatureRequestView> = {}): SignatureRequestView => ({
  id: 'q1',
  version: 3,
  state: 'OPEN',
  level: 'PADES_B_B',
  openedAt: '2027-01-09T08:02:00Z',
  subject: { kind: 'MINUTES_RECORD', id: 'rec1', label: 'Minutes record v1, BRC meeting 3' },
  head: { revision: 1, sha256: SHA, pages: 24, bytes: 120_000 },
  slots: [chair(), secretary()],
  mine: { canSign: false, reason: 'NOT_A_SIGNER' },
  ...extra,
})

/** The chair's view: their slot waits for them. */
const forChair = (extra: Partial<SignatureRequestView> = {}) =>
  request({ mine: { slotId: 's1', canSign: true }, ...extra })

const signedBoth = (extra: Partial<SignatureRequestView> = {}) =>
  request({
    state: 'COMPLETE',
    version: 5,
    head: { revision: 2, sha256: `ee${SHA.slice(2)}`, pages: 24, bytes: 130_000 },
    slots: [chair({ state: 'SIGNED', signedAt: '2027-01-10T05:30:00Z', certificate }), secretary()],
    mine: { slotId: 's1', canSign: false, reason: 'ALREADY_SIGNED' },
    ...extra,
  })

const meeting: MeetingResponse = {
  id: 'm1',
  forumId: 'f1',
  forumName: 'Board Risk Committee',
  forumCode: 'BRC',
  typeVersion: 2,
  kind: 'ORDINARY',
  title: null,
  startsAt: '2026-12-12T04:00:00Z',
  endsAt: '2026-12-12T07:00:00Z',
  timeZone: 'Asia/Dhaka',
  localStartsAt: '2026-12-12T10:00:00',
  localEndsAt: '2026-12-12T13:00:00',
  mode: 'IN_PERSON',
  location: 'Board Room',
  classificationId: 'l1',
  number: 3,
  label: 'BRC 3/2026',
  status: 'MINUTES_APPROVED',
  relation: 'MEMBER',
  canManage: false,
  guests: [],
  version: 3,
}

const agenda: MemberAgendaResponse = {
  meetingId: 'm1',
  status: 'MINUTES_APPROVED',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 1,
  latestRevision: 1,
  preview: false,
  sections: [],
}

/** The approved minutes as the chair reads them. */
const approved: MinutesResponse = {
  meetingId: 'm1',
  forumId: 'f1',
  state: 'APPROVED',
  approval: 'BY_CIRCULATION',
  heldAt: '2026-12-12T07:05:00Z',
  structure: { pending: false, ok: true, problems: [], trackedChanges: 0, comments: 0 },
  items: [],
  undecided: [],
  viewerRecused: false,
  mayGenerate: false,
  mayEdit: false,
  version: 9,
  viewerAccess: 'READER',
  agreed: true,
  answered: true,
  copies: [],
  maySendForReview: false,
  mayReview: false,
  mayCirculate: false,
  mayWithdraw: false,
  mayEndCirculation: false,
  mayComment: false,
  mayConfirm: false,
  mayReadCopy: true,
  mayProposeCorrection: false,
  mayRetryRecord: false,
  approvedAt: '2027-01-09T08:00:00Z',
}

const record = (extra: Partial<MinutesRecordResponse> = {}): MinutesRecordResponse => ({
  id: 'rec1',
  version: 1,
  state: 'READY',
  approvalId: 'a1',
  current: true,
  createdAt: '2027-01-09T08:00:00Z',
  builtAt: '2027-01-09T08:01:00Z',
  file: { sha256: SHA, compliant: true, full: true },
  redacted: [],
  failed: false,
  fullRecordSigned: false,
  ...extra,
})

const stamp: MinutesApprovalResponse = {
  id: 'a1',
  kind: 'CONFIRMATION',
  by: { id: 'u2', name: 'Dr F. Karim' },
  role: 'CHAIR',
  factors: ['PASSWORD', 'TOTP'],
  stepUpAgeSeconds: 70,
  at: '2027-01-09T08:00:00Z',
  docxSha256: 'aa',
  docxVersionId: 'v3',
  recordHash: 'bb',
}

/** The approved minutes page, its record answering [records], and the record's signatures answering [requests]. */
function minutesPage(
  requests: () => SignatureRequestView[],
  options: { page?: MinutesResponse; records?: MinutesRecordResponse[]; status?: SigningStatusView } = {},
) {
  const reads = { requests: 0 }
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    signingStatusHandler(options.status ?? ON),
    http.get(`${API}/authz/classification-levels`, () => HttpResponse.json([])),
    http.get(`${API}/meetings/m1`, () => HttpResponse.json<MeetingResponse>(meeting)),
    http.get(`${API}/meetings/m1/agenda`, () => HttpResponse.json<MemberAgendaResponse>(agenda)),
    http.get(`${API}/meetings/m1/minutes`, () => {
      const page = options.page ?? approved
      return HttpResponse.json<MinutesResponse>(page, { headers: { ETag: `"${String(page.version)}"` } })
    }),
    http.get(`${API}/meetings/m1/minutes/records`, () => HttpResponse.json(options.records ?? [record()])),
    http.get(`${API}/meetings/m1/minutes/approvals`, () => HttpResponse.json([stamp])),
    http.get(`${API}/meetings/m1/minutes/corrections`, () =>
      HttpResponse.json({ corrections: [], mayDecide: false, mayPropose: false }),
    ),
    http.get(`${API}/signatures/requests`, ({ request: r }) => {
      const url = new URL(r.url)
      expect(url.searchParams.get('subjectKind')).toBe('MINUTES_RECORD')
      expect(url.searchParams.get('subjectId')).toBe('rec1')
      reads.requests += 1
      return HttpResponse.json<SignatureRequestView[]>(requests())
    }),
  )
  return reads
}

interface Sent {
  path: string
  body: unknown
  key: string | null
  ifMatch: string | null
}

async function sent(into: Sent[], path: string, r: Request) {
  const text = await r.text()
  into.push({
    path,
    body: text ? (JSON.parse(text) as unknown) : null,
    key: r.headers.get('Idempotency-Key'),
    ifMatch: r.headers.get('If-Match'),
  })
}

const STEP_UP = { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 }

afterEach(() => {
  vi.useRealTimers()
})

describe('signing the minutes (Phase 5 E06 T5, flow S1)', () => {
  it('the chair signs through the step-up, the row turns to Signing…, then Signed, and the card says fully signed', async () => {
    const user = userEvent.setup()
    const posts: Sent[] = []
    let stage: 'waiting' | 'applying' | 'signed' = 'waiting'
    let steppedUp = false
    minutesPage(() => {
      if (stage === 'waiting') return [forChair()]
      if (stage === 'applying') {
        stage = 'signed'
        return [
          forChair({
            slots: [chair({ state: 'APPLYING' }), secretary()],
            mine: { slotId: 's1', canSign: false, reason: 'BUSY' },
          }),
        ]
      }
      return [signedBoth()]
    })
    server.use(
      mySigningCertificateHandler({
        subject: 'CN=Dr F. Karim,O=memo Test Bank — NOT FOR PRODUCTION',
        issuer: 'CN=memo Test Issuing CA — NOT FOR PRODUCTION',
        serial: '1a2b',
        notBefore: '2026-12-20T00:00:00Z',
        notAfter: '2028-12-20T00:00:00Z',
        test: true,
        sha256: `9f8e7d6c${'0'.repeat(56)}`,
      }),
      http.post(`${API}/signatures/requests/q1/sign`, async ({ request: r }) => {
        await sent(posts, 'sign', r)
        if (!steppedUp) return HttpResponse.json(STEP_UP, { status: 401 })
        stage = 'applying'
        return HttpResponse.json<SignatureRequestView>(
          forChair({ slots: [chair({ state: 'APPLYING' }), secretary()] }),
          {
            status: 202,
          },
        )
      }),
      http.post(`${API}/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/meetings/m1/minutes')
    expect(partsForPath('/meetings/m1/minutes')).toContain('signatures')
    expect(partsForPath('/resolutions/r14')).toContain('signatures')
    const card = await screen.findByRole('region', { name: 'Signatures' }, { timeout: 8000 })
    expect(card).toHaveTextContent('Signed with test certificates. Not valid outside this demo.')
    const rows = within(card).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent(/^ChairDr F\. Karim\s?\(you\)Waiting$/)
    expect(rows[1]).toHaveTextContent(/^SecretaryK\. SecretarySigned Jan 9, 2027/)
    await expectNoA11yViolations(container)

    await user.click(within(card).getByRole('button', { name: 'Sign the minutes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign the minutes record' })
    expect(dialog).toHaveTextContent(
      'You are signing version 1 of the minutes record (24 pages, fingerprint c21b 3fa9).',
    )
    expect(within(dialog).getByRole('button', { name: 'Read the record' })).toBeInTheDocument()
    // The signer's own certificate (E06 T6): subject, issuer, valid until, the start of its fingerprint; a test one says so.
    const mine = await within(dialog).findByRole('region', { name: /Your signing certificate/ })
    expect(mine).toHaveTextContent('Test certificate')
    expect(mine).toHaveTextContent('CertificateCN=Dr F. Karim,O=memo Test Bank — NOT FOR PRODUCTION')
    expect(mine).toHaveTextContent('Issued byCN=memo Test Issuing CA — NOT FOR PRODUCTION')
    expect(mine).toHaveTextContent('Valid untilDec 20, 2028')
    expect(mine).toHaveTextContent('Fingerprint9f8e 7d6c')
    await expectNoA11yViolations(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Sign' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    // Signing…, then Signed with the time, and the card says the minutes are fully signed.
    expect(await within(card).findByText('The minutes are fully signed.', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem')[0]).toHaveTextContent(/Signed Jan 10, 2027/)
    expect(within(card).queryByRole('button', { name: 'Sign the minutes' })).not.toBeInTheDocument()
    // The same call sent again after the step-up: one key, the version and the fingerprint the chair saw.
    expect(posts).toHaveLength(2)
    expect(posts[0]?.key).toBeTruthy()
    expect(posts[1]?.key).toBe(posts[0]?.key)
    expect(posts[1]).toMatchObject({ ifMatch: '"3"', body: { slotId: 's1', expectedHeadSha256: SHA } })
  }, 30_000)

  it('a cancelled step-up sends nothing more, and refusals read in words', async () => {
    const user = userEvent.setup()
    const posts: Sent[] = []
    let answer: 'stepUp' | 'noCertificate' = 'stepUp'
    minutesPage(() => [forChair()])
    server.use(
      http.post(`${API}/signatures/requests/q1/sign`, async ({ request: r }) => {
        await sent(posts, 'sign', r)
        if (answer === 'stepUp') return HttpResponse.json(STEP_UP, { status: 401 })
        return HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'NO_CERTIFICATE' },
          { status: 409 },
        )
      }),
    )
    renderRoute('/meetings/m1/minutes')
    const card = await screen.findByRole('region', { name: 'Signatures' }, { timeout: 8000 })
    await user.click(within(card).getByRole('button', { name: 'Sign the minutes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign the minutes record' })
    await user.click(within(dialog).getByRole('button', { name: 'Sign' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(stepUp).getByRole('button', { name: 'Cancel' }))
    expect(await within(dialog).findByText('Not signed: it was not confirmed that it is you.')).toBeInTheDocument()
    expect(posts).toHaveLength(1)

    answer = 'noCertificate'
    await user.click(within(dialog).getByRole('button', { name: 'Sign' }))
    expect(
      await within(dialog).findByText('You have no signing certificate. Ask your administrator.'),
    ).toBeInTheDocument()
    expect(posts).toHaveLength(2)
    // No certificate (404): the dialog shows no certificate part.
    expect(within(dialog).queryByRole('region', { name: /Your signing certificate/ })).not.toBeInTheDocument()
  }, 30_000)

  it('a refusal for access lost since the view was read (403) reads the signatures again', async () => {
    const user = userEvent.setup()
    let lost = false
    const reads = minutesPage(() => [
      lost ? forChair({ mine: { slotId: 's1', canSign: false, reason: 'CANNOT_READ' } }) : forChair(),
    ])
    server.use(
      http.post(`${API}/signatures/requests/q1/sign`, () => {
        lost = true
        return HttpResponse.json(
          { type: 'urn:memo:problem:forbidden', status: 403, reason: 'CANNOT_READ' },
          { status: 403 },
        )
      }),
    )
    renderRoute('/meetings/m1/minutes')
    const card = await screen.findByRole('region', { name: 'Signatures' }, { timeout: 8000 })
    await user.click(within(card).getByRole('button', { name: 'Sign the minutes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign the minutes record' })
    const before = reads.requests
    await user.click(within(dialog).getByRole('button', { name: 'Sign' }))
    const words = 'You cannot read all of this document, so you cannot sign it. The secretary can name someone else.'
    expect(await within(dialog).findByText(words)).toBeInTheDocument()
    await waitFor(() => {
      expect(reads.requests).toBeGreaterThan(before)
    })
    // The card, read again, says why and offers no Sign.
    expect(await within(card).findByText(words)).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Sign the minutes' })).not.toBeInTheDocument()
  }, 30_000)

  it('is absent when signing is off; a redacted copy says the full record is signed and the copy is not', async () => {
    minutesPage(() => [forChair()], { status: { enabled: false, provider: 'NONE', level: 'PADES_B_B', anchors: [] } })
    const first = renderRoute('/meetings/m1/minutes')
    expect(await screen.findByRole('region', { name: 'The record' }, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Signatures' })).not.toBeInTheDocument()
    first.unmount()

    const redacted = record({
      redacted: [{ itemNumber: '5', kind: 'RECUSED' }],
      file: { sha256: SHA, compliant: true, full: false },
      fullRecordSigned: true,
    })
    const reads = minutesPage(() => [forChair()], { records: [redacted] })
    renderRoute('/meetings/m1/minutes')
    const recordCard = await screen.findByRole('region', { name: 'The record' }, { timeout: 8000 })
    expect(
      await within(recordCard).findByText(
        'The full record is signed. Your copy leaves out items you may not read and is not signed.',
      ),
    ).toBeInTheDocument()
    // A redacted reader does not ask for the signatures at all (the server would say 404).
    expect(screen.queryByRole('region', { name: 'Signatures' })).not.toBeInTheDocument()
    expect(reads.requests).toBe(0)
  }, 30_000)

  it('reads in Arabic', async () => {
    minutesPage(() => [forChair()])
    renderRoute('/meetings/m1/minutes', { locale: 'ar' })
    const card = await screen.findByRole('region', { name: 'التوقيعات' }, { timeout: 8000 })
    expect(within(card).getByRole('button', { name: 'توقيع المحضر' })).toBeInTheDocument()
    expect(card).toHaveTextContent('بالانتظار')
  }, 30_000)
})

/** A part alone, with the providers the app's shell gives it (toasts, the step-up). */
function renderInApp(ui: ReactElement) {
  return renderWithProviders(
    <ToastProvider>
      <StepUpProvider>{ui}</StepUpProvider>
    </ToastProvider>,
  )
}

/** The card alone, as on the minutes page, for a secretary or a reader. */
function card(manager = false) {
  return renderInApp(
    <SignaturesCard
      kind="MINUTES_RECORD"
      subjectId="rec1"
      ready
      manager={manager}
      forumId="f1"
      what="version 1 of the minutes record"
      title="BRC 3/2026 — Read version 1"
    />,
  )
}

function requestsAnswer(requests: () => SignatureRequestView[] | Response) {
  const reads = { count: 0 }
  server.use(
    signingStatusHandler(ON),
    csrfHandler(),
    http.get(`${API}/signatures/requests`, () => {
      reads.count += 1
      const answer = requests()
      return answer instanceof Response ? answer : HttpResponse.json(answer)
    }),
  )
  return reads
}

describe('following a signature under way (design E06 §6)', () => {
  it('asks every two seconds until SIGNED, then stops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let reads = 0
    const counter = requestsAnswer(() => {
      reads += 1
      return reads < 3
        ? [forChair({ slots: [chair({ state: 'APPLYING' }), secretary()], mine: { slotId: 's1', canSign: false } })]
        : [signedBoth()]
    })
    card()
    expect(await screen.findByText('Signing…')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(4_500))
    expect(await screen.findByText('The minutes are fully signed.')).toBeInTheDocument()
    const after = counter.count
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(counter.count).toBe(after)
  }, 30_000)

  it('gives up after a minute, says so, and follows again on Check again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
    let failed = false
    const counter = requestsAnswer(() =>
      failed
        ? [
            request({
              slots: [chair({ state: 'FAILED', error: 'STORAGE' }), secretary()],
              mine: { slotId: 's1', canSign: true },
            }),
          ]
        : [request({ slots: [chair({ state: 'APPLYING' }), secretary()] })],
    )
    card()
    expect(await screen.findByText('Signing…')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(POLL_FOR_MS + 2_000))
    expect(await screen.findByText('Signing is taking longer than usual. Check again in a minute.')).toBeInTheDocument()
    const after = counter.count
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(counter.count).toBe(after)

    failed = true
    await user.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Signing failed')).toBeInTheDocument()
    expect(screen.getByText('The signed document could not be stored.')).toBeInTheDocument()
    // The signer tries again from the card.
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  }, 30_000)
})

describe('signature details (flow S3)', () => {
  it('lists each signature with its status in words, checks them, and offers the PDF and the test root', async () => {
    const user = userEvent.setup()
    let checked = false
    requestsAnswer(() => [
      signedBoth({
        lastCheck: checked
          ? { at: '2027-01-11T04:00:00Z', revision: 2, statuses: ['VALID_TEST', 'VALID_TEST'] }
          : { at: '2027-01-10T05:31:00Z', revision: 2, statuses: ['VALID_TEST', 'CHANGED'] },
      }),
    ])
    let checks = 0
    server.use(
      http.post(`${API}/signatures/requests/q1/check`, () => {
        checks += 1
        checked = true
        return new HttpResponse(null, { status: 202 })
      }),
    )
    const { container } = card()
    const region = await screen.findByRole('region', { name: 'Signatures' })
    expect(region).toHaveTextContent('The minutes are fully signed.')
    await user.click(within(region).getByRole('button', { name: 'Details' }))
    const sheet = await screen.findByRole('dialog', { name: 'Signature details' })
    const chairPart = within(sheet).getByRole('region', { name: 'Chair: Dr F. Karim' })
    expect(chairPart).toHaveTextContent('StatusValid, test certificate')
    expect(chairPart).toHaveTextContent('CertificateCN=Dr F. Karim')
    expect(chairPart).toHaveTextContent('Issued byCN=Memo test issuing CA')
    expect(chairPart).toHaveTextContent('Fingerprint9f8e 7d6c')
    expect(chairPart).toHaveTextContent('LevelPAdES B-B (no timestamp)')
    expect(chairPart).toHaveTextContent('RevocationNot checked: no certificate authority is connected')
    expect(within(sheet).getByRole('region', { name: 'Secretary: K. Secretary' })).toHaveTextContent(
      'The document was changed after this signature',
    )
    expect(within(sheet).getByRole('link', { name: 'Download the signed PDF' })).toHaveAttribute(
      'href',
      '/api/v1/signatures/requests/q1/document',
    )
    await user.click(within(sheet).getByText('How to check in Adobe Acrobat'))
    expect(within(sheet).getByRole('link', { name: 'Download the test root' })).toHaveAttribute(
      'href',
      '/api/v1/signatures/anchors/an1/certificate',
    )
    await expectNoA11yViolations(container.ownerDocument.body)

    await user.click(within(sheet).getByRole('button', { name: 'Check signatures' }))
    expect(await within(sheet).findByText('Checked just now.', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(within(sheet).getByRole('region', { name: 'Secretary: K. Secretary' })).toHaveTextContent(
      'Valid, test certificate',
    )
    expect(checks).toBe(1)
  }, 30_000)

  it('a check refused for too many in a minute says so', async () => {
    const user = userEvent.setup()
    requestsAnswer(() => [signedBoth()])
    server.use(
      http.post(`${API}/signatures/requests/q1/check`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:rate-limited', status: 429 }, { status: 429 }),
      ),
    )
    card()
    await user.click(await screen.findByRole('button', { name: 'Details' }))
    const sheet = await screen.findByRole('dialog', { name: 'Signature details' })
    await user.click(within(sheet).getByRole('button', { name: 'Check signatures' }))
    expect(
      await within(sheet).findByText('Too many checks in a short time. Try again in a minute.'),
    ).toBeInTheDocument()
  }, 30_000)
})

const member = (id: string, name: string, role: MemberResponse['role']): MemberResponse => ({
  id: `m-${id}`,
  kind: 'PERSON',
  person: { id, name },
  role,
  state: 'IN_OFFICE',
  attributes: [],
  startsOn: '2026-01-01',
  termNumber: 1,
  version: 1,
  voting: true,
})

describe('the secretary (flow S2)', () => {
  it('asks for signatures when there are none', async () => {
    const user = userEvent.setup()
    const posts: Sent[] = []
    let opened = false
    requestsAnswer(() => (opened ? [request()] : []))
    server.use(
      http.post(`${API}/signatures/requests`, async ({ request: r }) => {
        await sent(posts, 'open', r)
        opened = true
        return HttpResponse.json<SignatureRequestView>(request(), { status: 201 })
      }),
    )
    card(true)
    const region = await screen.findByRole('region', { name: 'Signatures' })
    expect(region).toHaveTextContent('No signatures have been asked for.')
    await user.click(within(region).getByRole('button', { name: 'Request signatures' }))
    expect(await within(region).findByRole('button', { name: 'Cancel signatures' })).toBeInTheDocument()
    expect(posts[0]).toMatchObject({ body: { subjectKind: 'MINUTES_RECORD', subjectId: 'rec1' } })
    expect(posts[0]?.key).toBeTruthy()
  }, 30_000)

  it('names a signer for an open slot, is told when a named signer still reads it, and cancels with a reason', async () => {
    const user = userEvent.setup()
    const posts: Sent[] = []
    let named = false
    requestsAnswer(() => [
      request({
        slots: [
          chair(),
          secretary({
            state: 'WAITING',
            signer: named ? { id: 'u7', name: 'S. Ali' } : null,
            signedAt: null,
            certificate: null,
          }),
        ],
      }),
    ])
    server.use(
      http.get(`${API}/forums/f1/members`, () =>
        HttpResponse.json<MemberResponse[]>([
          member('u2', 'Dr F. Karim', 'CHAIR'),
          member('u7', 'S. Ali', 'SECRETARY'),
          member('u8', 'R. Haque', 'MEMBER'),
        ]),
      ),
      http.post(`${API}/signatures/requests/q1/slots/:slot/signer`, async ({ request: r, params }) => {
        await sent(posts, `name ${String(params.slot)}`, r)
        if (params.slot === 's1') {
          return HttpResponse.json(
            { type: 'urn:memo:problem:conflict', status: 409, reason: 'SLOT_TAKEN' },
            { status: 409 },
          )
        }
        named = true
        return HttpResponse.json<SignatureRequestView>(request())
      }),
      http.post(`${API}/signatures/requests/q1/cancel`, async ({ request: r }) => {
        await sent(posts, 'cancel', r)
        return HttpResponse.json<SignatureRequestView>(request({ state: 'CANCELLED' }))
      }),
    )
    card(true)
    const region = await screen.findByRole('region', { name: 'Signatures' })
    expect(within(region).getAllByRole('listitem')[1]).toHaveTextContent('No signer named yet')

    // The named chair still reads the record: the slot stays theirs.
    await user.click(within(region).getByRole('button', { name: 'Change the signer for Chair, Dr F. Karim' }))
    let dialog = await screen.findByRole('dialog', { name: 'Change signer' })
    expect(dialog).toHaveTextContent('only when the named signer can no longer read the whole document')
    await user.click(within(dialog).getByRole('combobox', { name: /Signer/ }))
    // The named signer is not offered again.
    expect(screen.queryByRole('option', { name: 'Dr F. Karim (Chair)' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('option', { name: 'S. Ali (Secretary)' }))
    await user.click(within(dialog).getByRole('button', { name: 'Name' }))
    expect(
      await within(dialog).findByText(
        'This signature stays with its signer while they can still read the whole document.',
      ),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await user.click(within(region).getByRole('button', { name: 'Name a signer for Secretary' }))
    dialog = await screen.findByRole('dialog', { name: 'Name the signer' })
    await user.click(within(dialog).getByRole('combobox', { name: /Signer/ }))
    await user.click(await screen.findByRole('option', { name: 'S. Ali (Secretary)' }))
    await user.click(within(dialog).getByRole('button', { name: 'Name' }))
    expect(await screen.findByText('Signer named.')).toBeInTheDocument()
    await waitFor(() => {
      expect(within(region).getAllByRole('listitem')[1]).toHaveTextContent('S. Ali')
    })
    expect(posts.at(-1)).toMatchObject({ path: 'name s2', body: { userId: 'u7' } })

    await user.click(within(region).getByRole('button', { name: 'Cancel signatures' }))
    dialog = await screen.findByRole('dialog', { name: 'Cancel the signatures?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel signatures' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /Why/ }), 'The record is to be corrected')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel signatures' }))
    expect(await screen.findByText('Signatures cancelled.')).toBeInTheDocument()
    expect(posts.at(-1)).toMatchObject({
      path: 'cancel',
      ifMatch: '"3"',
      body: { reason: 'The record is to be corrected' },
    })
  }, 30_000)
})

describe('an extract on the resolution page (flow S4)', () => {
  const resolution: ResolutionResponse = {
    id: 'r14',
    decisionId: 'd5',
    forumId: 'f1',
    forumName: 'Board Risk Committee',
    full: true,
    number: 'BRC/2026/014',
    numberedAt: '2026-12-12T08:00:00Z',
    state: 'IN_FORCE',
    meetingId: 'm1',
    meetingLabel: 'BRC 3/2026',
    meetingDate: '2026-12-12',
    itemNumber: '5',
    itemTitle: 'Term loan, Delta Textiles',
    outcome: 'APPROVED',
    outcomeLabel: 'Approved',
    text: 'It was RESOLVED.',
    conditions: [],
    memo: null,
    minutesApprovedAt: '2027-01-09T08:00:00Z',
    mayIssueExtract: true,
    viewerRecused: false,
  }
  const extract: ResolutionExtractResponse = {
    id: 'x1',
    resolutionId: 'r14',
    issuedAt: '2027-01-12T06:00:00Z',
    issuedBy: { id: 'u1', name: 'K. Secretary' },
    minutesApproved: true,
    certificationHash: 'c'.repeat(64),
    state: 'READY',
    sha256: 'a'.repeat(64),
    pages: 1,
    compliant: true,
  }
  const issuer = (extra: Partial<SignatureSlotView> = {}): SignatureSlotView => ({
    id: 'e1',
    ordinal: 1,
    role: 'ISSUER',
    state: 'WAITING',
    signer: { id: 'u1', name: 'K. Secretary' },
    ...extra,
  })

  it('shows its signature state and Sign for the issuer, then who signed it', async () => {
    const user = userEvent.setup()
    let signed = false
    server.use(
      sessionHandler(signedInSession()),
      accessHandler([]),
      csrfHandler(),
      signingStatusHandler(ON),
      http.get(`${API}/resolutions/r14`, () => HttpResponse.json<ResolutionResponse>(resolution)),
      http.get(`${API}/resolutions/r14/extracts`, () => HttpResponse.json([extract])),
      http.get(`${API}/signatures/requests`, ({ request: r }) => {
        expect(new URL(r.url).searchParams.get('subjectId')).toBe('x1')
        const base = {
          subject: { kind: 'RESOLUTION_EXTRACT' as const, id: 'x1', label: 'Extract BRC/2026/014' },
          head: { revision: 0, sha256: SHA, pages: 1, bytes: 9_000 },
        }
        return HttpResponse.json<SignatureRequestView[]>([
          signed
            ? request({
                ...base,
                state: 'COMPLETE',
                slots: [issuer({ state: 'SIGNED', signedAt: '2027-01-12T06:10:00Z', certificate })],
                mine: { slotId: 'e1', canSign: false, reason: 'ALREADY_SIGNED' },
              })
            : request({ ...base, slots: [issuer()], mine: { slotId: 'e1', canSign: true } }),
        ])
      }),
      http.post(`${API}/signatures/requests/q1/sign`, () => {
        signed = true
        return HttpResponse.json<SignatureRequestView>(request(), { status: 202 })
      }),
    )
    const { container } = renderRoute('/resolutions/r14')
    const extracts = await screen.findByRole('region', { name: 'Certified extracts' }, { timeout: 8000 })
    expect(await within(extracts).findByText('Waiting for your signature')).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(extracts).getByRole('button', { name: 'Sign' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign the certified extract' })
    expect(dialog).toHaveTextContent(
      'You are signing the certified extract of resolution BRC/2026/014 (1 page, fingerprint c21b 3fa9).',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Sign' }))
    expect(await within(extracts).findByText('Signed by K. Secretary', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(within(extracts).getByRole('button', { name: 'Details' })).toBeInTheDocument()
  }, 30_000)
})

describe('the committee type’s signing policy (flow S6)', () => {
  const policy: MinutesPolicy = {
    approval: 'AT_NEXT_MEETING',
    signing: { minutes: ['CHAIR', 'SECRETARY'], extracts: ['ISSUER'] },
    circulationWorkingDays: 5,
    draftWorkingDays: 10,
    memoResumes: 'AT_MEETING_END',
    resolutionNumbering: { parts: [{ kind: 'SEQUENCE', digits: 3 }], reset: 'YEARLY', fyStartMonth: 7 },
  }

  function typeHandlers(status: SigningStatusView) {
    server.use(
      signingStatusHandler(status),
      http.get(`${API}/admin/forum-types/t1/versions/2/minutes-template`, () =>
        HttpResponse.json({ available: [], owner: 'o1', problems: [], refusals: [], tags: [], warnings: [] }),
      ),
      http.post(`${API}/admin/forum-types/resolution-numbering/preview`, () =>
        HttpResponse.json({ problems: [], samples: ['001', '001'] }),
      ),
    )
  }

  it('ticks who signs, in each list’s own order, and shows a list’s problem under it', async () => {
    const user = userEvent.setup()
    typeHandlers(ON)
    const changes: MinutesPolicy[] = []
    const { container } = renderInApp(
      <MinutesTab
        minutes={policy}
        onChange={(next) => changes.push(next)}
        errors={{ 'minutes/signing/extracts': 'Choose who signs from the list.' }}
        typeId="t1"
        number={2}
        unsaved={false}
      />,
    )
    const section = await screen.findByRole('region', { name: 'Signatures' })
    const minutes = within(section).getByRole('group', { name: 'Who signs the minutes' })
    const extracts = within(section).getByRole('group', { name: 'Who signs resolution extracts' })
    expect(within(minutes).getByRole('checkbox', { name: 'Chair' })).toBeChecked()
    expect(within(minutes).getByRole('checkbox', { name: 'Secretary' })).toBeChecked()
    expect(within(extracts).getByRole('checkbox', { name: 'The secretary who issues it' })).toBeChecked()
    expect(within(extracts).getByRole('checkbox', { name: 'Chair' })).not.toBeChecked()
    expect(extracts).toHaveTextContent('Choose who signs from the list.')
    expect(section).not.toHaveTextContent('Signing is switched off on this installation.')
    await user.click(within(extracts).getByRole('checkbox', { name: 'Chair' }))
    expect(changes.at(-1)?.signing).toEqual({ minutes: ['CHAIR', 'SECRETARY'], extracts: ['ISSUER', 'CHAIR'] })
    await user.click(within(minutes).getByRole('checkbox', { name: 'Chair' }))
    expect(changes.at(-1)?.signing.minutes).toEqual(['SECRETARY'])
    await expectNoA11yViolations(container)
  }, 30_000)

  it('says when signing is switched off, and is read-only on a published version', async () => {
    typeHandlers({ enabled: false, provider: 'NONE', level: 'PADES_B_B', anchors: [] })
    renderInApp(<MinutesTab minutes={policy} errors={{}} typeId="t1" number={2} unsaved={false} />)
    const section = await screen.findByRole('region', { name: 'Signatures' })
    expect(await within(section).findByText('Signing is switched off on this installation.')).toBeInTheDocument()
    expect(within(section).getAllByRole('checkbox')[0]).toHaveAttribute('aria-disabled', 'true')
  }, 30_000)
})
