// The list kit (redesign E04 T4): FilterButton, SortButton and the dark BulkBar.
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
import { FilterButton } from './FilterButton'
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
    // Two values, then how many more.
    expect(screen.getByRole('button', { name: 'Unit: Credit Risk, Finance +2' })).toBeInTheDocument()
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
    expect(await screen.findByRole('button', { name: 'نوع المذكرة: أ وب +1' })).toBeInTheDocument()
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
