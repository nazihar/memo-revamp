import type { Page } from '@playwright/test'
import type {
  AttachmentView,
  HistoryAction,
  HistoryRound,
  InboxPage,
  MemoMarkView,
  MemoView,
  MemoVisitView,
  StepProgressView,
  VersionComparison,
  WatchStatus,
} from '../../src/api/generated/types.gen'
import { bigPdf } from '../committee-pages'
import { expect, test } from '../fixtures'

/**
 * Visual regression (nightly) of the memo screens (E01 test plan, T9; Phase 3 E01 T8 adds the details and links): the
 * memo view of an approver in round 2, light/dark × LTR/RTL; the inbox; and the approver's phone layout (stacked memo
 * view with the action bar at the bottom, the approve dialog as a full-screen sheet). Phase 3 E02 T8 adds the attachments
 * (one restricted), a co-author and the version comparison. The API is mocked with fixed data;
 * baselines are rendered on Linux in the Playwright container (web/e2e/README.md). The mocks are typed with the generated
 * API types, so a change to the API breaks the typecheck on every PR rather than the nightly screenshots.
 */
const variants = [
  { name: 'light-ltr', theme: 'light', locale: 'en' },
  { name: 'dark-ltr', theme: 'dark', locale: 'en' },
  { name: 'light-rtl', theme: 'light', locale: 'ar' },
  { name: 'dark-rtl', theme: 'dark', locale: 'ar' },
] as const

function step(
  ordinal: number,
  title: string,
  id: string,
  name: string,
  rest: Pick<StepProgressView, 'state'> & Partial<StepProgressView>,
): StepProgressView {
  return { ordinal, of: 3, round: 2, title, who: [{ id, name }], ...rest }
}

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  // Redesign E05 (T3, T4): the tab counts, the first submission and the route with its states.
  counts: { notes: 3, noteRounds: 2, attachments: 2, links: 1 },
  submittedAt: '2026-11-08T08:05:00Z',
  progress: [
    step(1, 'Head of Credit', 'u2', 'Demo Head of Credit', {
      state: 'CURRENT',
      since: '2026-11-09T09:31:00Z',
      dueAt: '2026-11-11T09:31:00Z',
    }),
    step(2, 'Head of Finance', 'u3', 'Demo Head of Finance', { state: 'UPCOMING' }),
    step(3, 'Director', 'u4', 'Demo Director', { state: 'UPCOMING' }),
  ],
  id: 'm1',
  reference: 'M-2026-00042',
  subject: 'Opening a branch in Sylhet',
  type: { id: 't1', name: 'General memo' },
  classification: { id: 'c1', rank: 1, name: 'Internal' },
  status: 'IN_REVIEW',
  initiator: { id: 'u1', name: 'Demo User' },
  document: {
    fileId: 'f1',
    fileVersion: 2,
    versionId: 'v2',
    number: 2,
    name: 'branch-opening-sylhet.docx',
    sizeBytes: 48211,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-11-09T09:30:00Z',
  },
  route: [
    { ordinal: 1, approver: { id: 'u2', name: 'Demo Head of Credit' } },
    { ordinal: 2, approver: { id: 'u3', name: 'Demo Head of Finance' } },
    { ordinal: 3, approver: { id: 'u4', name: 'Demo Director' } },
  ],
  round: 2,
  holders: [{ id: 'u2', name: 'Demo Head of Credit' }],
  myTask: { id: 'k1', role: 'DECIDE', shared: false, waiting: false },
  interests: [],
  // Phase 3 E01 T8: the Details section and the links.
  typeVersion: 2,
  details: [
    { key: 'amount', label: 'Estimated cost', type: 'AMOUNT', value: { value: '12500000.00', currency: 'BDT' } },
    { key: 'branch', label: 'Branch', type: 'UNIT', value: 'b1', display: 'Sylhet Zindabazar' },
    { key: 'opening', label: 'Planned opening', type: 'DATE', value: '2027-03-01' },
    { key: 'kind', label: 'Kind of branch', type: 'CHOICE', value: 'full', display: 'Full-service branch' },
  ],
  staleDetails: [],
  links: [
    {
      id: 'l1',
      kind: 'FOLLOWS_UP',
      memoId: 'm7',
      reference: 'M-2026-00007',
      subject: 'Branch expansion plan 2026',
      status: 'APPROVED',
      removable: false,
    },
  ],
  linkedFrom: [],
  canLink: true,
  coauthors: [{ id: 'u5', name: 'Demo Branch Admin' }],
  rendition: 'NONE',
  sendBackTargets: [],
  allowedActions: ['APPROVE', 'RETURN', 'REJECT'],
  createdAt: '2026-11-08T08:00:00Z',
  updatedAt: '2026-11-09T09:31:00Z',
  version: 5,
}

const action = (
  seq: number,
  kind: HistoryAction['kind'],
  actor: string,
  at: string,
  documentNumber: number,
  remark?: string,
): HistoryAction => ({
  seq,
  kind,
  actor: { id: actor, name: actor === 'u1' ? 'Demo User' : 'Demo Head of Credit' },
  ...(remark ? { remark } : {}),
  documentNumber,
  sha256: 'a'.repeat(64),
  occurredAt: at,
  to: [],
  details: {},
})

const history: HistoryRound[] = [
  {
    round: 2,
    current: true,
    reminders: [],
    actions: [action(3, 'RESUBMIT', 'u1', '2026-11-09T09:31:00Z', 2, 'Annex B added.')],
  },
  {
    round: 1,
    current: false,
    reminders: [],
    actions: [
      action(1, 'SUBMIT', 'u1', '2026-11-08T08:05:00Z', 1, 'For your approval.'),
      action(2, 'RETURN', 'u2', '2026-11-08T14:20:00Z', 1, 'Please attach annex B with the lease terms.'),
    ],
  },
]

const inbox: InboxPage = {
  items: [
    {
      taskId: 'k1',
      memo: { id: 'm1', reference: 'M-2026-00042', subject: 'Opening a branch in Sylhet', restricted: false },
      round: 2,
      kind: 'DECIDE',
      action: 'APPROVE',
      watching: false,
      unread: false,
      shared: false,
      assignedAt: '2026-11-09T09:31:00Z',
    },
    {
      taskId: 'k2',
      memo: { id: 'm2', reference: 'M-2026-00038', subject: 'Annual training budget', restricted: false },
      round: 1,
      kind: 'DECIDE',
      action: 'APPROVE',
      watching: false,
      unread: false,
      shared: false,
      assignedAt: '2026-11-07T11:00:00Z',
    },
    {
      taskId: 'k3',
      memo: { id: 'm3', restricted: true },
      round: 1,
      kind: 'DECIDE',
      action: 'APPROVE',
      watching: false,
      unread: false,
      shared: false,
      blocked: 'NO_CLEARANCE',
      assignedAt: '2026-11-05T10:00:00Z',
    },
  ],
}

/** The note sheet (Phase 3 E03 T7): a comment with bold text and a mention, a corrected entry, and one stamp. */
const p = (...content: unknown[]) => ({ type: 'paragraph', content })
const notes = {
  canWrite: true,
  entries: [
    {
      id: 'n1',
      kind: 'COMMENT',
      round: 2,
      author: { id: 'u2', name: 'Demo Head of Credit' },
      body: {
        type: 'doc',
        content: [
          p(
            { type: 'text', text: 'Thanks. ' },
            { type: 'text', text: 'Rent schedule', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' seen, ' },
            { type: 'mention', attrs: { id: 'u1', label: 'Demo User' } },
          ),
        ],
      },
      text: 'Thanks. Rent schedule seen, @Demo User',
      createdAt: '2026-11-09T11:02:00Z',
      correctedBy: [],
      attachments: [],
      readableMemos: [],
      canCorrect: false,
    },
    {
      id: 'n2',
      kind: 'COMMENT',
      round: 1,
      author: { id: 'u1', name: 'Demo User' },
      body: { type: 'doc', content: [p({ type: 'text', text: 'Annex B to follow.' })] },
      text: 'Annex B to follow.',
      createdAt: '2026-11-08T15:00:00Z',
      correctedBy: ['n3'],
      attachments: [],
      readableMemos: [],
      canCorrect: true,
    },
    {
      id: 'n3',
      kind: 'CORRECTION',
      round: 1,
      author: { id: 'u1', name: 'Demo User' },
      correctsId: 'n2',
      body: { type: 'doc', content: [p({ type: 'text', text: 'Annex B and the rent schedule to follow.' })] },
      text: 'Annex B and the rent schedule to follow.',
      createdAt: '2026-11-08T15:05:00Z',
      correctedBy: [],
      attachments: [],
      readableMemos: [],
      canCorrect: true,
    },
  ],
}
const stamps = [
  {
    id: 's1',
    decision: 'RETURN',
    round: 1,
    person: { id: 'u2', name: 'Demo Head of Credit' },
    decidedAt: '2026-11-08T14:20:00Z',
    factors: ['PASSWORD', 'TOTP'],
    secondFactorAgeSeconds: 125,
    stepUpRequired: false,
    documentNumber: 1,
    documentHash: '3f9a1c07',
  },
]

const attachments: AttachmentView[] = [
  {
    id: 'a1',
    restricted: false,
    position: 0,
    fileId: 'fa1',
    title: 'site-survey-zindabazar.pdf',
    mediaType: 'application/pdf',
    sizeBytes: 812_400,
    versionId: 'va1',
    versionNumber: 1,
    version: 0,
  },
  { id: 'a2', restricted: true, position: 1 },
]

const side = (number: number, uploadedAt: string, text: string): VersionComparison['from'] => ({
  number,
  versionId: 'v' + String(number),
  name: 'branch-opening-sylhet.docx',
  sha256: 'a'.repeat(64),
  uploadedAt,
  uploadedBy: { id: 'u1', name: 'Demo User' },
  state: 'DONE',
  truncated: false,
  text,
})

const comparison: VersionComparison = {
  from: side(
    1,
    '2026-11-08T08:00:00Z',
    [
      'Opening a branch in Sylhet',
      'Estimated cost BDT 11.8 million',
      'Planned opening 1 February 2027',
      'Staff: 14',
    ].join('\n'),
  ),
  to: side(
    2,
    '2026-11-09T09:30:00Z',
    [
      'Opening a branch in Sylhet',
      'Estimated cost BDT 12.5 million',
      'Planned opening 1 March 2027',
      'Staff: 14',
      'Annex B: lease terms',
    ].join('\n'),
  ),
}

/** The approver's visit (redesign E05 T14): they returned it in round 1; since then, the resubmission and version 2. */
const visit: MemoVisitView = {
  previousSeenAt: '2026-11-08T14:20:00Z',
  changes: {
    mine: { kind: 'RETURN', at: '2026-11-08T14:20:00Z', remark: 'Please attach annex B with the lease terms.' },
    resubmissions: [{ at: '2026-11-09T09:31:00Z', by: { id: 'u1', name: 'Demo User' }, remark: 'Annex B added.' }],
    decisions: [],
    document: { fileId: 'f1', from: 1, to: 2 },
    attachments: [{ id: 'a1', title: 'site-survey-zindabazar.pdf' }],
    restrictedAttachments: 1,
    notes: { count: 2, authors: [{ id: 'u1', name: 'Demo User' }] },
  },
}

async function withVisit(page: Page) {
  await page.route('**/api/v1/memos/m1/visits', (route) => route.fulfill({ json: visit }))
}

async function setUp(page: Page, theme: string, locale: string) {
  await page.addInitScript(
    ({ t, l }) => {
      localStorage.setItem('memo.theme', t)
      localStorage.setItem('memo.locale', l)
    },
    { t: theme, l: locale },
  )
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:05Z'))
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        state: 'AUTHENTICATED',
        organisation: 'Demo Organization',
        user: { id: 'u2', email: 'head.credit@demo.example', displayName: 'Demo Head of Credit', tenantAdmin: false },
      },
    }),
  )
  await page.route('**/api/v1/me/access', (route) =>
    route.fulfill({
      json: {
        permissions: [
          { key: 'directory.read', tenantWide: true, scopeUnitIds: [] },
          { key: 'memo.create', tenantWide: true, scopeUnitIds: [] },
        ],
        clearance: { rank: 1, name: 'Internal' },
      },
    }),
  )
  await page.route('**/api/v1/memos/m1', (route) => route.fulfill({ json: memo }))
  await page.route('**/api/v1/memos/m1/history', (route) => route.fulfill({ json: history }))
  // Phase 3 E05: the approver follows the memo because they acted on it; they oversee no team.
  await page.route('**/api/v1/memos/m1/watch', (route) =>
    route.fulfill({ json: { watching: true, reason: 'ACTED' } satisfies WatchStatus }),
  )
  await page.route('**/api/v1/inbox/team?*', (route) =>
    route.fulfill({ status: 403, json: { type: 'about:blank', title: 'Forbidden', status: 403 } }),
  )
  await page.route('**/api/v1/memos/m1/attachments', (route) => route.fulfill({ json: attachments }))
  await page.route('**/api/v1/memos/m1/notes', (route) => route.fulfill({ json: notes }))
  await page.route('**/api/v1/memos/m1/marks', (route) => route.fulfill({ json: { marks: [] } }))
  // What approving places on the memo (ADR-0084): no saved signature, so the printed name.
  await page.route('**/api/v1/memos/m1/signing-preview', (route) =>
    route.fulfill({ json: { required: false, name: 'Demo Head of Credit', position: 'Head of Credit' } }),
  )
  await page.route('**/api/v1/memos/m1/signatures', (route) =>
    route.fulfill({ json: { ready: true, documentVersionId: 'v2', signatures: [] } }),
  )
  await page.route('**/api/v1/memos/m1/approvals', (route) => route.fulfill({ json: stamps }))
  await page.route('**/api/v1/memos/m1/copies', (route) =>
    route.fulfill({
      json: {
        canEdit: false,
        canAdd: false,
        memoVersion: 4,
        copies: [
          {
            id: 'c1',
            recipient: { kind: 'LIST', id: 'l1', name: 'Credit committee' },
            sendWhen: 'AFTER_APPROVAL',
            sent: 0,
            read: 0,
            addedAt: '2026-11-09T08:00:00Z',
            addedBy: { id: 'u1', name: 'Demo User' },
          },
          {
            id: 'c2',
            recipient: { kind: 'USER', id: 'u5', name: 'Demo Auditor' },
            sendWhen: 'AT_SUBMIT',
            sent: 1,
            read: 1,
            sentAt: '2026-11-09T09:00:00Z',
            addedAt: '2026-11-09T08:00:00Z',
            addedBy: { id: 'u1', name: 'Demo User' },
          },
        ],
      },
    }),
  )
  await page.route('**/api/v1/memos/m1/shares', (route) =>
    route.fulfill({
      json: [
        {
          id: 's1',
          person: { id: 'u7', name: 'Demo Legal Counsel' },
          grantedBy: { id: 'u1', name: 'Demo User' },
          reason: 'Review of the guarantee',
          grantedAt: '2026-11-09T08:00:00Z',
          canRevoke: false,
        },
      ],
    }),
  )
  await page.route('**/api/v1/memos/m1/files/f1/compare?*', (route) => route.fulfill({ json: comparison }))
  await page.route('**/api/v1/authz/classification-levels', (route) =>
    route.fulfill({
      json: [
        { id: 'c0', name: 'Public', rank: 0 },
        { id: 'c1', name: 'Internal', rank: 1 },
        { id: 'c2', name: 'Confidential', rank: 2 },
      ],
    }),
  )
  await page.route('**/api/v1/inbox/tasks?*', (route) => route.fulfill({ json: inbox }))
  // My tasks reads its page through the query (redesign E04 T6).
  await page.route('**/api/v1/inbox/tasks/query*', (route) => route.fulfill({ json: inbox }))
}

for (const variant of variants) {
  test(`memo view — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await withVisit(page)
    await app.visit('/memos/m1')
    // Redesign E05: Approve, Return and Reject in Your decision; the approvals so far (the progress timeline, 2026-12-13);
    // Since you last looked.
    await expect(page.getByRole('toolbar').getByRole('button')).toHaveCount(3)
    await expect(page.locator('section[aria-labelledby="memo-progress"] ol > li').first()).toBeVisible()
    await expect(page.locator('section[aria-labelledby="since-m1"]')).toBeVisible()
    await expect(page).toHaveScreenshot(`view-${variant.name}.png`, { fullPage: true })
  })
}

/** The memo's final record, made and validated (ADR-0053). */
const record = {
  version: 1,
  state: 'READY',
  trigger: 'APPROVED',
  createdAt: '2026-11-09T14:20:00Z',
  finishedAt: '2026-11-09T14:22:00Z',
  pages: 62,
  sizeBytes: 812_000,
  classification: 'Internal',
  readable: true,
  fileId: 'r1',
  versionId: 'rv1',
  audit: {
    sha256: '3f9a1c07d2e84b6a9c0e5f7a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e',
    compliant: true,
    profile: '2u',
    validator: 'veraPDF 1.30.3',
    failedRules: {},
    rasterisedPages: 2,
    placeholders: 1,
    renderer: 'PDFBox 3.0.8 with Noto Sans 2.015',
  },
}

for (const variant of [variants[0], variants[3]]) {
  test(`final record, the auditor view — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    // An approved memo whose record is made (ADR-0053); the auditor sees its hash and validation.
    await page.route('**/api/v1/memos/m1', (route) =>
      route.fulfill({ json: { ...memo, status: 'APPROVED', allowedActions: [], myTask: null, rendition: 'READY' } }),
    )
    await page.route('**/api/v1/memos/m1/rendition', (route) =>
      route.fulfill({ json: { state: 'READY', current: record, versions: [record] } }),
    )
    await app.visit('/memos/m1')
    const box = page.locator('section[aria-labelledby="final-record"]')
    await expect(box.getByText('3f9a1c07', { exact: false })).toBeVisible()
    await expect(box).toHaveScreenshot(`final-record-${variant.name}.png`)
  })
}

/**
 * E11 T9: the memo its initiator closed with a remark (E11 T6, NOTES 15's closing): the outcome bar's "Closed by Demo
 * User" beside the approval, then the Closing remark card before the final decision. Light English and dark Arabic.
 */
const closedMemo: MemoView = {
  ...memo,
  status: 'CLOSED',
  allowedActions: [],
  myTask: null,
  holders: [],
  rendition: 'READY',
  progress: [
    step(1, 'Head of Credit', 'u2', 'Demo Head of Credit', {
      state: 'DONE',
      outcome: 'APPROVED',
      actedAt: '2026-11-09T11:00:00Z',
      actedBy: { id: 'u2', name: 'Demo Head of Credit' },
    }),
    step(2, 'Head of Finance', 'u3', 'Demo Head of Finance', {
      state: 'DONE',
      outcome: 'APPROVED',
      actedAt: '2026-11-09T12:30:00Z',
      actedBy: { id: 'u3', name: 'Demo Head of Finance' },
    }),
    step(3, 'Director', 'u4', 'Demo Director', {
      state: 'DONE',
      outcome: 'APPROVED',
      actedAt: '2026-11-09T14:20:00Z',
      actedBy: { id: 'u4', name: 'Demo Director' },
    }),
  ],
  endedAt: '2026-11-09T14:20:00Z',
  closedAt: '2026-11-10T09:40:00Z',
  closing: {
    by: { id: 'u1', name: 'Demo User' },
    automatic: false,
    at: '2026-11-10T09:40:00Z',
    remark: 'The lease is signed and the branch fit-out is under way.\nNothing left to do on this memo.',
  },
}

for (const variant of [variants[0], variants[3]]) {
  test(`closed memo with its remark — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await page.route('**/api/v1/memos/m1', (route) => route.fulfill({ json: closedMemo }))
    await page.route('**/api/v1/memos/m1/rendition', (route) =>
      route.fulfill({ json: { state: 'READY', current: record, versions: [record] } }),
    )
    await app.visit('/memos/m1')
    await expect(page.getByRole('main').getByText(/The lease is signed/)).toBeVisible()
    await app.checkA11y()
    await expect(page).toHaveScreenshot(`closed-${variant.name}.png`, { fullPage: true })
  })
}

/** The approver's marks on the memo's document (feature updates, item 2, boards 5 and 6). */
const mark = (n: number, over: Partial<MemoMarkView>): MemoMarkView => ({
  id: `0190a000-0000-7000-8000-00000000000${String(n)}`,
  type: 'NOTE',
  colour: 'GREEN',
  versionId: memo.document?.versionId ?? '',
  version: memo.document?.number ?? 1,
  page: 1,
  deleted: false,
  sent: false,
  updatedAt: '2026-11-10T09:00:00Z',
  ...over,
})
const marks = [
  mark(1, {
    type: 'HIGHLIGHT',
    colour: 'YELLOW',
    body: { rects: [[1210, 760, 1510, 330]], quote: 'Page 1', text: 'When was the new valuation done?' },
  }),
  mark(2, { body: { point: [8800, 3000], text: 'Please add the 2025 accounts.' } }),
  mark(3, {
    type: 'INK',
    colour: 'BLUE',
    body: { strokes: [{ width: 40, points: [900, 2000, 700, 2300, 700, 4200, 900, 4500] }] },
  }),
]

for (const variant of [variants[0], variants[3]]) {
  test(`marking the document, and choosing the comments to send — ${variant.name}`, async ({ app, page }) => {
    test.slow()
    const ar = variant.locale === 'ar'
    await setUp(page, variant.theme, variant.locale)
    await page.route('**/api/v1/memos/m1/marks', (route) => route.fulfill({ json: { marks } }))
    await page.route('**/api/v1/files/f1', (route) =>
      route.fulfill({
        json: {
          id: 'f1',
          purpose: 'memo.document',
          ownerId: 'm1',
          version: 2,
          versionCount: 2,
          versions: [memo.document, { ...memo.document, versionId: 'earlier', number: 1 }],
        },
      }),
    )
    await page.route('**/api/v1/files/f1/versions/*/renditions', (route) =>
      route.fulfill({ json: { preview: 'PDF', renditions: [] } }),
    )
    await page.route('**/api/v1/files/f1/versions/*/renditions/pdf', (route) =>
      route.fulfill({ contentType: 'application/pdf', body: bigPdf(4, 100) }),
    )
    await app.visit('/memos/m1/document?mode=view')
    const pages = page.getByRole('region', { name: ar ? 'الصفحات' : 'Pages' })
    await expect(pages.locator('g[data-mark] path')).toHaveCount(1, { timeout: 30_000 })
    await page.getByRole('button', { name: ar ? 'الملاحظات' : 'Notes', exact: true }).click()
    await expect(page.getByText('Please add the 2025 accounts.')).toBeVisible()
    await app.checkA11y()
    // The pages masked, as the board book's viewer (PDF.js draws them).
    await expect(page).toHaveScreenshot(`reader-${variant.name}.png`, { mask: [pages] })

    await app.visit('/memos/m1')
    await page
      .getByRole('toolbar')
      .getByRole('button', { name: ar ? 'إعادة' : 'Return', exact: true })
      .click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('checkbox')).toHaveCount(2)
    await dialog.getByRole('checkbox').first().click()
    // The remark editor loads lazily (ADR-0049).
    await expect(dialog.getByRole('toolbar')).toBeVisible()
    await app.checkA11y()
    await expect(dialog).toHaveScreenshot(`send-comments-${variant.name}.png`)
  })
}

for (const variant of [variants[0], variants[2]]) {
  test(`compare versions — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/memos/m1')
    // The document's Compare (with the version sent back, or between versions) or Since you last looked's.
    await page
      .getByRole('button', { name: /^(Compare|مقارنة|قارن)/ })
      .first()
      .click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('ins').first()).toBeVisible()
    await expect(dialog).toHaveScreenshot(`compare-${variant.name}.png`)
  })
}

for (const variant of [variants[0], variants[2]]) {
  test(`inbox — ${variant.name}`, async ({ app, page }) => {
    await setUp(page, variant.theme, variant.locale)
    await app.visit('/inbox')
    // A table since redesign E04: the header row and the three tasks.
    await expect(page.getByRole('tabpanel').getByRole('row')).toHaveCount(4)
    await expect(page).toHaveScreenshot(`inbox-${variant.name}.png`, { fullPage: true })
  })
}

// The Inbox's reading pane (redesign E04 T13, design §7), from 1400 px: the list of My tasks beside the first task's
// memo, its header, Since you last looked and Your decision. Added at E04 T14.
test.describe('reading pane', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  for (const variant of [variants[0], variants[3]]) {
    test(`inbox with the reading pane — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await withVisit(page)
      await app.visit('/inbox')
      await page.getByRole('switch', { name: /^(Reading pane|جزء القراءة)$/ }).click()
      const pane = page.getByRole('region', { name: /^(Selected memo|المذكرة المحددة)$/ })
      await expect(pane.getByRole('heading', { level: 1, name: 'Opening a branch in Sylhet' })).toBeVisible()
      await expect(pane.locator('section[aria-labelledby="since-m1"]')).toBeVisible()
      await app.checkA11y()
      await expect(page).toHaveScreenshot(`pane-${variant.name}.png`)
    })
  }
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const variant of [variants[0], variants[2]]) {
    test(`approver on a phone — ${variant.name}`, async ({ app, page }) => {
      await setUp(page, variant.theme, variant.locale)
      await withVisit(page)
      await app.visit('/memos/m1')
      // Redesign E05 (design §4.5): the decisions in the bottom bar (More decisions, Return, Approve), pill tabs.
      await expect(page.getByRole('toolbar').getByRole('button')).toHaveCount(3)
      await expect(page.locator('[data-look="pills"]')).toBeVisible()
      await expect(page).toHaveScreenshot(`phone-view-${variant.name}.png`)
      await page.getByRole('toolbar').getByRole('button').last().click()
      await expect(page.getByRole('dialog')).toBeVisible()
      // The remark editor loads lazily (ADR-0049).
      await expect(page.getByRole('dialog').getByRole('toolbar')).toBeVisible()
      await expect(page.getByRole('dialog').getByText('Demo Head of Credit').first()).toBeVisible()
      await expect(page).toHaveScreenshot(`phone-approve-${variant.name}.png`)
    })
  }
})
