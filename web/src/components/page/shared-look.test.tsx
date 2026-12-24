// The shared look of the feature updates (step 1): leaving a page with changes, the empty boxes, the record's header and
// columns, the badges, the icon-only buttons' tooltips and the way English writes dates.
import { CSPProvider } from '@base-ui/react/csp-provider'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Trash2 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconTips } from '@/components/ui/icon-tips'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { DataTable } from './DataTable'
import { UnsavedChangesGuard } from './FormPage'
import { PageColumns } from './PageColumns'
import { Facts, RecordHeader } from './RecordHeader'
import { EmptyLine, EmptyState } from './States'

/** Two pages, the first with unsaved changes. */
function renderGuarded() {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/',
        component: () => (
          <>
            <h1>Form</h1>
            <UnsavedChangesGuard when />
          </>
        ),
      }),
      createRoute({ getParentRoute: () => root, path: '/other', component: () => <h1>Other page</h1> }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  renderWithProviders(
    <CSPProvider disableStyleElements>
      <RouterProvider router={router} />
    </CSPProvider>,
  )
  return () => {
    act(() => {
      router.history.push('/other')
    })
  }
}

describe('Leave without saving?', () => {
  it('Leave leaves the page', async () => {
    const user = userEvent.setup()
    const go = renderGuarded()
    await screen.findByRole('heading', { name: 'Form' })
    go()
    await screen.findByRole('alertdialog', { name: 'Leave without saving?' })
    await user.click(screen.getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Other page' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('Stay on this page and Escape stay, and the next try asks again', async () => {
    const user = userEvent.setup()
    const go = renderGuarded()
    await screen.findByRole('heading', { name: 'Form' })
    go()
    await screen.findByRole('alertdialog')
    await user.click(screen.getByRole('button', { name: 'Stay on this page' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    go()
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('heading', { name: 'Form' })).toBeInTheDocument()
    go()
    await screen.findByRole('alertdialog')
    await user.click(screen.getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Other page' })).toBeInTheDocument()
  })
})

describe('empty states', () => {
  it('an empty table is the empty box alone, named as the table, without column headings', async () => {
    const { container } = renderWithProviders(
      <DataTable
        caption="Substitutions"
        columns={[{ id: 'who', header: 'Who', cell: () => null }]}
        rows={[]}
        getRowId={() => ''}
        empty={<EmptyState title="No substitutions yet" description="They show here." action={<Button>Add</Button>} />}
      />,
    )
    const box = screen.getByRole('group', { name: 'Substitutions' })
    expect(box).toHaveTextContent('No substitutions yet')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText('Who')).not.toBeInTheDocument()
    const state = container.querySelector('[data-slot="empty-state"]')
    expect(state).toHaveClass('border', 'bg-card')
    expect(state).not.toHaveClass('border-dashed')
    expect(state?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await expectNoA11yViolations(container)
  })

  it('a small section says it in one grey line without an icon', () => {
    const { container } = renderWithProviders(<EmptyLine>No attachments.</EmptyLine>)
    expect(screen.getByText('No attachments.')).toHaveClass('text-muted-foreground')
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('a record’s page', () => {
  it('heads the page with its title, one status, the facts that exist and its actions', async () => {
    const { container } = renderWithProviders(
      <main>
        <RecordHeader
          title="Office memo"
          status={<Badge tone="ok">In use</Badge>}
          facts={['Key OFFICE', null, 'Version 3', '']}
          actions={<Button>Save</Button>}
        />
      </main>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Office memo' })).toBeInTheDocument()
    expect(screen.getByText('In use')).toBeInTheDocument()
    expect(screen.getByText('Key OFFICE').parentElement?.parentElement?.children).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('leaves the facts out when there are none', () => {
    const { container } = renderWithProviders(<Facts parts={[undefined, '']} />)
    expect(container.querySelector('p')).toBeNull()
  })

  it('puts the side column beside the main one, and takes the full width without it', () => {
    const { rerender } = renderWithProviders(
      <PageColumns aside={<p>Facts</p>} asideLabel="About this meeting">
        <p>Agenda</p>
      </PageColumns>,
    )
    expect(screen.getByRole('complementary', { name: 'About this meeting' })).toHaveTextContent('Facts')
    rerender(<PageColumns>Agenda</PageColumns>)
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })
})

describe('badges', () => {
  it('are pale with an icon for a status; Now alone is solid', () => {
    renderWithProviders(
      <>
        <Badge tone="overdue">Overdue</Badge>
        <Badge tone="now">Now</Badge>
      </>,
    )
    const badge = (text: string) => screen.getByText(text).closest('[data-slot="badge"]') ?? screen.getByText(text)
    expect(badge('Overdue').className).toContain('bg-status-danger-bg')
    expect(badge('Overdue').querySelector('svg')).not.toBeNull()
    expect(badge('Now').className).toContain('bg-foreground')
  })
})

describe('icon-only buttons', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('show their name when pointed at, and Escape closes it', async () => {
    renderWithProviders(
      <CSPProvider disableStyleElements>
        <Button variant="ghost" size="icon" aria-label="Remove paper">
          <Trash2 aria-hidden="true" />
        </Button>
        <Button variant="outline">Cancel</Button>
        <IconTips />
      </CSPProvider>,
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).not.toHaveAttribute('data-icon-tip')
    fireEvent.pointerOver(screen.getByRole('button', { name: 'Remove paper' }), { pointerType: 'mouse' })
    const tip = await screen.findByText('Remove paper')
    expect(tip.closest('[data-icon-tip-popup]')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByText('Remove paper')).not.toBeInTheDocument()
    })
  })
})

describe('dates in English', () => {
  function When() {
    const intl = useIntl()
    return (
      <>
        <p>{intl.formatDate('2026-09-23T14:05:00Z', { dateStyle: 'medium', timeZone: 'UTC' })}</p>
        <p>{intl.formatDate('2026-12-23T14:05:00Z', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })}</p>
        <p>{intl.formatNumber(1234567.5, { minimumFractionDigits: 2 })}</p>
      </>
    )
  }
  it('are day first with a three-letter month', () => {
    renderWithProviders(<When />)
    expect(screen.getByText('23 Sep 2026')).toBeInTheDocument()
    expect(screen.getByText(/^23 Dec 2026, 2:05\sPM$/)).toBeInTheDocument()
    expect(screen.getByText('1,234,567.50')).toBeInTheDocument()
  })
})
