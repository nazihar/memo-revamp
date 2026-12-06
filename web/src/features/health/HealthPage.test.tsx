import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Health } from '@/api/generated/types.gen'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { API_ORIGIN, healthHandler, healthyResponse, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { HealthPage } from './HealthPage'

const allUp: Health = {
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

describe('HealthPage', () => {
  it('shows a loading state, then the banner and every service in words', async () => {
    server.use(healthHandler(allUp))
    const { container } = renderWithProviders(<HealthPage />)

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
    server.use(healthHandler({ ...healthyResponse, status: 'DEGRADED' }))
    const { container } = renderWithProviders(<HealthPage />)

    const banner = await screen.findByRole('status', { name: 'Overall' })
    expect(banner).toHaveTextContent('Some services are not working')
    expect(banner).toHaveTextContent('Not working: Malware scanner. You can keep working; see below what is affected.')

    const scanner = row('Malware scanner')
    expect(scanner).toHaveAttribute('data-status', 'DOWN')
    expect(scanner).toHaveTextContent('Not working')
    expect(scanner).toHaveTextContent('Files cannot be uploaded until it is back. Files already uploaded still open.')
    expect(row('Document server')).toHaveTextContent('Not set up on this server')
    expect(row('Document server')).toHaveTextContent('Documents cannot be opened or edited in the browser.')
    await expectNoA11yViolations(container)
  })

  it('renders the DOWN body that comes with a 503', async () => {
    server.use(
      healthHandler(
        {
          ...healthyResponse,
          status: 'DOWN',
          components: [
            { name: 'database', status: 'DOWN' },
            { name: 'objectStorage', status: 'DOWN' },
          ],
        },
        503,
      ),
    )
    renderWithProviders(<HealthPage />)

    const banner = await screen.findByRole('status', { name: 'Overall' })
    expect(banner).toHaveAttribute('data-status', 'DOWN')
    expect(banner).toHaveTextContent('The service is not working')
    expect(banner).toHaveTextContent('Not working: Database and Object storage. Try again in a few minutes.')
    expect(row('Database')).toHaveTextContent('Nothing can be opened or saved.')
  })

  it('checks again on request, and the time moves on', async () => {
    let answer: Health = healthyResponse
    server.use(http.get(`${API_ORIGIN}/api/v1/health`, () => HttpResponse.json<Health>(answer)))
    const user = userEvent.setup()
    const { container } = renderWithProviders(<HealthPage />)

    await screen.findByRole('status', { name: 'Overall' })
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-10-14T10:00:00Z')

    answer = { ...allUp, checkedAt: '2026-10-14T10:05:30Z' }
    await user.click(screen.getByRole('button', { name: 'Check again' }))

    expect(await screen.findByText('Everything is working')).toBeInTheDocument()
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-10-14T10:05:30Z')
  })

  it('shows an alert when the backend is unreachable, and Check again stays', async () => {
    server.use(http.get(`${API_ORIGIN}/api/v1/health`, () => HttpResponse.error()))
    renderWithProviders(<HealthPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent('The platform could not be reached.')
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Overall' })).not.toBeInTheDocument()
  })

  it('is fully translated in Arabic', async () => {
    // Its words are the status part (redesign E06 T1), which the shell's gate loads on /status.
    renderWithProviders(
      <CatalogueGate parts={['status']}>
        <HealthPage />
      </CatalogueGate>,
      { locale: 'ar' },
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'حالة المنصة' })).toBeInTheDocument()
    expect(await screen.findByText('قاعدة البيانات')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'تحقّق مجددًا' })).toBeInTheDocument()
  })

  it('shows unknown services from a newer backend by their name as sent, with their state', async () => {
    server.use(healthHandler({ ...healthyResponse, components: [{ name: 'futureThing', status: 'UP' }] }))
    renderWithProviders(<HealthPage />)
    expect(await screen.findByText('futureThing')).toBeInTheDocument()
    expect(within(row('futureThing')).getByText('Working')).toBeInTheDocument()
  })
})
