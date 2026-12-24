// The list kit (redesign E04 T4): FilterButton, SortButton, the dark BulkBar, and the toolbar parts of owner feedback
// 2026-12-19 (SearchField, FilterToggle, ListFilters' toggles, ListFooter, RowActions).
import { CSPProvider } from '@base-ui/react/csp-provider'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RadioField } from '@/components/ui/radio-field'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { PHONE_QUERY } from '@/lib/use-media-query'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { BulkBar, BulkBarAction } from './BulkBar'
import { SearchField } from '@/components/ui/search-field'
import { ListFilters } from '@/components/page/ListFilters'
import { FilterButton, FilterOptions, FilterToggle } from './FilterButton'
import { ListFooter } from './ListFooter'
import { RowActions } from './RowActions'
import { SortButton } from './SortButton'

function renderKit(ui: ReactElement, options: { locale?: 'en' | 'ar' } = {}) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>, options)
}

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

const DUE = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'soon', label: 'Due soon' },
  { value: 'later', label: 'Later' },
]

function DueFilter({ initial = null }: { initial?: string | null }) {
  const [due, setDue] = useState<string | null>(initial)
  return (
    <>
      <FilterButton
        label="Due"
        value={DUE.find((d) => d.value === due)?.label}
        onClear={() => {
          setDue(null)
        }}
      >
        {(close) => (
          <RadioField
            aria-label="Due"
            value={due}
            onValueChange={(next) => {
              setDue(next)
              close()
            }}
            options={DUE}
          />
        )}
      </FilterButton>
      <button type="button">After</button>
    </>
  )
}

describe('FilterButton', () => {
  it('names its filter, and once one is chosen the value: "Memo type: Credit proposal"', () => {
    renderKit(
      <>
        <FilterButton label="Status" onClear={vi.fn()}>
          <p>Picker</p>
        </FilterButton>
        <FilterButton label="Memo type" value={['Credit proposal']} onClear={vi.fn()}>
          <p>Picker</p>
        </FilterButton>
        <FilterButton label="Unit" value={['Credit Risk', 'Finance', 'Legal', 'Treasury']} onClear={vi.fn()}>
          <p>Picker</p>
        </FilterButton>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Status' })).toHaveClass('border-dashed')
    expect(screen.getByRole('button', { name: 'Memo type: Credit proposal' })).toBeInTheDocument()
    // Up to two values as chips; from three, one chip says how many. The name says them all.
    expect(screen.getByRole('button', { name: 'Memo type: Credit proposal' })).toHaveTextContent(
      'Memo typeCredit proposal',
    )
    const unit = screen.getByRole('button', { name: 'Unit: Credit Risk, Finance, Legal, Treasury' })
    expect(unit).toHaveTextContent('Unit4 selected')
    expect(unit).not.toHaveClass('border-dashed')
  })

  it('opens a popover named by the filter holding the picker; choosing closes it and focus goes back', async () => {
    const user = userEvent.setup()
    const { container } = renderKit(<DueFilter />)
    const button = screen.getByRole('button', { name: 'Due' })
    await user.click(button)
    const popover = await screen.findByRole('dialog', { name: 'Due' })
    await expectNoA11yViolations(container.ownerDocument.body)
    // No value yet, so nothing to clear.
    expect(within(popover).queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
    await user.click(within(popover).getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Due' })).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Due: Overdue' })).toHaveFocus()
  })

  it('has Clear at the foot while a value is chosen; Clear drops it and closes', async () => {
    const user = userEvent.setup()
    renderKit(<DueFilter initial="soon" />)
    await user.click(screen.getByRole('button', { name: 'Due: Due soon' }))
    const popover = await screen.findByRole('dialog', { name: 'Due' })
    await user.click(within(popover).getByRole('button', { name: 'Clear' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Due' })).toBeInTheDocument()
  })

  it('closes with Escape and gives focus back to its button', async () => {
    const user = userEvent.setup()
    renderKit(<DueFilter />)
    const button = screen.getByRole('button', { name: 'Due' })
    await user.click(button)
    await screen.findByRole('dialog', { name: 'Due' })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(button).toHaveFocus()
  })

  it('reads in Arabic', async () => {
    renderKit(
      <CatalogueGate parts={['listKit']}>
        <FilterButton label="نوع المذكرة" value={['أ', 'ب', 'ج']} onClear={vi.fn()}>
          <p>Picker</p>
        </FilterButton>
      </CatalogueGate>,
      { locale: 'ar' },
    )
    expect(await screen.findByRole('button', { name: 'نوع المذكرة: أ، وب، وج' })).toBeInTheDocument()
  })
})

describe('FilterOptions', () => {
  function Many({ count = 3, max }: { count?: number; max?: number }) {
    const [value, setValue] = useState<string[]>([])
    const options = Array.from({ length: count }, (_, i) => ({ value: `u${i}`, label: `Unit ${i + 1}`, count: i }))
    return <FilterOptions label="Unit" kind="many" options={options} value={value} onChange={setValue} max={max} />
  }

  it('ticks a choice by its whole row and says its count with it', async () => {
    const user = userEvent.setup()
    renderKit(<Many />)
    const group = screen.getByRole('group', { name: 'Unit' })
    await user.click(within(group).getByText('Unit 2'))
    expect(within(group).getByRole('checkbox', { name: 'Unit 2 (1)' })).toBeChecked()
  })

  it('stops at the most allowed', async () => {
    const user = userEvent.setup()
    renderKit(<Many max={1} />)
    await user.click(screen.getByRole('checkbox', { name: 'Unit 1 (0)' }))
    expect(screen.getByRole('checkbox', { name: 'Unit 2 (1)' })).toHaveAttribute('data-disabled')
  })

  it('finds a choice by its words from eight of them', async () => {
    const user = userEvent.setup()
    renderKit(
      <>
        <Many count={7} />
        <Many count={9} />
      </>,
    )
    const fields = screen.getAllByRole('searchbox', { name: 'Find a unit' })
    expect(fields).toHaveLength(1)
    await user.type(fields[0]!, 'Unit 9')
    const groups = screen.getAllByRole('group', { name: 'Unit' })
    expect(within(groups[1]!).getAllByRole('checkbox')).toHaveLength(1)
    await user.clear(fields[0]!)
    await user.type(fields[0]!, 'Treasury')
    expect(within(groups[1]!).getByText('Nothing matches.')).toBeInTheDocument()
  })
})

const ORDERS = [
  { value: 'due', label: 'Due first' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
] as const

function Sort({ onChange }: { onChange: (value: string) => void }) {
  const [sort, setSort] = useState<'due' | 'newest' | 'oldest'>('due')
  return (
    <SortButton
      value={sort}
      options={ORDERS}
      onValueChange={(next) => {
        setSort(next)
        onChange(next)
      }}
    />
  )
}

describe('SortButton', () => {
  it('names its order and opens radio items; choosing one closes the menu and reports it', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = renderKit(<Sort onChange={onChange} />)
    const button = screen.getByRole('button', { name: 'Sort: Due first' })
    expect(button).toHaveTextContent('Sort:Due first')
    await user.click(button)
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitemradio', { name: 'Due first' })).toHaveAttribute('aria-checked', 'true')
    // The menu is modal: the page behind it is hidden, so axe looks at the menu and, closed, at the page.
    await expectNoA11yViolations(menu)
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Newest first' }))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(onChange).toHaveBeenCalledWith('newest')
    expect(screen.getByRole('button', { name: 'Sort: Newest first' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('choosing the order already chosen reports nothing', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderKit(<Sort onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Sort: Due first' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Due first' }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('works on a phone: the button keeps its name, the menu its items', async () => {
    asPhone()
    const user = userEvent.setup()
    renderKit(<Sort onChange={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Sort: Due first' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Oldest first' })).toBeInTheDocument()
  })
})

function Bulk() {
  const [count, setCount] = useState(2)
  const [status, setStatus] = useState('')
  return (
    <BulkBar
      count={count}
      onClear={() => {
        setCount(0)
      }}
      status={status}
    >
      <BulkBarAction
        onClick={() => {
          setStatus('2 claimed')
          setCount(0)
        }}
      >
        Claim
      </BulkBarAction>
    </BulkBar>
  )
}

describe('BulkBar', () => {
  it('is a toolbar named Bulk actions with the count, the actions and Clear selection', async () => {
    const user = userEvent.setup()
    const { container } = renderKit(<Bulk />)
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(bar).toHaveTextContent('2 selected')
    expect(bar).toHaveClass('bg-primary', 'text-primary-foreground')
    expect(within(bar).getByRole('button', { name: 'Claim' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(bar).getByRole('button', { name: 'Clear selection' }))
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
  })

  it('says the outcome in a polite status that stays once the bar has gone', async () => {
    const user = userEvent.setup()
    renderKit(<Bulk />)
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).toBeEmptyDOMElement()
    await user.click(screen.getByRole('button', { name: 'Claim' }))
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2 claimed')
  })

  it('shows nothing but its status while nothing is selected', () => {
    renderKit(
      <BulkBar count={0} onClear={vi.fn()}>
        <BulkBarAction>Claim</BulkBarAction>
      </BulkBar>,
    )
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says the count in Arabic', async () => {
    renderKit(
      <CatalogueGate parts={['listKit']}>
        <BulkBar count={3} onClear={vi.fn()}>
          <BulkBarAction>استلام</BulkBarAction>
        </BulkBar>
      </CatalogueGate>,
      { locale: 'ar' },
    )
    expect(await screen.findByRole('toolbar', { name: 'إجراءات جماعية' })).toHaveTextContent('3 عناصر محددة')
  })
})

describe('the toolbar parts (owner feedback 2026-12-19)', () => {
  it('SearchField keeps the magnifier inside the field and passes its name on', () => {
    renderKit(<SearchField aria-label="Search committees" placeholder="Search name or code…" />)
    const field = screen.getByRole('searchbox', { name: 'Search committees' })
    expect(field).toHaveAttribute('placeholder', 'Search name or code…')
    expect(field.closest('[data-slot="search-field"]')?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('FilterToggle is dashed while off and pressed once on', async () => {
    const user = userEvent.setup()
    function Toggle() {
      const [on, setOn] = useState(false)
      return <FilterToggle label="Resolutions only" pressed={on} onPressedChange={setOn} />
    }
    renderKit(<Toggle />)
    const toggle = screen.getByRole('button', { name: 'Resolutions only' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle).toHaveClass('border-dashed')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(toggle).not.toHaveClass('border-dashed')
  })

  it('ListFilters puts toggles with the filters, Clear filters while one is on, and the sort at the end', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    function Bar() {
      const [on, setOn] = useState(false)
      return (
        <ListFilters
          label="Filter decisions"
          filters={[]}
          toggles={[{ id: 'r', label: 'Resolutions only', on, onChange: setOn }]}
          sort={<button type="button">Sort</button>}
          showLabel="Show"
          onClear={onClear}
        />
      )
    }
    renderKit(<Bar />)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Resolutions only' }))
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClear).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Sort' }).parentElement).toHaveClass('ms-auto')
  })

  it('ListFilters puts a toggle in the phone sheet as a checkbox', async () => {
    asPhone()
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderKit(
      <ListFilters
        label="Filter decisions"
        filters={[]}
        toggles={[{ id: 'r', label: 'Resolutions only', on: true, onChange }]}
        showLabel="Show"
        onClear={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Filters (1)' }))
    const box = await screen.findByRole('checkbox', { name: 'Resolutions only' })
    await user.click(box)
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('ListFooter says the count and shows more', async () => {
    const user = userEvent.setup()
    const more = vi.fn()
    renderKit(<ListFooter note="25 of 140 shown" hasMore onShowMore={more} />)
    expect(screen.getByText('25 of 140 shown')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(more).toHaveBeenCalledOnce()
  })

  it('ListFooter says when the next rows failed and offers Try again', () => {
    renderKit(<ListFooter note="25 of 140 shown" failed onShowMore={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The next rows could not be loaded.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('ListFooter has no button when there is no more', () => {
    renderKit(<ListFooter note="3 shown" onShowMore={vi.fn()} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('RowActions puts its content at the row’s end', () => {
    renderKit(
      <RowActions>
        <button type="button">Sign out</button>
      </RowActions>,
    )
    expect(screen.getByRole('button', { name: 'Sign out' }).parentElement).toHaveClass('justify-end')
  })
})
