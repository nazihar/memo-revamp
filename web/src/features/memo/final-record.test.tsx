import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { MemoView, RecordVersionView, RenditionView } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpContext } from '@/features/auth/step-up-context'
import { accessHandler, API_ORIGIN, server } from '@/test/msw'
import { renderWithProviders as renderBare } from '@/test/render'
import { FinalRecord } from './FinalRecord'

const memo = {
  id: 'm1',
  reference: 'CR/2026/0142',
  rendition: 'READY',
  document: { number: 3 },
  counts: { notes: 4, noteRounds: 2, attachments: 3, links: 0 },
  progress: [
    { ordinal: 1, of: 2, round: 2, title: 'Head of Credit', who: [], state: 'DONE' },
    { ordinal: 2, of: 2, round: 2, title: 'Managing Director', who: [], state: 'DONE' },
  ],
} as unknown as MemoView

const v1: RecordVersionView = {
  version: 1,
  state: 'READY',
  trigger: 'APPROVED',
  createdAt: '2026-11-15T14:20:00Z',
  finishedAt: '2026-11-15T14:22:00Z',
  pages: 62,
  sizeBytes: 812_000,
  classification: 'Internal',
  readable: true,
  fileId: 'f1',
  versionId: 'fv1',
}

const audit = {
  sha256: '3f9a1c07d2e84b6a9c0e5f7a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e',
  compliant: true,
  profile: '2u',
  validator: 'veraPDF 1.30.3',
  failedRules: {},
  rasterisedPages: 2,
  placeholders: 1,
  renderer: 'PDFBox 3.0.8 with Noto Sans 2.015',
}

function render(ui: React.ReactElement) {
  const request = vi.fn(() => Promise.resolve(true))
  renderBare(
    <ToastProvider>
      <StepUpContext.Provider value={{ request }}>{ui}</StepUpContext.Provider>
    </ToastProvider>,
  )
  return request
}

function record(view: RenditionView) {
  server.use(http.get(`${API_ORIGIN}/api/v1/memos/m1/rendition`, () => HttpResponse.json(view)))
}

describe('final record', () => {
  it('offers the ready record as the board draws it: the file, Download, Open, and what it combines', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/files/f1/versions/fv1/renditions`, () =>
        HttpResponse.json({ preview: 'PENDING' }),
      ),
    )
    record({ state: 'READY', current: v1, versions: [v1] })
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    const box = await screen.findByRole('region', { name: 'Final record' })
    expect(await within(box).findByText('CR/2026/0142 final record')).toBeInTheDocument()
    expect(within(box).getByText(/^Version 1 · 62 pages · PDF\/A · made /)).toBeInTheDocument()
    expect(within(box).getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/fv1/content',
    )
    expect(
      within(box).getByText(
        'Combines the approved document (version 3), the 2 approvals, the note sheet and the 3 attachments in one file. No earlier versions.',
      ),
    ).toBeInTheDocument()
    // Only auditors see the check and the hash; only keepers make a new version.
    expect(within(box).queryByText('SHA-256')).not.toBeInTheDocument()
    expect(within(box).queryByRole('button', { name: 'Make a new version' })).not.toBeInTheDocument()

    // Open shows the record in the preview dialog.
    await user.click(within(box).getByRole('button', { name: 'Open' }))
    const preview = await screen.findByRole('dialog', { name: 'CR/2026/0142 final record' })
    expect(
      await within(preview).findByText('The preview is being prepared. Try again in a moment.'),
    ).toBeInTheDocument()
  })

  it('tells a reader not cleared to the record that it exists, without a download', async () => {
    const hidden = { ...v1, readable: false, fileId: undefined, versionId: undefined, classification: 'Secret' }
    record({ state: 'READY', current: hidden, versions: [hidden] })
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    expect(await screen.findByText(/Classified Secret\. You are not cleared to open it\./)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Download' })).not.toBeInTheDocument()
  })

  it('shows auditors the hash, the validation and what was flagged', async () => {
    record({ state: 'READY', current: { ...v1, audit }, versions: [{ ...v1, audit }] })
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    expect(await screen.findByText(audit.sha256)).toBeInTheDocument()
    expect(screen.getByText('Valid PDF/A')).toBeInTheDocument()
    expect(screen.getByText('veraPDF 1.30.3, profile 2u')).toBeInTheDocument()
    expect(screen.getByText('2 pages without text · 1 attachment kept as an original')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy the SHA-256' })).toBeInTheDocument()
  })

  it('says a pending record is being prepared', async () => {
    const pending = { ...v1, state: 'PENDING' as const, readable: false, fileId: undefined, versionId: undefined }
    record({ state: 'PENDING', versions: [pending] })
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    const box = await screen.findByRole('region', { name: 'Final record' })
    expect(within(box).getByRole('status')).toHaveTextContent(
      'Being prepared…The final record combines the approved document, the approvals, the note sheet and the attachments in one PDF/A file. This page updates when it is ready.',
    )
  })

  it('says a failed record could not be made, and lets a keeper retry it', async () => {
    const user = userEvent.setup()
    server.use(accessHandler(['memo.rendition.regenerate']))
    const failed = { ...v1, state: 'FAILED' as const, readable: false, fileId: undefined, versionId: undefined }
    record({ state: 'FAILED', versions: [failed] })
    let retried = 0
    server.use(
      http.post(`${API_ORIGIN}/api/v1/memos/m1/rendition/retry`, () => {
        retried += 1
        return HttpResponse.json({ state: 'PENDING', versions: [] }, { status: 202 })
      }),
    )
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The final record could not be made. Administrators have been told.',
    )
    await user.click(await screen.findByRole('button', { name: 'Retry' }))
    await vi.waitFor(() => {
      expect(retried).toBe(1)
    })
  })

  it('lets a keeper make a new version with a reason, keeping the earlier one', async () => {
    const user = userEvent.setup()
    server.use(accessHandler(['memo.rendition.regenerate']))
    const v2 = {
      ...v1,
      version: 2,
      trigger: 'REGENERATE' as const,
      fileId: 'f1',
      versionId: 'fv2',
      reason: 'Checking after a converter upgrade.',
    }
    const earlier = { ...v1, reason: undefined }
    record({ state: 'READY', current: v2, versions: [v2, earlier] })
    let body: unknown
    server.use(
      http.post(`${API_ORIGIN}/api/v1/memos/m1/rendition/regenerate`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ state: 'PENDING', versions: [] }, { status: 202 })
      }),
    )
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    expect(await screen.findByRole('link', { name: 'Download version 1' })).toHaveAttribute(
      'href',
      '/api/v1/files/f1/versions/fv1/content',
    )
    // Version 1 is listed with the reason it was replaced (version 2's).
    const box = await screen.findByRole('region', { name: 'Final record' })
    expect(within(box).getByText(/^v1 · .* · Checking after a converter upgrade\.$/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Make a new version' }))
    const dialog = await screen.findByRole('dialog', { name: 'Make a new version of the final record' })
    const make = within(dialog).getByRole('button', { name: 'Make version 3' })
    // Never disabled for a mistake (redesign E02 T4): an empty reason says so under the field.
    await user.click(make)
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    expect(body).toBeUndefined()
    await user.type(within(dialog).getByLabelText(/Reason/), 'The converter lost a table.')
    await user.click(make)
    await vi.waitFor(() => {
      expect(body).toEqual({ reason: 'The converter lost a table.' })
    })
  })

  it('says an earlier version was made again when the memo closed (E11 decision 9)', async () => {
    const v2 = { ...v1, version: 2, trigger: 'CLOSED' as const, fileId: 'f1', versionId: 'fv2', reason: undefined }
    record({ state: 'READY', current: v2, versions: [v2, { ...v1, reason: undefined }] })
    render(<FinalRecord memo={memo} onProblem={() => undefined} />)
    const box = await screen.findByRole('region', { name: 'Final record' })
    expect(await within(box).findByText(/^v1 · .* · Made again when the memo closed$/)).toBeInTheDocument()
  })
})
