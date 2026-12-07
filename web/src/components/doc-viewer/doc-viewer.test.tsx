import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from '@/components/ui/button'
import { anonymousSession, server, sessionHandler } from '@/test/msw'
import { media } from '@/test/setup'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { DocViewer, type DocUse, type Opening } from './DocViewer'

/**
 * The document viewer (redesign E09 T3, test plan): PDF.js mocked at `getDocument` (it does not run in jsdom), and an
 * IntersectionObserver the test drives, so the test says which pages are near and which is most in view.
 */
const pdf = vi.hoisted(() => ({
  pages: 40,
  status: undefined as number | undefined,
  urls: [] as string[],
  options: [] as Record<string, unknown>[],
  got: [] as number[],
}))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: {} },
  getDocument: (options: { url: string }) => {
    pdf.urls.push(options.url)
    pdf.options.push(options)
    const status = pdf.status
    const numPages = pdf.pages
    return {
      promise: status
        ? Promise.reject(Object.assign(new Error('Unexpected server response'), { status }))
        : Promise.resolve({
            numPages,
            getPage: (n: number) => {
              pdf.got.push(n)
              return Promise.resolve({
                getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale, scale }),
                render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
                streamTextContent: () => ({}),
                cleanup: () => undefined,
              })
            },
          }),
      destroy: () => Promise.resolve(),
    }
  },
  TextLayer: class {
    render() {
      return Promise.resolve()
    }
    cancel() {
      return undefined
    }
  },
}))

/** The observers the viewer made: one for the pages near the view (a root margin), one for what is in view. */
const observers: FakeObserver[] = []
class FakeObserver {
  readonly targets = new Set<Element>()
  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    observers.push(this)
  }
  observe(target: Element) {
    this.targets.add(target)
  }
  unobserve(target: Element) {
    this.targets.delete(target)
  }
  disconnect() {
    this.targets.clear()
    observers.splice(observers.indexOf(this), 1)
  }
  takeRecords() {
    return []
  }
  fire(entry: (page: number) => { isIntersecting: boolean; height: number }) {
    const entries = [...this.targets].map((target) => {
      const { isIntersecting, height } = entry(Number((target as HTMLElement).dataset.page))
      return { target, isIntersecting, intersectionRect: { height } } as unknown as IntersectionObserverEntry
    })
    this.callback(entries, this as unknown as IntersectionObserver)
  }
}

/** The pages [near] the view, and how much of each page [inView] shows (in pixels). */
function scrollTo(near: number[], inView: Record<number, number>) {
  act(() => {
    for (const observer of [...observers]) {
      if (observer.options.rootMargin) observer.fire((page) => ({ isIntersecting: near.includes(page), height: 0 }))
      else observer.fire((page) => ({ isIntersecting: page in inView, height: inView[page] ?? 0 }))
    }
  })
}

/** A page with the button that opens the viewer, as the agenda and the minutes have. */
function Opener({ use = 'paper', open }: { use?: DocUse; open: () => Promise<Opening> }) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <Button
        onClick={() => {
          setShown(true)
        }}
      >
        Credit memo CR/2026/0142
      </Button>
      {shown ? (
        <DocViewer
          use={use}
          title="Credit memo CR/2026/0142"
          open={open}
          onClose={() => {
            setShown(false)
          }}
        />
      ) : null}
    </>
  )
}

const ready = () => Promise.resolve<Opening>({ state: 'ready', url: '/api/v1/meetings/m1/papers/p1/content' })

async function openViewer(open: () => Promise<Opening> = ready, use: DocUse = 'paper') {
  const user = userEvent.setup()
  renderWithProviders(<Opener use={use} open={open} />)
  const opener = screen.getByRole('button', { name: 'Credit memo CR/2026/0142' })
  await user.click(opener)
  const viewer = await screen.findByRole('dialog', { name: 'Credit memo CR/2026/0142' })
  return { user, opener, viewer }
}

const canvases = (viewer: HTMLElement) => viewer.querySelectorAll('canvas').length
const drawn = (viewer: HTMLElement) =>
  [...viewer.querySelectorAll('[data-page]')]
    .filter((frame) => frame.querySelector('canvas'))
    .map((f) => Number((f as HTMLElement).dataset.page))

describe('DocViewer', () => {
  beforeEach(() => {
    pdf.pages = 40
    pdf.status = undefined
    pdf.urls = []
    pdf.options = []
    pdf.got = []
    observers.length = 0
    globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
    server.use(sessionHandler(anonymousSession))
  })
  afterEach(() => {
    // @ts-expect-error jsdom has none; the test put one in.
    delete globalThis.IntersectionObserver
    vi.useRealTimers()
  })

  it('opens a 40-page paper on its first page, draws only the pages near the view, and follows the page in view', async () => {
    const { viewer } = await openViewer()
    expect(await within(viewer).findByRole('group', { name: 'Page 1 of 40' })).toBeInTheDocument()
    expect(within(viewer).getAllByRole('group', { name: /^Page \d+ of 40$/ })).toHaveLength(40)
    expect(await within(viewer).findByText('1 / 40')).toBeInTheDocument()
    // Range loading: no auto-fetch, no stream; no scripting, XFA or WebAssembly.
    expect(pdf.options[0]).toMatchObject({
      disableAutoFetch: true,
      disableStream: true,
      enableXfa: false,
      useWasm: false,
    })

    scrollTo([1, 2, 3], { 1: 800, 2: 100 })
    await waitFor(() => {
      expect(drawn(viewer)).toEqual([1, 2, 3])
    })
    expect(new Set(pdf.got)).toEqual(new Set([1, 2, 3]))

    // Scrolled to page 12: the far pages let their canvases go.
    scrollTo([11, 12, 13], { 11: 120, 12: 700, 13: 80 })
    await waitFor(() => {
      expect(within(viewer).getByText('12 / 40')).toBeInTheDocument()
    })
    expect(drawn(viewer)).toEqual([11, 12, 13])
    expect(new Set(pdf.got)).toEqual(new Set([1, 2, 3, 11, 12, 13]))

    // However many pages are near (zoomed far out), at most eight canvases, around the page in view.
    scrollTo(
      Array.from({ length: 20 }, (_, i) => i + 3),
      { 12: 300 },
    )
    await waitFor(() => {
      expect(canvases(viewer)).toBe(8)
    })
    expect(drawn(viewer)).toEqual([8, 9, 10, 11, 12, 13, 14, 15])
  })

  it('moves by pages with the keys, says where on request, and zooms with the keys and the buttons', async () => {
    const { user, viewer } = await openViewer()
    const pages = within(viewer).getByRole('region', { name: 'Pages' })
    await within(viewer).findByRole('group', { name: 'Page 1 of 40' })
    // Focus starts on the pages.
    await waitFor(() => {
      expect(pages).toHaveFocus()
    })

    await user.keyboard('{PageDown}')
    expect(within(viewer).getByText('2 / 40')).toBeInTheDocument()
    expect(within(viewer).getByText('Page 2 of 40', { selector: '[aria-live]' })).toBeInTheDocument()
    await user.keyboard('{End}')
    expect(within(viewer).getByText('40 / 40')).toBeInTheDocument()
    await user.keyboard('{PageUp}')
    expect(within(viewer).getByText('39 / 40')).toBeInTheDocument()
    await user.keyboard('{Home}')
    expect(within(viewer).getByText('1 / 40')).toBeInTheDocument()

    // jsdom has no layout, so Fit width is 100 %: + is 110 %, − back, 0 fits.
    const first = within(viewer).getByRole('group', { name: 'Page 1 of 40' })
    expect(first).toHaveStyle({ width: '595px' })
    const fit = within(viewer).getByRole('button', { name: 'Fit width' })
    expect(fit).toHaveAttribute('aria-pressed', 'true')
    await user.keyboard('+')
    expect(first).toHaveStyle({ width: '654px' })
    expect(fit).toHaveAttribute('aria-pressed', 'false')
    await user.keyboard('-')
    expect(first).toHaveStyle({ width: '595px' })
    await user.keyboard('-')
    expect(first).toHaveStyle({ width: '535px' })
    await user.keyboard('0')
    expect(first).toHaveStyle({ width: '595px' })
    expect(fit).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(viewer).getByRole('button', { name: 'Zoom in' }))
    expect(first).toHaveStyle({ width: '654px' })
    await user.click(within(viewer).getByRole('button', { name: 'Zoom out' }))
    await user.click(within(viewer).getByRole('button', { name: 'Zoom out' }))
    expect(first).toHaveStyle({ width: '535px' })
    await user.click(fit)
    expect(first).toHaveStyle({ width: '595px' })
    // Down to 50 %, then Zoom out is unavailable.
    for (let i = 0; i < 6; i += 1) await user.keyboard('-')
    expect(first).toHaveStyle({ width: '297px' })
    expect(within(viewer).getByRole('button', { name: 'Zoom out' })).toBeDisabled()
  })

  it('has one way out, Back, which closes it with the focus back on the opener; Escape too; no download or print', async () => {
    const { user, opener, viewer } = await openViewer()
    await within(viewer).findByRole('group', { name: 'Page 1 of 40' })
    expect(within(viewer).queryByRole('button', { name: 'Close' })).toBeNull()
    expect(within(viewer).queryByRole('button', { name: /download|print/i })).toBeNull()
    expect(within(viewer).queryByRole('link')).toBeNull()
    await expectNoA11yViolations(document.body)

    await user.click(within(viewer).getByRole('button', { name: 'Back to the agenda' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(opener).toHaveFocus()

    await user.click(opener)
    await screen.findByRole('dialog', { name: 'Credit memo CR/2026/0142' })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(opener).toHaveFocus()
  })

  it('hides the zoom on phones, where the bar keeps Back, the title and "n / m"', async () => {
    media.phone = true
    const { viewer } = await openViewer()
    await within(viewer).findByText('1 / 40')
    expect(within(viewer).queryByRole('button', { name: 'Zoom in' })).toBeNull()
    expect(within(viewer).getByRole('button', { name: 'Back to the agenda' })).toBeInTheDocument()
  })

  it.each([
    [403, 'That paper is not on this agenda, or it is not shown to you.', false],
    [404, 'That paper is not on this agenda, or it is not shown to you.', false],
    [409, 'This paper is still being prepared. Try again in a few minutes.', true],
    [500, 'The paper could not be shown. Try again, or ask the secretary.', true],
  ])('says a paper refused with %i in words', async (status, words, again) => {
    pdf.status = status
    const { user, viewer } = await openViewer()
    expect(await within(viewer).findByText(words)).toBeInTheDocument()
    expect(within(viewer).queryByText(/\/ 40/)).toBeNull()
    const tryAgain = within(viewer).queryByRole('button', { name: 'Try again' })
    expect(tryAgain !== null).toBe(again)
    if (tryAgain) {
      pdf.status = undefined
      await user.click(tryAgain)
      expect(await within(viewer).findByRole('group', { name: 'Page 1 of 40' })).toBeInTheDocument()
      expect(pdf.urls).toHaveLength(2)
    }
  })

  it('says a reader’s copy is being made, asks again after its Retry-After, and opens when it is ready', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    const answers: Opening[] = [
      { state: 'making', seconds: 5 },
      { state: 'making', seconds: 5 },
    ]
    const open = vi.fn(() =>
      Promise.resolve(answers.shift() ?? { state: 'ready' as const, url: '/api/v1/meetings/m1/minutes/document' }),
    )
    const { viewer } = await openViewer(open, 'copy')
    expect(
      await within(viewer).findByText('The copy is being made. It opens by itself when it is ready.'),
    ).toBeInTheDocument()
    expect(within(viewer).getByRole('button', { name: 'Back to the minutes' })).toBeInTheDocument()
    expect(open).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(4_000))
    expect(open).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(open).toHaveBeenCalledTimes(2)
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(open).toHaveBeenCalledTimes(3)
    expect(await within(viewer).findByRole('group', { name: 'Page 1 of 40' })).toBeInTheDocument()
    expect(pdf.urls).toEqual(['/api/v1/meetings/m1/minutes/document'])
  })

  it('asks at most every 30 seconds, and stops asking when it closes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    const open = vi.fn(() => Promise.resolve<Opening>({ state: 'making', seconds: 600, record: true }))
    const { user, viewer } = await openViewer(open, 'record')
    expect(
      await within(viewer).findByText(
        'The approved minutes are being made into the record. They open by themselves when ready.',
      ),
    ).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(open).toHaveBeenCalledTimes(2)
    await user.click(within(viewer).getByRole('button', { name: 'Back to the minutes' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await act(() => vi.advanceTimersByTimeAsync(120_000))
    expect(open).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['copy', { state: 'notAvailable' }, 'This copy is not available to you.'],
    ['copy', { state: 'failed' }, 'The copy could not be shown. Try again later.'],
    [
      'record',
      { state: 'failed', reason: 'recordFailed' },
      'The record could not be made; the secretary has been told.',
    ],
    [
      'template',
      { state: 'failed', reason: 'templateProblems' },
      'Fix the template’s problems first: the preview needs a template memo can fill.',
    ],
    [
      'template',
      { state: 'failed', reason: 'tooMany' },
      'Too many previews in the last minute. Wait a moment, then try again.',
    ],
    ['template', { state: 'making', seconds: 5 }, 'The copy is being made. It opens by itself when it is ready.'],
  ] as [DocUse, Opening, string][])('says a %s’s state %j in its own words', async (use, opening, words) => {
    const { viewer } = await openViewer(() => Promise.resolve(opening), use)
    expect(await within(viewer).findByText(words)).toBeInTheDocument()
    // Try again for a failure without words of its own, or one that passes with time (a 429).
    expect(within(viewer).queryByRole('button', { name: 'Try again' }) !== null).toBe(
      opening.state === 'failed' && (!('reason' in opening) || opening.reason === 'tooMany'),
    )
    await expectNoA11yViolations(document.body)
  })

  it('names the template’s way back by the organisation’s committee', async () => {
    const { viewer } = await openViewer(ready, 'template')
    expect(within(viewer).getByRole('button', { name: 'Back to the committee type' })).toBeInTheDocument()
  })
})
