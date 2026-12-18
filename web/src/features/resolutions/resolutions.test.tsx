import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { ResolutionExtractResponse, ResolutionResponse } from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const API = `${API_ORIGIN}/api/v1`

const resolution = (extra: Partial<ResolutionResponse> = {}): ResolutionResponse => ({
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
  outcome: 'APPROVED_WITH_CONDITIONS',
  outcomeLabel: 'Approved with conditions',
  text: 'It was RESOLVED that the term loan of BDT 60 million to Delta Textiles be approved.',
  conditions: ['Security perfected before disbursement'],
  validUntil: '2027-03-10',
  memo: { id: 'memo1', reference: 'CR/HO-CR/2026-27/0042' },
  releasedAt: '2026-12-12T08:01:00Z',
  minutesApprovedAt: null,
  mayIssueExtract: true,
  viewerRecused: false,
  ...extra,
})

const extract = (extra: Partial<ResolutionExtractResponse> = {}): ResolutionExtractResponse => ({
  id: 'x1',
  resolutionId: 'r14',
  issuedAt: '2026-12-14T06:00:00Z',
  issuedBy: { id: 'u9', name: 'K. Secretary' },
  minutesApproved: false,
  certificationHash: 'c'.repeat(64),
  state: 'PENDING',
  ...extra,
})

function resolutionHandlers(r: ResolutionResponse, extracts: () => ResolutionExtractResponse[] | Response) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler([]),
    csrfHandler(),
    http.get(`${API}/resolutions/r14`, () => HttpResponse.json<ResolutionResponse>(r)),
    http.get(`${API}/resolutions/r14/extracts`, () => {
      const answer = extracts()
      return answer instanceof Response ? answer : HttpResponse.json(answer)
    }),
  )
}

describe('One resolution and its extracts (flow AC2, AC3)', () => {
  it('shows the resolution in words and issues a certified extract with a step-up, then opens it once made', async () => {
    const user = userEvent.setup()
    let issued = false
    let polls = 0
    let steppedUp = false
    resolutionHandlers(resolution(), () => {
      if (!issued) return []
      polls += 1
      return [polls > 1 ? extract({ state: 'READY', sha256: 'a'.repeat(64), pages: 1, compliant: true }) : extract()]
    })
    server.use(
      http.post(`${API}/resolutions/r14/extracts`, () => {
        if (!steppedUp) {
          return HttpResponse.json(
            { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
            { status: 401 },
          )
        }
        issued = true
        return HttpResponse.json<ResolutionExtractResponse>(extract(), { status: 202 })
      }),
      http.post(`${API}/auth/step-up`, () => {
        steppedUp = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderRoute('/resolutions/r14')
    expect(partsForPath('/resolutions/r14')).toContain('resolutions')
    // The Resolution board (2026-12-17): the item's title with the state, and under it the number, committee, meeting
    // and item.
    const title = await screen.findByRole('heading', { level: 1, name: 'Term loan, Delta Textiles' }, { timeout: 5000 })
    expect(screen.getByText('In force')).toBeInTheDocument()
    const meta = title.closest('div')?.parentElement?.querySelector('p')
    expect(meta).toHaveTextContent('BRC/2026/014Resolution of the Board Risk CommitteeBRC 3/2026, Dec 12, 2026Item 5')
    const banner = screen.getByRole('region', { name: 'Where the resolution stands' })
    expect(banner).toHaveTextContent('In force since Dec 12, 2026')
    expect(banner).toHaveTextContent('The minutes are not yet approved. An extract issued now says so.')
    const card = screen.getByRole('region', { name: 'The resolution' })
    expect(within(card).getByText('APPROVED WITH CONDITIONS')).toBeInTheDocument()
    expect(within(card).getByText('Security perfected before disbursement')).toBeInTheDocument()
    expect(within(card).getByText('Valid until March 10, 2027')).toBeInTheDocument()
    const about = screen.getByRole('region', { name: 'About this resolution' })
    expect(within(about).getByRole('link', { name: 'Board Risk Committee' })).toHaveAttribute('href', '/committees/f1')
    expect(within(about).getByRole('link', { name: 'BRC 3/2026' })).toHaveAttribute('href', '/meetings/m1')
    expect(about).toHaveTextContent('5, Term loan, Delta Textiles')
    expect(about).toHaveTextContent('MinutesNot yet approved')
    const memo = screen.getByRole('region', { name: 'The memo' })
    expect(within(memo).getByRole('link', { name: 'Open the memo' })).toHaveAttribute('href', '/memos/memo1')
    expect(memo).toHaveTextContent('CR/HO-CR/2026-27/0042')
    expect(memo).toHaveTextContent('Dec 12, 2026, with this decision')
    expect(await screen.findByText('No certified extract has been issued.')).toBeInTheDocument()
    // The one way back is above the title, and names the meeting.
    const back = screen.getByRole('link', { name: 'Back to BRC 3/2026' })
    expect(back).toHaveAttribute('href', '/meetings/m1')
    expect(back.compareDocumentPosition(title)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await expectNoA11yViolations(container)

    // The one action, in the header's toolbar.
    const tools = screen.getByRole('toolbar', { name: 'Resolution actions' })
    await user.click(within(tools).getByRole('button', { name: 'Issue a certified extract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Issue a certified extract' })
    expect(
      within(dialog).getByText('You will certify this extract as a secretary of the Board Risk Committee.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('It will say that the minutes have not yet been approved.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm with your authenticator' }))
    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(await within(stepUp).findByLabelText('Code'), '123456')
    await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))

    const open = await screen.findByRole(
      'link',
      { name: /^Open the certified extract of Dec 14, 2026/ },
      { timeout: 8000 },
    )
    expect(open).toHaveAttribute('href', '/api/v1/resolutions/r14/extracts/x1/content')
    expect(open).toHaveTextContent('Open')
    await waitFor(() => {
      expect(open).toHaveFocus()
    })
    const row = open.closest('li')
    expect(row).toHaveTextContent(/^Certified extract, Dec 14, 2026/)
    expect(row).toHaveTextContent('Issued by K. Secretary · says the minutes are not yet approved · 1 page')
    expect(row).toHaveTextContent(`SHA-256 ${'a'.repeat(64)}`)
  }, 30_000)

  it('refusals in words: NOT_RELEASED, and a recused reader of the memo sees no extracts', async () => {
    const user = userEvent.setup()
    resolutionHandlers(resolution(), () => [])
    server.use(
      http.post(`${API}/resolutions/r14/extracts`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:conflict', status: 409, reason: 'NOT_RELEASED' }, { status: 409 }),
      ),
    )
    renderRoute('/resolutions/r14')
    await user.click(await screen.findByRole('button', { name: 'Issue a certified extract' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Issue a certified extract' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirm with your authenticator' }))
    expect(
      await within(dialog).findByText('An extract can be issued once the memo has moved on with this decision.'),
    ).toBeInTheDocument()
  }, 30_000)

  it('a recused reader reads the recused line and no extracts (403)', async () => {
    resolutionHandlers(resolution({ full: false, viewerRecused: true, mayIssueExtract: false, memo: null }), () =>
      HttpResponse.json({ type: 'about:blank', status: 403 }, { status: 403 }),
    )
    renderRoute('/resolutions/r14', { locale: 'ar' })
    expect(
      await screen.findByText('أعلنتَ عن مصلحة في هذا البند ولم تشارك فيه.', {}, { timeout: 8000 }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'المستخرجات المصدّقة' })).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('link', { name: /^العودة إلى/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'عن هذا القرار' })).not.toBeInTheDocument()
  }, 30_000)

  it('a void resolution says since when and why, and offers no extract', async () => {
    resolutionHandlers(
      resolution({
        state: 'VOID',
        voidedAt: '2026-12-20T05:00:00Z',
        voidReason: 'Recorded against the wrong item.',
        mayIssueExtract: false,
        minutesApprovedAt: '2026-12-18T05:00:00Z',
      }),
      () => [],
    )
    renderRoute('/resolutions/r14')
    const banner = await screen.findByRole('region', { name: 'Where the resolution stands' }, { timeout: 5000 })
    expect(banner).toHaveTextContent('Void since Dec 20, 2026')
    expect(banner).toHaveTextContent('It no longer has effect, and no extract can be issued.')
    expect(within(banner).getByText('Recorded against the wrong item.')).toBeInTheDocument()
    expect(screen.getByText('Void')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'About this resolution' })).toHaveTextContent(
      'MinutesApproved on Dec 18, 2026',
    )
    expect(screen.queryByRole('toolbar', { name: 'Resolution actions' })).toBeNull()
  }, 30_000)

  it('on a phone, Issue a certified extract is in a bar at the foot', async () => {
    media.phone = true
    resolutionHandlers(resolution(), () => [])
    renderRoute('/resolutions/r14')
    const bar = await screen.findByRole('toolbar', { name: 'Resolution actions' }, { timeout: 5000 })
    expect(bar).toHaveAttribute('data-slot', 'decision-bar')
    expect(within(bar).getByRole('button', { name: 'Issue a certified extract' })).toBeInTheDocument()
  }, 30_000)

  it('a resolution that is not there, or not the reader’s, reads the same, with the way to the register', async () => {
    server.use(
      sessionHandler(signedInSession()),
      accessHandler([]),
      http.get(`${API}/resolutions/r14`, () =>
        HttpResponse.json({ type: 'about:blank', status: 403, title: 'Forbidden' }, { status: 403 }),
      ),
    )
    const { container } = renderRoute('/resolutions/r14')
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'This resolution is not there, or it is not yours to see.' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('The decisions and resolutions you may see are in the register.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Decisions' })).toHaveAttribute('href', '/decisions')
    await expectNoA11yViolations(container)
  }, 30_000)
})
