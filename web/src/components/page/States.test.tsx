import { act, screen, within } from '@testing-library/react'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { platformSessionHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MissingState,
  NoAccessState,
  NotFoundState,
  PageSkeleton,
  pageStateFor,
  SectionError,
} from './States'

/** Renders [ui] as a router's only page, so its links have a router. */
function renderInRouter(ui: ReactElement) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return renderWithProviders(<RouterProvider router={router} />)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('loading', () => {
  it('a list shows skeleton rows in a status named Loading, and "Still loading…" only after 10 seconds', () => {
    vi.useFakeTimers()
    const { container } = renderWithProviders(<LoadingState rows={3} rowHeight={40} />)
    const status = screen.getByRole('status', { name: 'Loading' })
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThanOrEqual(3)
    expect(status.querySelector('[aria-hidden="true"] > div')).toHaveStyle({ height: '40px' })
    act(() => {
      vi.advanceTimersByTime(9_999)
    })
    expect(screen.queryByText('Still loading…')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(within(status).getByText('Still loading…')).toBeInTheDocument()
  })

  it('a detail page shows its layout in grey, and says it is still loading after 10 seconds', () => {
    vi.useFakeTimers()
    renderWithProviders(<PageSkeleton />)
    const status = screen.getByRole('status', { name: 'Loading' })
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(within(status).getByText('Still loading…')).toBeInTheDocument()
  })
})

describe('empty', () => {
  it('says what will appear and offers the one action', async () => {
    const { container } = renderWithProviders(
      <EmptyState
        title="You have no drafts."
        description="Memos you start appear here."
        action={<a href="/x">New memo</a>}
      />,
    )
    expect(screen.getByText('You have no drafts.')).toBeInTheDocument()
    expect(screen.getByText('Memos you start appear here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New memo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('with filters on, offers Clear filters', async () => {
    const user = userEvent.setup()
    const clear = vi.fn()
    renderWithProviders(<EmptyState title="No task matches." onClearFilters={clear} />)
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(clear).toHaveBeenCalledOnce()
  })
})

describe('errors', () => {
  it('the page: a plain title, the reference and Try again', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    const { container } = renderWithProviders(<ErrorState correlationId="7f3a9c2e" onRetry={retry} />)
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('Something went wrong')).toBeInTheDocument()
    expect(within(alert).getByText('Reference: 7f3a9c2e')).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
    await expectNoA11yViolations(container)
  })

  it('one section: its sentence, that the rest is fine, the reference and Try again', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    renderWithProviders(
      <div>
        <p>The memo</p>
        <SectionError title="The note sheet could not be loaded." correlationId="7f3a9c2e" onRetry={retry} />
      </div>,
    )
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('The note sheet could not be loaded.')).toBeInTheDocument()
    expect(within(alert).getByText('The rest of the page is fine. Reference: 7f3a9c2e')).toBeInTheDocument()
    expect(screen.getByText('The memo')).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('given the failed read, both show the reference its problem carries (E10 T2)', () => {
    const failed = { status: 500, title: 'Internal Server Error', correlationId: '0b1c2d3e' }
    renderWithProviders(
      <div>
        <ErrorState error={failed} />
        <SectionError title="The approvals could not be loaded." error={failed} />
        <ErrorState error={new TypeError('Failed to fetch')} />
      </div>,
    )
    const [page, section, network] = screen.getAllByRole('alert')
    expect(within(page!).getByText('Reference: 0b1c2d3e')).toBeInTheDocument()
    expect(within(section!).getByText('The rest of the page is fine. Reference: 0b1c2d3e')).toBeInTheDocument()
    // A network failure has no reference to give.
    expect(within(network!).queryByText(/Reference/)).not.toBeInTheDocument()
  })
})

describe('missing, not found, no access', () => {
  it('a missing memo reads the same whether it does not exist or may not be seen', async () => {
    renderInRouter(<MissingState />)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This memo does not exist, or you cannot see it.' }),
    ).toBeInTheDocument()
    expect(screen.getByText('If someone sent you this link, ask them to share the memo with you.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Inbox' })).toHaveAttribute('href', '/inbox')
    expect(screen.getByRole('link', { name: 'Search memos' })).toHaveAttribute('href', '/search')
  })

  it('an unknown address and a page without access, each with Go to Home', async () => {
    const { unmount } = renderInRouter(<NotFoundState />)
    expect(await screen.findByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeInTheDocument()
    expect(screen.getByText('Check the address, or start again from Home.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/')
    unmount()

    renderInRouter(<NoAccessState />)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access to this page.' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'It needs a permission your roles do not give you. If you need it, ask an administrator of your organisation.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/')
  })
})

describe('pageStateFor', () => {
  it('maps 403 to no access and 404 to not found', async () => {
    const first = renderInRouter(pageStateFor({ status: 403, title: 'Forbidden' }))
    expect(await screen.findByRole('heading', { name: 'You do not have access to this page.' })).toBeInTheDocument()
    first.unmount()
    renderInRouter(pageStateFor({ status: 404, title: 'Not found' }))
    expect(await screen.findByRole('heading', { name: 'This page does not exist.' })).toBeInTheDocument()
  })

  it('for one object, 403 and 404 read the same', async () => {
    for (const status of [403, 404]) {
      const { unmount } = renderInRouter(pageStateFor({ status }, { missing: { title: 'This paper is not there.' } }))
      expect(await screen.findByRole('heading', { name: 'This paper is not there.' })).toBeInTheDocument()
      unmount()
    }
  })

  it('anything else is the error with its reference; a network failure has none', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    const first = renderWithProviders(pageStateFor({ status: 500, correlationId: 'abc-123' }, { onRetry: retry }))
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByText('Reference: abc-123')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
    first.unmount()

    renderWithProviders(pageStateFor(new TypeError('Failed to fetch'), { onRetry: retry }))
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.queryByText(/Reference/)).not.toBeInTheDocument()
  })
})

describe('an unknown address', () => {
  it('signed in: "This page does not exist." inside the shell, with Go to Home', async () => {
    server.use(sessionHandler(signedInSession()))
    const { container } = renderRoute('/no-such-page')
    expect(await screen.findByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('link', { name: 'Go to Home' }))
    await expectNoA11yViolations(container)
  })

  it('also deeper than a known page', async () => {
    server.use(sessionHandler(signedInSession()))
    renderRoute('/admin/no-such-page/at-all')
    expect(await screen.findByRole('heading', { name: 'This page does not exist.' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  })

  it('signed out: in the sign-in card, without the menu', async () => {
    renderRoute('/no-such-page')
    expect(await screen.findByRole('heading', { name: 'This page does not exist.' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toBeInTheDocument()
  })

  it('on the operator console: in its frame, back to Organisations', async () => {
    server.use(platformSessionHandler({ state: 'ANONYMOUS' }))
    renderRoute('/platform/no-such-page')
    expect(await screen.findByRole('heading', { name: 'This page does not exist.' })).toBeInTheDocument()
    expect(screen.getAllByText('Platform administration').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Go to Organisations' })).toHaveAttribute('href', '/platform')
  })

  it('in Arabic', async () => {
    server.use(sessionHandler(signedInSession()))
    renderRoute('/no-such-page', { locale: 'ar' })
    expect(await screen.findByRole('heading', { name: 'هذه الصفحة غير موجودة.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'الانتقال إلى الصفحة الرئيسية' })).toBeInTheDocument()
  })
})
