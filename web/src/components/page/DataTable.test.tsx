import type { RowSelectionState, SortingState } from '@tanstack/react-table'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPlatformTenantsInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PlatformTenant, PlatformTenantPage } from '@/api/generated/types.gen'
import { PHONE_QUERY } from '@/lib/use-media-query'
import { API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { DataTable } from './DataTable'
import type { DataTableColumn } from './data-table-features'
import { useShowMore } from './use-show-more'

interface Row {
  id: string
  name: string
  role: string
  status: string
}

const rows: Row[] = [
  { id: '1', name: 'Amina', role: 'Admin', status: 'Active' },
  { id: '2', name: 'Daniel', role: 'User', status: 'Locked' },
]
const columns: DataTableColumn<Row>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name', phone: 'title' },
  { id: 'role', accessorKey: 'role', header: 'Role', enableSorting: false, phone: 'meta' },
  { id: 'status', accessorKey: 'status', header: 'Status', enableSorting: false, phone: 'badge' },
]

/** Below 640 px, as a 390 px phone: `matchMedia` answers the phone query. */
function asPhone() {
  const real = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const result = real(query)
    if (query === PHONE_QUERY) Object.defineProperty(result, 'matches', { value: true })
    return result
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

function SortableHarness({ onSort }: { onSort: (s: SortingState) => void }) {
  const [sorting, setSorting] = useState<SortingState>([])
  return (
    <DataTable
      caption="Users"
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      rowLabel={(r) => r.name}
      sorting={sorting}
      onSortingChange={(s) => {
        setSorting(s)
        onSort(s)
      }}
    />
  )
}

describe('DataTable', () => {
  it('renders rows, announces sorting with aria-sort and reports the sort to the caller', async () => {
    const user = userEvent.setup()
    const onSort = vi.fn()
    const { container } = renderWithProviders(<SortableHarness onSort={onSort} />)
    const table = screen.getByRole('table', { name: 'Users' })
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    const nameHeader = within(table).getByRole('columnheader', { name: /Name/ })
    expect(nameHeader).toHaveAttribute('aria-sort', 'none')
    expect(within(table).getByRole('columnheader', { name: 'Role' })).not.toHaveAttribute('aria-sort')

    await user.click(within(nameHeader).getByRole('button', { name: 'Sort by Name' }))
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'name', desc: false }])
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
    await user.click(within(nameHeader).getByRole('button', { name: 'Sort by Name' }))
    expect(nameHeader).toHaveAttribute('aria-sort', 'descending')
    await expectNoA11yViolations(container)
  })

  it('selects all rows with one accessible checkbox, and each row by its name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SortableHarness onSort={vi.fn()} />)
    await user.click(screen.getByRole('checkbox', { name: 'Select row Daniel' }))
    expect(screen.getByRole('checkbox', { name: 'Select row Daniel' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toHaveAttribute('aria-checked', 'mixed')
    await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
    expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('checkbox', { name: 'Select row Amina' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select row Daniel' })).toBeChecked()
  })

  it('has no page numbers, Previous or Next: one batch has no footer', () => {
    renderWithProviders(<SortableHarness onSort={vi.fn()} />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Previous|Next|Show more/ })).not.toBeInTheDocument()
  })

  it('shows skeleton rows while loading, then the empty and error states', () => {
    const loading = renderWithProviders(
      <DataTable caption="Users" columns={columns} rows={[]} getRowId={(r) => r.id} state="loading" />,
    )
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    const skeletonRows = loading.container.querySelectorAll('tbody[aria-hidden="true"] tr')
    expect(skeletonRows).toHaveLength(5)
    // At the real row height, one skeleton cell per column.
    expect(skeletonRows[0]).toHaveClass('h-12')
    expect(skeletonRows[0]?.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(columns.length)
    loading.unmount()

    const empty = renderWithProviders(
      <DataTable caption="Users" columns={columns} rows={[]} getRowId={(r) => r.id} empty={<p>nothing here</p>} />,
    )
    expect(screen.getByText('nothing here')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument()
    empty.unmount()

    renderWithProviders(
      <DataTable
        caption="Users"
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        state="error"
        error={{ title: 'Could not load', correlationId: 'abc-123' }}
      />,
    )
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not load')
    expect(alert).toHaveTextContent('Reference: abc-123')
  })
})

/** A list of [total] rows shown in batches of [batch], fetched after a moment; [fail] fails the first Show more. */
function ShowMoreHarness({
  total,
  batch,
  fail = false,
  note,
}: {
  total: number
  batch: number
  fail?: boolean
  note?: string
}) {
  const all = Array.from({ length: total }, (_, i) => ({
    id: String(i + 1),
    name: `Person ${String(i + 1)}`,
    role: 'User',
    status: 'Active',
  }))
  const [shown, setShown] = useState(batch)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <DataTable
      caption="People"
      columns={columns}
      rows={all.slice(0, shown)}
      getRowId={(r) => r.id}
      note={note}
      more={{
        hasMore: shown < total,
        loading,
        failed,
        onShowMore: () => {
          setLoading(true)
          setTimeout(() => {
            setLoading(false)
            if (fail && !failed) setFailed(true)
            else {
              setFailed(false)
              setShown(shown + batch)
            }
          }, 10)
        },
      }}
    />
  )
}

describe('Show more', () => {
  it('appends the next batch, moves focus to its first row and says how many came', async () => {
    const user = userEvent.setup()
    const { container } = renderWithProviders(<ShowMoreHarness total={5} batch={2} />)
    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    expect(screen.getByText('2 shown')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(5)
    })
    // The focus moves in an effect after the rows are drawn, which can run a moment later (E10 T1: flaky in CI).
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Person 3/ })).toHaveFocus()
    })
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('2 more shown')
    expect(screen.getByText('4 shown')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(within(table).getByRole('row', { name: /Person 5/ })).toHaveFocus()
    })
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('1 more shown')
    // The end of the list: the count stays, Show more goes.
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    expect(screen.getByText('5 shown')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('keeps the rows shown when the next batch fails, says so, and tries again', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ShowMoreHarness total={4} batch={2} fail />)
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The next rows could not be loaded.')
    expect(screen.getAllByRole('row')).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(screen.getByRole('row', { name: /Person 3/ })).toHaveFocus()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('puts the caller’s note on the footer’s left', () => {
    renderWithProviders(<ShowMoreHarness total={5} batch={2} note="Newest first" />)
    expect(screen.getByText('Newest first')).toBeInTheDocument()
    expect(screen.queryByText('2 shown')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument()
  })
})

const tenant = (n: number): PlatformTenant => ({
  id: `t${String(n)}`,
  name: `Organisation ${String(n)}`,
  slug: `org-${String(n)}`,
  status: 'ACTIVE',
  createdAt: '2026-11-01T10:00:00Z',
  version: 1,
})

/** 60 organisations served in batches of the requested `limit`, the cursor being the next index. */
function serveTenants(requests: URLSearchParams[]) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/platform/tenants`, ({ request }) => {
      const params = new URL(request.url).searchParams
      requests.push(params)
      const from = Number(params.get('cursor') ?? '0')
      const limit = Number(params.get('limit') ?? '50')
      const to = Math.min(60, from + limit)
      return HttpResponse.json<PlatformTenantPage>({
        items: Array.from({ length: to - from }, (_, i) => tenant(from + i + 1)),
        nextCursor: to < 60 ? String(to) : null,
      })
    }),
  )
}

function Tenants({ q }: { q?: string }) {
  const list = useShowMore(
    (limit) => listPlatformTenantsInfiniteOptions({ query: { limit, ...(q ? { q } : {}) } }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const tenantColumns: DataTableColumn<PlatformTenant>[] = [
    { id: 'name', header: 'Name', phone: 'title', cell: ({ row }) => row.original.name },
    { id: 'slug', header: 'Address', cell: ({ row }) => row.original.slug },
  ]
  return <DataTable caption="Organisations" columns={tenantColumns} getRowId={(r) => r.id} {...list.table} />
}

function FilteredTenants() {
  const [q, setQ] = useState<string>()
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQ('org')
        }}
      >
        Filter
      </button>
      <Tenants {...(q ? { q } : {})} />
    </>
  )
}

describe('useShowMore', () => {
  it('asks for 50 rows a batch on desktop and sends the cursor for the next one', async () => {
    const user = userEvent.setup()
    const requests: URLSearchParams[] = []
    serveTenants(requests)
    renderWithProviders(<Tenants />)
    const table = await screen.findByRole('table', { name: 'Organisations' })
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(51)
    })
    expect(requests[0]?.get('limit')).toBe('50')
    expect(requests[0]?.has('cursor')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(61)
    })
    expect(requests[1]?.get('cursor')).toBe('50')
    expect(within(table).getByRole('row', { name: /Organisation 51/ })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    expect(screen.getByText('60 shown')).toBeInTheDocument()
  })

  it('asks for 25 rows a batch on a phone', async () => {
    asPhone()
    const requests: URLSearchParams[] = []
    serveTenants(requests)
    renderWithProviders(<Tenants />)
    const list = await screen.findByRole('list', { name: 'Organisations' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(25)
    expect(requests[0]?.get('limit')).toBe('25')
  })

  it('starts again from the first batch when the request changes (a filter)', async () => {
    const user = userEvent.setup()
    const requests: URLSearchParams[] = []
    serveTenants(requests)
    renderWithProviders(<FilteredTenants />)
    await user.click(await screen.findByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(screen.getAllByRole('row')).toHaveLength(61)
    })
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    await waitFor(() => {
      expect(screen.getAllByRole('row')).toHaveLength(51)
    })
    expect(requests.at(-1)?.get('q')).toBe('org')
    expect(requests.at(-1)?.has('cursor')).toBe(false)
  })
})

describe('Phone cards (below 640 px)', () => {
  it('shows a list, not a table: the title, then the meta line, the badge at the end', async () => {
    asPhone()
    const { container } = renderWithProviders(
      <DataTable caption="Users" columns={columns} rows={rows} getRowId={(r) => r.id} rowLabel={(r) => r.name} />,
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Users' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    const first = items[0]!
    expect(first.querySelector('[data-row-title]')).toHaveTextContent('Amina')
    expect(first.querySelector('[data-row-title]')).toHaveClass('line-clamp-2')
    expect(first).toHaveTextContent('Admin')
    expect(first.lastElementChild).toHaveTextContent('Active')
    // A long badge wraps below a title kept at least 6rem wide, not squeezing it at 320 px (E10 T2).
    expect(first).toHaveClass('flex-wrap')
    expect(first.querySelector('[data-phone-main]')).toHaveClass('min-w-0', 'flex-1', 'basis-16')
    expect(within(first).getByRole('checkbox', { name: 'Select row Amina' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('leaves out the columns hidden on phones; with no title column the first is the title', () => {
    asPhone()
    const plain: DataTableColumn<Row>[] = [
      { id: 'role', accessorKey: 'role', header: 'Role' },
      { id: 'name', accessorKey: 'name', header: 'Name' },
      { id: 'status', accessorKey: 'status', header: 'Status', phone: 'hidden' },
    ]
    renderWithProviders(<DataTable caption="Users" columns={plain} rows={rows} getRowId={(r) => r.id} />)
    const first = screen.getAllByRole('listitem')[0]!
    expect(first.querySelector('[data-row-title]')).toHaveTextContent('Admin')
    expect(first).toHaveTextContent('Amina')
    expect(first).not.toHaveTextContent('Active')
  })

  it('shows skeleton cards while loading', () => {
    asPhone()
    const { container } = renderWithProviders(
      <DataTable caption="Users" columns={columns} rows={[]} getRowId={(r) => r.id} state="loading" />,
    )
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(container.querySelectorAll('[aria-hidden="true"] > div')).toHaveLength(5)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})

describe('The whole row opens the item; checkboxes and ⋯ do not', () => {
  const opened = vi.fn()
  const menu = vi.fn()
  const linked: DataTableColumn<Row>[] = [
    {
      id: 'name',
      header: 'Name',
      phone: 'title',
      cell: ({ row }) => (
        <a
          href={`#${row.original.id}`}
          onClick={(e) => {
            e.preventDefault()
            opened(row.original.id)
          }}
        >
          {row.original.name}
        </a>
      ),
    },
    { id: 'role', accessorKey: 'role', header: 'Role' },
    {
      id: 'actions',
      header: 'Actions',
      phone: 'actions',
      cell: ({ row }) => (
        <button
          type="button"
          aria-label={`Actions for ${row.original.name}`}
          onClick={() => {
            menu(row.original.id)
          }}
        >
          ⋯
        </button>
      ),
    },
  ]

  for (const layout of ['desktop', 'phone'] as const) {
    it(`on ${layout}`, async () => {
      if (layout === 'phone') asPhone()
      opened.mockClear()
      menu.mockClear()
      const user = userEvent.setup()
      renderWithProviders(
        <DataTable caption="Users" columns={linked} rows={rows} getRowId={(r) => r.id} rowLabel={(r) => r.name} />,
      )
      // A click on the row's background (the role text) opens it through its own link.
      await user.click(screen.getByText('User'))
      expect(opened).toHaveBeenCalledExactlyOnceWith('2')

      await user.click(screen.getByRole('checkbox', { name: 'Select row Amina' }))
      expect(screen.getByRole('checkbox', { name: 'Select row Amina' })).toBeChecked()
      await user.click(screen.getByRole('button', { name: 'Actions for Amina' }))
      expect(menu).toHaveBeenCalledExactlyOnceWith('1')
      expect(opened).toHaveBeenCalledTimes(1)

      // The link itself opens once, not twice.
      await user.click(screen.getByRole('link', { name: 'Amina' }))
      expect(opened).toHaveBeenCalledTimes(2)
      expect(opened).toHaveBeenLastCalledWith('1')
    })
  }

  it('a row marked with data-row-open opens through that element', async () => {
    const user = userEvent.setup()
    const show = vi.fn()
    const marked: DataTableColumn<Row>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
      {
        id: 'open',
        header: 'Open',
        cell: ({ row }) => (
          <button
            type="button"
            data-row-open=""
            onClick={() => {
              show(row.original.id)
            }}
          >
            Open
          </button>
        ),
      },
    ]
    renderWithProviders(<DataTable caption="Users" columns={marked} rows={rows} getRowId={(r) => r.id} />)
    await user.click(screen.getByText('Daniel'))
    expect(show).toHaveBeenCalledExactlyOnceWith('2')
  })
})

describe('Tables and narrow screens (WCAG 1.4.10)', () => {
  it('a DataTable scrolls in its own positioned box, which holds its visually hidden caption and headers', () => {
    const hidden: DataTableColumn<Row>[] = [
      ...columns,
      { id: 'actions', header: () => <span className="sr-only">Actions</span>, cell: () => null },
    ]
    renderWithProviders(<DataTable caption="Users" columns={hidden} rows={rows} getRowId={(r) => r.id} />)
    const table = screen.getByRole('table', { name: 'Users' })
    const box = table.parentElement
    expect(box).toHaveAttribute('data-table-scroll')
    expect(box).toHaveClass('relative', 'overflow-x-auto')
    expect(within(table).getByText('Actions').closest('[data-table-scroll]')).toBe(box)
  })

  it('every table in the application sits in such a box', () => {
    // A table outside a positioned scroll box lets an `sr-only` header (absolutely positioned) be placed against the
    // page, past its edge at 320 px, and the page scrolls sideways (found on the meeting page, Phase 4 E05 T10).
    const sources = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/*.test.tsx'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const unboxed = Object.entries(sources)
      .filter(([, source]) => /<table\b/.test(source))
      .filter(([, source]) => !/<TableScroll\b/.test(source) && !source.includes("'relative overflow-x-auto'"))
      .map(([path]) => path)
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(unboxed).toEqual([])
  })
})

/** A selectable list with Select mode, its selection kept by the page as InboxList does. */
function SelectHarness({ total }: { total?: number }) {
  const [selection, setSelection] = useState<RowSelectionState>({})
  return (
    <DataTable
      caption="Users"
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      selectRowLabel={(r) => `Select ${r.name}`}
      selectAllLabel="Select all users"
      selectMode
      selection={selection}
      onSelectionChange={setSelection}
      note="Newest first"
      footer={{ total }}
      rowState={(r) => (r.status === 'Locked' ? 'muted' : undefined)}
    />
  )
}

describe('The list kit’s additions (redesign E04 T4)', () => {
  it('on a phone, Select shows the checkboxes and becomes Done; Done hides them and clears the selection', async () => {
    asPhone()
    const user = userEvent.setup()
    const { container } = renderWithProviders(<SelectHarness total={12} />)
    const list = screen.getByRole('list', { name: 'Users' })
    expect(within(list).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Select all users' })).not.toBeInTheDocument()
    const select = screen.getByRole('button', { name: 'Select' })
    expect(select).toHaveAttribute('aria-pressed', 'false')
    await expectNoA11yViolations(container)

    await user.click(select)
    const done = screen.getByRole('button', { name: 'Done' })
    expect(done).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(list).getByRole('checkbox', { name: 'Select Daniel' }))
    expect(within(list).getByRole('checkbox', { name: 'Select Daniel' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select all users' })).toHaveAttribute('aria-checked', 'mixed')
    expect(screen.getByText('1 of 12 selected')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(done)
    expect(within(list).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    expect(screen.getByText('Newest first')).toBeInTheDocument()
    // Selecting again starts from nothing.
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(within(list).getByRole('checkbox', { name: 'Select Daniel' })).not.toBeChecked()
  })

  it('on desktop the checkboxes are always there, with no Select button', () => {
    renderWithProviders(<SelectHarness total={12} />)
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select all users' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select Amina' })).toBeInTheDocument()
  })

  it('without Select mode a phone shows the checkboxes at once, as before', () => {
    asPhone()
    renderWithProviders(
      <DataTable caption="Users" columns={columns} rows={rows} getRowId={(r) => r.id} rowLabel={(r) => r.name} />,
    )
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select row Amina' })).toBeInTheDocument()
  })

  it('the footer says "{n} of {total} selected" while rows are selected, else the note', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SelectHarness total={12} />)
    expect(screen.getByText('Newest first')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Select Amina' }))
    expect(screen.getByText('1 of 12 selected')).toBeInTheDocument()
    expect(screen.queryByText('Newest first')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Select all users' }))
    expect(screen.getByText('2 of 12 selected')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Select all users' }))
    expect(screen.getByText('Newest first')).toBeInTheDocument()
  })

  it('without the server’s total, the selected count is of the rows shown; with no note the footer comes and goes', async () => {
    const user = userEvent.setup()
    const { container } = renderWithProviders(
      <DataTable
        caption="Users"
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        rowLabel={(r) => r.name}
        footer={{}}
      />,
    )
    expect(container.querySelector('.border-t')).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Select row Amina' }))
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument()
  })

  it('gives a row the background its state asks for, and a checked row the selected one', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SelectHarness />)
    const table = screen.getByRole('table', { name: 'Users' })
    const amina = within(table).getByRole('row', { name: /Amina/ })
    const daniel = within(table).getByRole('row', { name: /Daniel/ })
    expect(daniel).toHaveClass('bg-muted/50')
    expect(amina).not.toHaveClass('bg-muted/50')
    await user.click(within(amina).getByRole('checkbox', { name: 'Select Amina' }))
    expect(amina).toHaveAttribute('data-state', 'selected')
    expect(amina).toHaveClass('data-[state=selected]:bg-hover/60')

    const { container } = renderWithProviders(
      <DataTable
        caption="Pane"
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        rowState={(r) => (r.id === '2' ? 'selected' : undefined)}
      />,
    )
    const current = within(screen.getByRole('table', { name: 'Pane' })).getByRole('row', { name: /Daniel/ })
    expect(current).toHaveClass('bg-hover/60')
    await expectNoA11yViolations(container)
  })
})

describe('Phone lines (redesign E09 T1)', () => {
  interface Committee {
    id: string
    name: string
    code: string
    kind: string
    chair: string
    members: string
  }
  const committees: Committee[] = [
    { id: '1', name: 'Asset Liability Committee', code: 'ALCO', kind: 'Management', chair: 'Amina', members: '9' },
  ]
  const lined: DataTableColumn<Committee>[] = [
    { id: 'name', accessorKey: 'name', header: 'Name', phone: 'title' },
    { id: 'chair', accessorKey: 'chair', header: 'Chair', phone: { line: 2 } },
    { id: 'members', accessorKey: 'members', header: 'Members', phone: { line: 2 } },
    { id: 'code', accessorKey: 'code', header: 'Code', phone: { line: 1 } },
    // An empty value is left out of its line.
    { id: 'none', header: 'Note', phone: { line: 1 }, cell: () => null },
    { id: 'kind', accessorKey: 'kind', header: 'Type', phone: { line: 1 } },
  ]

  it('on a phone joins the columns of each line, the lines in the order of their numbers under the title', async () => {
    asPhone()
    const { container } = renderWithProviders(
      <DataTable caption="Committees" columns={lined} rows={committees} getRowId={(r) => r.id} />,
    )
    const card = within(screen.getByRole('list', { name: 'Committees' })).getByRole('listitem')
    expect(card.querySelector('[data-row-title]')).toHaveTextContent(/^Asset Liability Committee$/)
    const lines = [...card.querySelectorAll('[data-phone-line]')]
    expect(lines.map((l) => l.getAttribute('data-phone-line'))).toEqual(['1', '2'])
    expect([...lines[0]!.children].map((c) => c.textContent)).toEqual(['ALCO', '', 'Management'])
    expect([...lines[1]!.children].map((c) => c.textContent)).toEqual(['Amina', '9'])
    // The "·" goes between the values that are there (the empty one is hidden), as on the meta line.
    expect(lines[0]).toHaveClass(String.raw`[&>:not(:empty):has(~:not(:empty))]:after:content-['\00a0·']`)
    expect(lines[0]!.children[1]).toHaveClass('empty:hidden')
    await expectNoA11yViolations(container)
  })

  it('says a column’s name before a value that means nothing without it, and leaves both out when it is empty', () => {
    asPhone()
    const labelled: DataTableColumn<Committee>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', phone: 'title' },
      { id: 'members', accessorKey: 'members', header: 'Members', phoneLabel: true },
      { id: 'note', header: 'Note', cell: () => '', phoneLabel: true },
    ]
    renderWithProviders(<DataTable caption="Committees" columns={labelled} rows={committees} getRowId={(r) => r.id} />)
    const card = screen.getByRole('listitem')
    expect(card).toHaveTextContent('Members:9')
    expect(card).not.toHaveTextContent('Note')
  })

  it('leaves the desktop table as it was: one column each', () => {
    renderWithProviders(<DataTable caption="Committees" columns={lined} rows={committees} getRowId={(r) => r.id} />)
    const table = screen.getByRole('table', { name: 'Committees' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Name', 'Chair', 'Members', 'Code', 'Note', 'Type'])
    expect(table.querySelector('[data-phone-line]')).toBeNull()
    expect(table.querySelector('[data-row-title]')).toHaveTextContent('Asset Liability Committee')
  })

  it('with no title column, a line column is not taken for the title', () => {
    asPhone()
    const untitled: DataTableColumn<Committee>[] = [
      { id: 'code', accessorKey: 'code', header: 'Code', phone: { line: 1 } },
      { id: 'name', accessorKey: 'name', header: 'Name' },
    ]
    renderWithProviders(<DataTable caption="Committees" columns={untitled} rows={committees} getRowId={(r) => r.id} />)
    const card = screen.getByRole('listitem')
    expect(card.querySelector('[data-row-title]')).toHaveTextContent(/^Asset Liability Committee$/)
    expect(card.querySelector('[data-phone-line="1"]')).toHaveTextContent(/^ALCO$/)
  })
})
