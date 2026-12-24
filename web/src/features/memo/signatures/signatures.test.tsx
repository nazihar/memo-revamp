import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { MemoSignaturesView, MemoSignatureView, MemoView } from '@/api/generated/types.gen'
import { API_ORIGIN, memoSignaturesHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { PageViews, type PageView } from '@/components/doc-viewer/page-views'
import { DocumentSignatures } from './SignatureLayer'
import { PageSignature } from './PageSignature'

const API = `${API_ORIGIN}/api/v1`

/** PDF.js draws nothing in jsdom: two empty pages, told apart as the real ones are. The pages themselves are seen in e2e. */
vi.mock('./MemoPages', async () => {
  const { useMemo, useState } = await import('react')
  return {
    default: function Pages({
      over,
      scrollerRef,
    }: {
      over: (views: ReadonlyMap<number, PageView>) => React.ReactNode
      scrollerRef?: (element: HTMLDivElement | null) => void
    }) {
      const [first, setFirst] = useState<HTMLElement | null>(null)
      const views = useMemo(
        () => new Map(first ? [[1, { marks: first, size: { width: 595, height: 842 } } as unknown as PageView]] : []),
        [first],
      )
      return (
        <div role="region" aria-label="Pages" ref={scrollerRef}>
          <div data-page="1" ref={setFirst} />
          {over(views)}
        </div>
      )
    },
  }
})

const memo: MemoView = {
  origin: 'NATIVE',
  canCopy: false,
  followsUp: [],
  interestDetails: [],
  counts: { notes: 0, noteRounds: 0, attachments: 0, links: 0 },
  progress: [],
  id: 'm1',
  subject: 'Meghna Textiles',
  type: { id: 't1', name: 'Credit proposal' },
  classification: { id: 'c1', rank: 0, name: 'Internal' },
  status: 'DRAFT',
  initiator: { id: '01900000-0000-7000-8000-0000000000aa', name: 'Nadia Karim' },
  document: {
    fileId: 'f1',
    fileVersion: 1,
    versionId: 'v1',
    number: 1,
    name: 'memo.docx',
    sizeBytes: 1200,
    sha256: 'a'.repeat(64),
    uploadedAt: '2026-12-20T08:00:00Z',
  },
  route: [],
  round: 0,
  holders: [],
  sendBackTargets: [],
  allowedActions: ['EDIT', 'SUBMIT'],
  createdAt: '2026-12-20T08:00:00Z',
  updatedAt: '2026-12-20T08:00:00Z',
  version: 3,
  interests: [],
  details: [],
  staleDetails: [],
  links: [],
  linkedFrom: [],
  canLink: true,
  coauthors: [],
  rendition: 'NONE',
}

const unit: MemoSignatureView = {
  slot: 'route:0',
  order: 1,
  title: 'Unit head',
  holders: [{ id: 'u1', name: 'Shila Akter' }],
  state: 'PLANNED',
  chosen: false,
  hasPicture: false,
}
const director: MemoSignatureView = {
  ...unit,
  slot: 'route:1',
  order: 2,
  title: 'Deputy Managing Director',
  holders: [{ id: 'u2', name: 'Farhana Rahman' }],
}
const spot = { page: 0, x: 0.1, y: 0.7, width: 0.28, height: 0.1 }

/** The places page over a server that keeps what it is sent. */
function placing(signatures: MemoSignatureView[], over: Partial<MemoView> = {}) {
  const sent: { documentVersionId: string; places: { slot: string; page: number; x: number; y: number }[] }[] = []
  let now: MemoSignaturesView = { ready: true, documentVersionId: 'v1', signatures }
  server.use(
    sessionHandler(signedInSession()),
    http.get(`${API}/memos/m1`, () => HttpResponse.json<MemoView>({ ...memo, ...over })),
    http.get(`${API}/memos/m1/signatures`, () => HttpResponse.json(now)),
    http.put(`${API}/memos/m1/signature-places`, async ({ request }) => {
      const body = (await request.json()) as (typeof sent)[number]
      sent.push(body)
      now = {
        ...now,
        signatures: signatures.map((s) => {
          const place = body.places.find((p) => p.slot === s.slot)
          return place ? { ...s, chosen: true, spot: { ...spot, ...place } } : s
        }),
      }
      return HttpResponse.json(now)
    }),
  )
  renderRoute('/memos/m1/signatures')
  return sent
}

describe('choosing where each approver signs (the "Where each signature goes" board)', () => {
  it('places a step with the keyboard, moves it, and saves each change by itself', async () => {
    const user = userEvent.setup()
    const sent = placing([unit, director])
    expect(await screen.findByRole('heading', { name: 'Places for signatures · Meghna Textiles' })).toBeInTheDocument()
    const who = await screen.findByRole('complementary', { name: 'Who signs' })
    expect(within(who).getByRole('status')).toHaveTextContent(
      '2 approvers have no place. You can still submit: their signatures go on a page added at the end.',
    )
    expect(within(who).getByRole('button', { name: /Unit head.*Now Shila Akter.*Click the page/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(within(who).getByRole('button', { name: 'Put it on the page shown' }))
    const place = await screen.findByRole('button', { name: /^Place of step 1, Unit head/ })
    await waitFor(() => {
      expect(place).toHaveFocus()
    })
    await user.keyboard('{ArrowUp}{ArrowRight}')
    expect(within(who).getByRole('status')).toHaveTextContent('1 approver has no place.')
    await waitFor(() => {
      const last = sent[sent.length - 1]
      expect(last?.documentVersionId).toBe('v1')
      expect(last?.places).toHaveLength(1)
      expect(last?.places[0]).toMatchObject({ slot: 'route:0', page: 0 })
      expect(last?.places[0]?.x).toBeCloseTo(0.11)
      expect(last?.places[0]?.y).toBeCloseTo(0.79)
    })
    expect(await screen.findByText('Saved')).toBeInTheDocument()

    await user.keyboard('{Delete}')
    await waitFor(() => {
      expect(sent[sent.length - 1]?.places).toEqual([])
    })
    await expectNoA11yViolations(document.body)
  })

  it('leaves the template’s places with the template until the author moves one', async () => {
    const user = userEvent.setup()
    const sent = placing([{ ...unit, spot }, director])
    const who = await screen.findByRole('complementary', { name: 'Who signs' })
    expect(within(who).getByRole('button', { name: /Unit head.*Placed/ })).toBeInTheDocument()
    await user.click(within(who).getByRole('button', { name: 'Put it on the page shown' }))
    await waitFor(() => {
      expect(sent[sent.length - 1]?.places.map((p) => p.slot)).toEqual(['route:1'])
    })
  })

  it('says a failed save and saves again when asked', async () => {
    const user = userEvent.setup()
    const sent = placing([unit])
    let down = true
    server.use(
      http.put(`${API}/memos/m1/signature-places`, () => {
        if (down) return HttpResponse.json({ status: 503 }, { status: 503 })
        return undefined
      }),
    )
    const who = await screen.findByRole('complementary', { name: 'Who signs' })
    await user.click(within(who).getByRole('button', { name: 'Put it on the page shown' }))
    expect(await screen.findByText('Your last change was not saved.')).toBeInTheDocument()
    down = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(sent).toHaveLength(1)
    })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('is locked once the memo is with its approvers', async () => {
    placing([unit], { status: 'IN_REVIEW', allowedActions: ['RECALL'] })
    expect(await screen.findByText(/^The places are locked\./)).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Who signs' })).not.toBeInTheDocument()
  })
})

describe('a signature on the memo (the "From first approval to final copy" board)', () => {
  const signed: MemoSignatureView = {
    ...unit,
    state: 'SIGNED',
    approvalId: 'a1',
    hasPicture: true,
    name: 'Shila Akter',
    position: 'Unit Head, Credit',
    signedAt: '2026-12-23T10:42:00Z',
  }

  it('shows the picture, the name, the position and the time', () => {
    const { container } = renderWithProviders(<PageSignature memoId="m1" signature={signed} />)
    expect(screen.getByRole('img', { name: 'Signature of Shila Akter' })).toHaveAttribute(
      'src',
      '/api/v1/memos/m1/signatures/a1/picture',
    )
    expect(container).toHaveTextContent('Unit Head, Credit')
    expect(container).toHaveTextContent('23 Dec 2026, 10:42 AM')
  })

  it('says whom they acted for instead of their own position, and prints a name without a picture', () => {
    const { container } = renderWithProviders(
      <PageSignature memoId="m1" signature={{ ...signed, hasPicture: false, actingFor: 'Head of Credit' }} />,
    )
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container).toHaveTextContent('Acting for Head of Credit')
    expect(container).not.toHaveTextContent('Unit Head, Credit')
  })

  it('never shows a picture for an approval of an earlier version', () => {
    const { container } = renderWithProviders(
      <PageSignature memoId="m1" signature={{ ...signed, state: 'EARLIER', hasPicture: false }} />,
    )
    expect(container).toHaveTextContent('Approved an earlier version')
    expect(container).toHaveTextContent('Shila Akter')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('the added page has only those without a place', () => {
    renderWithProviders(
      <DocumentSignatures
        scale={1}
        pages={new PageViews()}
        memoId="m1"
        reference="CR/2026/0142"
        signatures={{
          ready: true,
          signatures: [
            { ...signed, spot },
            { ...director, state: 'WAITING', holderPosition: 'Deputy MD' },
          ],
        }}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Signatures for CR/2026/0142' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('listitem')).toHaveTextContent('WaitingDeputy MD')
  })
})

describe('the note on the draft', () => {
  const draftWith = async (signatures: MemoSignaturesView) => {
    const { SignatureNote } = await import('./SignatureNote')
    server.use(memoSignaturesHandler(signatures))
    const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
      await import('@tanstack/react-router')
    const root = createRootRoute()
    const routes = [
      createRoute({ getParentRoute: () => root, path: '/', component: () => <SignatureNote memo={memo} /> }),
      createRoute({ getParentRoute: () => root, path: '/memos/$memoId/signatures' }),
    ]
    const router = createRouter({ routeTree: root.addChildren(routes), history: createMemoryHistory() })
    renderWithProviders(<RouterProvider router={router as never} />)
  }

  it('has nothing to do when the template has a place for each', async () => {
    await draftWith({
      ready: true,
      signatures: [
        { ...unit, spot },
        { ...director, spot },
      ],
    })
    expect(
      await screen.findByText('The Credit proposal template already has a place for each of the 2 approvers.'),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'See the places' })).toBeInTheDocument()
  })

  it('warns, and never stops, when one has none', async () => {
    await draftWith({ ready: true, signatures: [{ ...unit, spot, chosen: true }, director] })
    expect(await screen.findByText(/^1 approver has no place\. You can still submit/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Choose the places' })).toBeInTheDocument()
  })

  it('says the pages are being prepared', async () => {
    await draftWith({ ready: false, signatures: [unit] })
    expect(await screen.findByText(/^The pages of the document are still being prepared/)).toBeVisible()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
