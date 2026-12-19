import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type {
  ClassificationLevel,
  ImportBatchView,
  LegacyCorrectionRequest,
  LegacyMemoView,
  MemoView,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const legacy: LegacyMemoView = {
  batchId: 'b1',
  rowNumber: 214,
  sourceCode: 'LEGACY-DMS',
  legacyNumber: 'CR/2016/0108',
  importedAt: '2026-11-16T12:00:00Z',
  timeZone: 'Asia/Dhaka',
  raisedOn: '2016-03-03',
  decidedOn: '2016-03-21',
  status: 'Sanctioned',
  type: 'Credit',
  unit: 'CR-HO',
  classification: 'Conf',
  subject: 'Working capital line for Meghna Agro',
  initiator: { name: 'R. K. Bansal' },
  approvals: [
    {
      ordinal: 1,
      person: { name: 'A. Rahman', user: { id: 'u7', name: 'Demo Head of Credit' } },
      position: 'Head of Credit',
      decision: 'Recommended',
      decidedOn: '2016-03-14',
    },
    {
      ordinal: 2,
      person: { name: 'S. Karim' },
      position: 'GM Credit',
      decision: 'Sanctioned',
      decidedOn: '2016-03-21',
      remark: 'Subject to collateral',
    },
  ],
  originals: [
    {
      id: 'o1',
      role: 'MAIN',
      position: 0,
      title: 'proposal.doc',
      mediaType: 'application/msword',
      sizeBytes: 421_888,
      restricted: false,
      fileId: 'f1',
      versionId: 'v1',
    },
    {
      id: 'o2',
      role: 'ATTACHMENT',
      position: 1,
      title: 'scan.tif',
      mediaType: 'image/tiff',
      sizeBytes: 2_200_000,
      restricted: false,
      fileId: 'f2',
      versionId: 'v2',
    },
    { id: 'o3', role: 'ATTACHMENT', position: 2, restricted: true },
  ],
  corrections: [
    {
      field: 'RAISED_ON',
      before: '2016-03-13',
      after: '2016-03-03',
      reason: 'Typo in the legacy export',
      correctedAt: '2026-11-21T09:00:00Z',
      correctedBy: { id: 'u1', name: 'Demo Tenant Admin' },
    },
  ],
}

const memo: MemoView = {
  origin: 'IMPORTED',
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  reference: 'CR/2016/0108',
  subject: 'Working capital line for Meghna Agro',
  type: { id: 't1', name: 'Credit proposal' },
  typeVersion: 2,
  classification: { id: 'l1', rank: 1, name: 'Confidential' },
  originUnit: { id: 'ou1', name: 'Credit Division' },
  status: 'APPROVED',
  route: [],
  round: 0,
  holders: [],
  sendBackTargets: [],
  allowedActions: [],
  createdAt: '2026-11-16T12:00:00Z',
  updatedAt: '2026-11-16T12:00:00Z',
  version: 1,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: false,
  coauthors: [],
  rendition: 'NONE',
  legacy,
}

const levels = [
  { id: 'l0', name: 'Internal', rank: 0 },
  { id: 'l1', name: 'Confidential', rank: 1 },
  { id: 'l2', name: 'Secret', rank: 2 },
] as ClassificationLevel[]

function handlers(view: MemoView, permissions: string[] = []) {
  return [
    sessionHandler(signedInSession()),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/memos/m1`, () => HttpResponse.json<MemoView>(view)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/copies`, () =>
      HttpResponse.json({ copies: [], canEdit: false, canAdd: false, memoVersion: view.version }),
    ),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/shares`, () => HttpResponse.json([])),
    http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () => HttpResponse.json(levels)),
    http.get(`${API_ORIGIN}/api/v1/admin/imports/b1`, () =>
      HttpResponse.json({ id: 'b1', name: 'Head office 2015–2019' } as ImportBatchView),
    ),
  ]
}

/** The memo's tabs, by their names. */
function tabNames(): string[] {
  return within(screen.getByRole('tablist', { name: 'Parts of the memo' }))
    .getAllByRole('tab')
    .map((t) => t.textContent)
}

describe('an imported memo on the read page’s parts (redesign E05 T19, design §11)', () => {
  it('shows the neutral bar, the four tabs, the legacy details, the legacy approvals and no final record', async () => {
    const user = userEvent.setup()
    server.use(...handlers(memo))
    const { container } = renderRoute('/memos/m1')

    const page = await screen.findByTestId('imported-memo', {}, { timeout: 5000 })
    expect(screen.getByTestId('imported-badge')).toHaveTextContent('Imported')
    expect(within(page).getByText('Approved (legacy status)')).toBeInTheDocument()
    const bar = screen.getByRole('note')
    expect(bar).toHaveTextContent('Created and decided in an earlier system; not verified by this system.')
    expect(bar).toHaveTextContent(
      /Imported Nov 16, 2026 from .?LEGACY-DMS.?, row 214\. Read only: no approvers, decisions or notes here\./,
    )
    // Readers without memo.import do not see the batch's name.
    expect(bar).not.toHaveTextContent('Head office')
    expect(tabNames()).toEqual(['Overview', 'Original documents 3', 'Linked memos', 'History'])

    // Overview: the main original, the legacy details with their corrections.
    const main = screen.getByRole('region', { name: 'Main' })
    expect(main).toHaveTextContent('Main original · proposal.doc')
    expect(within(main).getByRole('button', { name: 'Open proposal.doc' })).toBeInTheDocument()
    expect(within(main).getByRole('link', { name: 'Download proposal.doc' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/v1/content',
    )
    const details = screen.getByRole('region', { name: 'Legacy details' })
    expect(details).toHaveTextContent('Credit proposal (legacy: “Credit”)')
    expect(details).toHaveTextContent('Credit Division (legacy: “CR-HO”)')
    expect(details).toHaveTextContent('Approved (legacy: “Sanctioned”)')
    expect(details).toHaveTextContent('R. K. Bansal (as given; not linked to a user)')
    expect(details).toHaveTextContent('Mar 3, 2016')
    expect(within(details).getByText('CR/2016/0108')).toHaveAttribute('dir', 'ltr')
    // Only the raised-on date was corrected.
    expect(within(details).getAllByText('Corrected')).toHaveLength(1)
    const corrections = screen.getByRole('region', { name: 'Corrections (1)' })
    expect(corrections).toHaveTextContent(
      'The legacy record stays as given; each correction is added with its reason and who made it.',
    )
    expect(corrections).toHaveTextContent(
      /Raised on: 2016-03-13 → 2016-03-03 · “Typo in the legacy export” · Demo Tenant Admin/,
    )

    // The right column: the legacy approvals, then the record.
    const approvals = screen.getByRole('region', { name: 'Legacy approval history' })
    expect(approvals).toHaveTextContent('Imported, not verified by this system.')
    expect(approvals).toHaveTextContent('A. Rahman (linked: Demo Head of Credit) · Recommended')
    expect(approvals).toHaveTextContent('GM Credit · Mar 21, 2016')
    expect(approvals).toHaveTextContent('Subject to collateral')
    expect(screen.getByRole('region', { name: 'The record' })).toHaveTextContent(
      'No final record: for an imported memo the original documents are the record.',
    )
    // Nobody is named on it, so People with access says who can read it rather than stay empty (T20).
    expect(await screen.findByText(/^Nobody is named on this memo\./)).toHaveTextContent(
      'Nobody is named on this memo. People cleared for Confidential whose role lets them read it can open it.',
    )
    // No route, note sheet, decisions or legacy actions for a reader.
    expect(screen.queryByRole('tab', { name: /Note sheet/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Correct a legacy detail' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^More options/ })).not.toBeInTheDocument()
    // Nothing ever notifies on an imported memo, so it offers no Watch.
    expect(screen.queryByRole('button', { name: /watch/i })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Original documents: TIFF download only, a restricted original named only as restricted.
    await user.click(screen.getByRole('tab', { name: /Original documents/ }))
    const originals = await screen.findByRole('region', { name: 'Original documents' })
    expect(within(originals).getAllByTestId('legacy-original')).toHaveLength(2)
    expect(within(originals).getByRole('button', { name: 'Open proposal.doc' })).toBeInTheDocument()
    expect(within(originals).queryByRole('button', { name: 'Open scan.tif' })).not.toBeInTheDocument()
    expect(within(originals).getByRole('link', { name: 'Download scan.tif' })).toBeInTheDocument()
    expect(within(originals).getByText('Download only')).toBeInTheDocument()
    expect(within(originals).getByText('Restricted original')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // History: the corrections, then the import.
    await user.click(screen.getByRole('tab', { name: 'History' }))
    expect(await screen.findByText('Corrected “Raised on”: Mar 13, 2016 → Mar 3, 2016')).toBeInTheDocument()
    expect(screen.getByText('Brought in from LEGACY-DMS, row 214, with 3 originals.')).toBeInTheDocument()
  }, 30_000)

  it('shows a linked initiator by name, once when the names match, and holders of memo.import the batch’s name', async () => {
    const same = { name: 'Demo Head of Credit', user: { id: 'u7', name: 'Demo Head of Credit' } }
    server.use(
      ...handlers(
        {
          ...memo,
          legacy: {
            ...legacy,
            initiator: { name: 'R. K. Bansal', user: { id: 'u3', name: 'Rakesh Bansal' } },
            approvals: [{ ...legacy.approvals[0]!, person: same }],
          },
        },
        ['memo.import'],
      ),
    )
    renderRoute('/memos/m1')
    expect(
      await screen.findByText(/from “Head office 2015–2019” \(.?LEGACY-DMS.?\), row 214/, {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Legacy details' })).toHaveTextContent(
      'R. K. Bansal (linked: Rakesh Bansal)',
    )
    const approvals = screen.getByRole('region', { name: 'Legacy approval history' })
    expect(approvals).toHaveTextContent('Demo Head of Credit · Recommended')
    expect(approvals).not.toHaveTextContent('linked')
  }, 20_000)

  it('lets a holder correct a detail (a page action) and raise the classification (More options), through step-up', async () => {
    const corrections: LegacyCorrectionRequest[] = []
    const raises: unknown[] = []
    let stepped = false
    server.use(
      ...handlers({ ...memo, allowedActions: ['CORRECT_LEGACY', 'RECLASSIFY'] }, ['memo.import']),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/legacy/corrections`, async ({ request }) => {
        corrections.push((await request.json()) as LegacyCorrectionRequest)
        if (corrections.length === 1) {
          return HttpResponse.json(
            { status: 422, errors: [{ field: 'value', code: 'DATE_FUTURE', message: 'x' }] },
            { status: 422 },
          )
        }
        if (!stepped) {
          stepped = true
          return HttpResponse.json({ type: 'urn:memo:problem:step-up-required', status: 401 }, { status: 401 })
        }
        return HttpResponse.json<MemoView>({ ...memo, allowedActions: ['CORRECT_LEGACY', 'RECLASSIFY'] })
      }),
      http.post(`${API_ORIGIN}/api/v1/auth/step-up`, () => HttpResponse.json({ state: 'AUTHENTICATED' })),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/legacy/reclassify`, async ({ request }) => {
        raises.push(await request.json())
        return HttpResponse.json(
          { status: 422, errors: [{ field: 'classificationId', code: 'above-clearance', message: 'x' }] },
          { status: 422 },
        )
      }),
    )
    const user = userEvent.setup()
    renderRoute('/memos/m1')
    await user.click(await screen.findByRole('button', { name: 'Correct a legacy detail' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Correct a legacy detail' })
    await user.click(within(dialog).getByRole('combobox', { name: /Detail/ }))
    await user.click(await screen.findByRole('option', { name: 'Decided on' }))
    // A DatePicker shows the day the organisation's way; it sends the ISO day.
    expect(within(dialog).getByLabelText(/Corrected value/)).toHaveValue('21 Mar 2016')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and verify identity' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Wrong day in the export')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and verify identity' }))
    // The server's refusal in the kit's words for a date (owner feedback 2026-12-19).
    expect(await within(dialog).findByText(/^Must be on or before /)).toBeInTheDocument()
    expect(corrections[0]).toEqual({ field: 'DECIDED_ON', value: '2016-03-21', reason: 'Wrong day in the export' })

    // Second try: the server asks for the step-up first.
    await user.click(within(dialog).getByRole('button', { name: 'Confirm and verify identity' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    expect(stepUp).toBeInTheDocument()
    await user.type(await within(stepUp).findByRole('textbox', { name: /Code/ }), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
    await vi.waitFor(() => {
      expect(corrections).toHaveLength(3)
    })
    expect(await screen.findByText('The correction was added.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Correct a legacy detail' })).not.toBeInTheDocument()
    })

    // Raise classification is in More options (design §4.1).
    await user.click(screen.getByRole('button', { name: /^More options for/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Raise classification' }))
    const raise = await screen.findByRole('dialog', { name: 'Raise classification' })
    const level = within(raise).getByRole('combobox', { name: /New classification/ })
    expect(level).toHaveTextContent('Secret')
    await user.click(level)
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Secret'])
    await user.keyboard('{Escape}')
    await user.type(within(raise).getByRole('textbox', { name: /Reason/ }), 'Board material')
    await user.click(within(raise).getByRole('button', { name: 'Confirm and verify identity' }))
    expect(await within(raise).findByText('You are not cleared to that level.')).toBeInTheDocument()
    expect(raises).toEqual([{ classificationId: 'l2', reason: 'Board material' }])
  }, 30_000)

  it('reads in Arabic, right to left, with the legacy number left to right and no axe findings', async () => {
    server.use(...handlers(memo))
    const { container } = renderRoute('/memos/m1', { locale: 'ar' })
    expect(await screen.findByText('مستوردة', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('لم يتحقق منها هذا النظام')
    expect(screen.getByRole('tab', { name: /المستندات الأصلية/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'سجل الموافقات القديم' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'التفاصيل القديمة' })).getByText('CR/2016/0108')).toHaveAttribute(
      'dir',
      'ltr',
    )
    await expectNoA11yViolations(container)
  }, 20_000)
})
