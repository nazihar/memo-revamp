import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { PlatformHealth, PlatformSession } from '@/api/generated/types.gen'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { API_ORIGIN, platformHealthHandler, platformHealthResponse, platformSessionHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import { PlatformStatusPage } from './PlatformStatusPage'

const allUp: PlatformHealth = {
  status: 'UP',
  checkedAt: '2026-10-14T10:00:00Z',
  components: [
    { name: 'database', status: 'UP' },
    { name: 'objectStorage', status: 'UP' },
    { name: 'documentServer', status: 'UP' },
    { name: 'malwareScanner', status: 'UP' },
    { name: 'mail', status: 'DISABLED' },
  ],
}

/** The row of one service: the `dl`'s group whose term is [name]. */
function row(name: string): HTMLElement {
  const term = screen.getByText(name, { selector: 'dt' })
  const group = term.parentElement
  if (!group) throw new Error(`no row for ${name}`)
  return group
}

/** The operator console's Status page (ADR-0016 amendment 2026-12-12; the E06 T9 page, moved from the user app). */
describe('PlatformStatusPage', () => {
  it('shows a loading state, then the banner and every service in words', async () => {
    server.use(platformHealthHandler(allUp))
    const { container } = renderWithProviders(<PlatformStatusPage />)

    expect(screen.getByRole('status')).toHaveTextContent('Checking platform status')
    const banner = await screen.findByRole('status', { name: 'Overall' })
    expect(banner).toHaveTextContent('Everything is working')
    expect(banner).toHaveTextContent('Every service of the platform is up.')
    expect(screen.getByRole('heading', { level: 1, name: 'Platform status' })).toBeInTheDocument()
    expect(screen.getByText('Whether every part of the platform is working.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Services' })).toBeInTheDocument()
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Database',
      'Object storage',
      'Document server',
      'Malware scanner',
      'Mail',
    ])

    expect(row('Database')).toHaveTextContent('Memos, tasks and every record')
    expect(row('Database')).toHaveTextContent('Working')
    expect(row('Database')).not.toHaveTextContent('Nothing can be opened or saved.')
    // Not set up: the state in words (E06-D16) and what that means for mail.
    expect(row('Mail')).toHaveTextContent('Not set up on this server')
    expect(row('Mail')).toHaveTextContent('No email is sent; notifications show in memo only.')
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-10-14T10:00:00Z')
    await expectNoA11yViolations(container)
  })

  it('names the service that is down in the banner, and says on its row what stops', async () => {
    server.use(platformHealthHandler())
    const { container } = renderWithProviders(<PlatformStatusPage />)

    const banner = await screen.findByRole('status', { name: 'Overall' })
    expect(banner).toHaveTextContent('Some services are not working')
    expect(banner).toHaveTextContent('Not working: Malware scanner. Users cannot do everything; see below what stops.')
    // Operators read what users cannot do, never "You can keep working".
    expect(banner).not.toHaveTextContent('You can keep working')

    const scanner = row('Malware scanner')
    expect(scanner).toHaveAttribute('data-status', 'DOWN')
    expect(scanner).toHaveTextContent('Not working')
    expect(scanner).toHaveTextContent('Files cannot be uploaded until it is back. Files already uploaded still open.')
    expect(row('Document server')).toHaveTextContent('Not set up on this server')
    expect(row('Document server')).toHaveTextContent(
      'Documents cannot be opened or edited in the browser. Users can still download them.',
    )
    await expectNoA11yViolations(container)
  })

  it('renders the DOWN body that comes with a 503', async () => {
    server.use(
      platformHealthHandler(
        {
          ...platformHealthResponse,
          status: 'DOWN',
          components: [
            { name: 'database', status: 'DOWN' },
            { name: 'objectStorage', status: 'DOWN' },
          ],
        },
        503,
      ),
    )
    renderWithProviders(<PlatformStatusPage />)

    const banner = await screen.findByRole('status', { name: 'Overall' })
    expect(banner).toHaveAttribute('data-status', 'DOWN')
    expect(banner).toHaveTextContent('The service is not working')
    expect(banner).toHaveTextContent('Not working: Database and Object storage. Users cannot open or save anything.')
    expect(row('Database')).toHaveTextContent('Nothing can be opened or saved.')
  })

  it('checks again on request, and the time moves on', async () => {
    let answer: PlatformHealth = platformHealthResponse
    server.use(http.get(`${API_ORIGIN}/api/v1/platform/health`, () => HttpResponse.json<PlatformHealth>(answer)))
    const user = userEvent.setup()
    const { container } = renderWithProviders(<PlatformStatusPage />)

    await screen.findByRole('status', { name: 'Overall' })
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-10-14T10:00:00Z')

    answer = { ...allUp, checkedAt: '2026-10-14T10:05:30Z' }
    await user.click(screen.getByRole('button', { name: 'Check again' }))

    expect(await screen.findByText('Everything is working')).toBeInTheDocument()
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-10-14T10:05:30Z')
  })

  it('shows an alert when the backend is unreachable, and Check again stays', async () => {
    server.use(http.get(`${API_ORIGIN}/api/v1/platform/health`, () => HttpResponse.error()))
    renderWithProviders(<PlatformStatusPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('The platform could not be reached.')
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Overall' })).not.toBeInTheDocument()
  })

  it('is fully translated in Arabic', async () => {
    // Its words are in the console's part, which loads on every /platform page.
    renderWithProviders(
      <CatalogueGate parts={['platform']}>
        <PlatformStatusPage />
      </CatalogueGate>,
      { locale: 'ar' },
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'حالة المنصة' })).toBeInTheDocument()
    expect(await screen.findByText('قاعدة البيانات')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'تحقّق مجددًا' })).toBeInTheDocument()
  })

  it('shows unknown services from a newer backend by their name as sent, with their state', async () => {
    server.use(
      platformHealthHandler({ ...platformHealthResponse, components: [{ name: 'futureThing', status: 'UP' }] }),
    )
    renderWithProviders(<PlatformStatusPage />)
    expect(await screen.findByText('futureThing')).toBeInTheDocument()
    expect(within(row('futureThing')).getByText('Working')).toBeInTheDocument()
  })
})

/** The console's third section (ADR-0016 amendment 2026-12-12): Status in the bar and in the phone's ⋯ sheet. */
describe('/platform/status', () => {
  const operator: PlatformSession = {
    state: 'AUTHENTICATED',
    operator: { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' },
  }

  async function settled(router: ReturnType<typeof renderRoute>['router']) {
    await waitFor(() => {
      expect(router.state.status).toBe('idle')
      expect(router.state.isLoading).toBe(false)
    })
  }

  it('opens in the console with Status current in the bar, asking only the platform API', async () => {
    const asked: string[] = []
    server.events.on('request:start', ({ request }) => {
      asked.push(new URL(request.url).pathname)
    })
    server.use(platformSessionHandler(operator))
    const { container, router } = renderRoute('/platform/status')

    expect(await screen.findByRole('heading', { level: 1, name: 'Platform status' })).toBeInTheDocument()
    expect(await screen.findByRole('status', { name: 'Overall' })).toHaveTextContent('Not working: Malware scanner.')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Platform administration' })
    expect(within(nav).getByRole('link', { name: 'Status' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Organisations' })).not.toHaveAttribute('aria-current')
    expect(asked.filter((p) => p.startsWith('/api/') && !p.startsWith('/api/v1/platform/'))).toEqual([])
    await expectNoA11yViolations(container)
    await settled(router)
    server.events.removeAllListeners()
  })

  it('on a phone, Status is the third page in the ⋯ sheet', async () => {
    media.phone = true
    const user = userEvent.setup()
    server.use(platformSessionHandler(operator))
    const { router } = renderRoute('/platform/status')
    await screen.findByRole('status', { name: 'Overall' })

    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Pages, language and theme' }))
    const sheet = await screen.findByRole('dialog', { name: 'Pages, language and theme' })
    const names = within(sheet)
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(names.filter((n) => ['Organisations', 'Platform audit', 'Status, current'].includes(n))).toEqual([
      'Organisations',
      'Platform audit',
      'Status, current',
    ])
    await settled(router)
  })
})
