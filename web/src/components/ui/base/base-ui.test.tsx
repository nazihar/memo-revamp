import { CSPProvider } from '@base-ui/react/csp-provider'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from './combobox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

/** As in the app: Base UI under `CSPProvider disableStyleElements` (ADR-0071). */
function renderBase(ui: ReactElement) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>)
}

const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
]

describe('Base UI Select', () => {
  function renderSelect() {
    return renderBase(
      <Select items={PRIORITIES} defaultValue="normal">
        <SelectTrigger aria-label="Priority">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRIORITIES.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>,
    )
  }

  it('opens, arrow keys move, Enter chooses', async () => {
    const user = userEvent.setup()
    renderSelect()
    const trigger = screen.getByRole('combobox', { name: 'Priority' })
    expect(trigger).toHaveTextContent('Normal')
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    const listbox = await screen.findByRole('listbox')
    await waitFor(() => {
      expect(within(listbox).getByRole('option', { name: 'Normal' })).toHaveFocus()
    })
    await user.keyboard('{ArrowDown}')
    await waitFor(() => {
      expect(within(listbox).getByRole('option', { name: 'High' })).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveTextContent('High')
  })

  it('type-ahead moves to the matching option; Escape closes without choosing', async () => {
    const user = userEvent.setup()
    renderSelect()
    const trigger = screen.getByRole('combobox', { name: 'Priority' })
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    const listbox = await screen.findByRole('listbox')
    await user.keyboard('l')
    await waitFor(() => {
      expect(within(listbox).getByRole('option', { name: 'Low' })).toHaveFocus()
    })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveTextContent('Normal')
    expect(trigger).toHaveFocus()
  })
})

const UNITS = ['Credit Risk', 'Retail Credit', 'Treasury', 'Operations']

describe('Base UI Combobox (search field in the popup)', () => {
  function renderCombobox() {
    return renderBase(
      <Combobox items={UNITS} defaultValue={UNITS[0]}>
        <ComboboxTrigger aria-label="Unit" render={<Button />}>
          <ComboboxValue />
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput showTrigger={false} aria-label="Search units" />
          <ComboboxList>
            {(unit: string) => (
              <ComboboxItem key={unit} value={unit}>
                {unit}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    )
  }

  it('opens, typing filters, arrow keys move, Enter chooses', async () => {
    const user = userEvent.setup()
    renderCombobox()
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    await user.click(trigger)
    const search = await screen.findByRole('combobox', { name: 'Search units' })
    await waitFor(() => {
      expect(search).toHaveFocus()
    })
    await user.type(search, 'cre')
    const listbox = screen.getByRole('listbox')
    await waitFor(() => {
      expect(
        within(listbox)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Credit Risk', 'Retail Credit'])
    })
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveTextContent('Retail Credit')
  })

  it('Escape closes without choosing and focus goes back to the trigger', async () => {
    const user = userEvent.setup()
    renderCombobox()
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    await user.click(trigger)
    await screen.findByRole('listbox')
    await user.keyboard('{ArrowDown}{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveTextContent('Credit Risk')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })
})
