import { CSPProvider } from '@base-ui/react/csp-provider'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { Button } from './button'
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxSelect,
  ComboboxTrigger,
  ComboboxValue,
  type ComboboxOption,
} from './combobox'
import { DatePicker } from './date-picker'
import { Field } from './field'
import { InputOTP } from './input-otp'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SimpleSelect } from './select'

/** As in the app: Base UI under `CSPProvider disableStyleElements` (ADR-0071). */
function renderKit(ui: ReactElement, options: { locale?: 'en' | 'ar' } = {}) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>, options)
}

const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
]

describe('Select (Base UI)', () => {
  function renderParts() {
    return renderKit(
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
    renderParts()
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
    renderParts()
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

  it('SimpleSelect: a Field labels it and describes it, and the choice comes back as the value', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    function Form() {
      const [value, setValue] = useState<string | null>(null)
      return (
        <Field label="Priority" hint="How soon it is needed." error="Required.">
          {(p) => (
            <SimpleSelect
              {...p}
              value={value}
              onValueChange={(v) => {
                setValue(v)
                onValueChange(v)
              }}
              options={PRIORITIES}
              placeholder="Choose a priority"
            />
          )}
        </Field>
      )
    }
    const { container } = renderKit(<Form />)
    const trigger = screen.getByRole('combobox', { name: 'Priority' })
    expect(trigger).toHaveTextContent('Choose a priority')
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveAccessibleDescription('How soon it is needed. Required.')
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: 'High' }))
    expect(onValueChange).toHaveBeenCalledWith('high')
    await waitFor(() => {
      expect(trigger).toHaveTextContent('High')
    })
    await expectNoA11yViolations(container)
  })
})

describe('SimpleSelect with an "All" option', () => {
  it('shows and gives back the empty value like any other', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    function Filter() {
      const [value, setValue] = useState('')
      return (
        <SimpleSelect
          aria-label="Status"
          value={value}
          onValueChange={(v) => {
            setValue(v)
            onValueChange(v)
          }}
          options={[{ value: '', label: 'All' }, ...PRIORITIES]}
        />
      )
    }
    renderKit(<Filter />)
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    expect(trigger).toHaveTextContent('All')
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: 'Low' }))
    await waitFor(() => {
      expect(trigger).toHaveTextContent('Low')
    })
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: 'All' }))
    expect(onValueChange).toHaveBeenLastCalledWith('')
    await waitFor(() => {
      expect(trigger).toHaveTextContent('All')
    })
  })
})

const UNITS = ['Credit Risk', 'Retail Credit', 'Treasury', 'Operations']
const UNIT_OPTIONS: ComboboxOption[] = UNITS.map((u) => ({ value: u.toLowerCase(), label: u }))

describe('Combobox (search field in the popup)', () => {
  it('parts: opens, typing filters, arrow keys move, Enter chooses', async () => {
    const user = userEvent.setup()
    renderKit(
      <Combobox items={UNITS} defaultValue={UNITS[0]}>
        <ComboboxTrigger aria-label="Unit" render={<Button />}>
          <ComboboxValue />
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput aria-label="Search units" />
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

  function renderSelect(onValueChange = vi.fn()) {
    function Form() {
      const [value, setValue] = useState<string | null>('credit risk')
      return (
        <>
          <Field label="Unit" hint="Where the memo starts.">
            {(p) => (
              <ComboboxSelect
                {...p}
                value={value}
                onValueChange={(v, option) => {
                  setValue(v)
                  onValueChange(v, option)
                }}
                options={UNIT_OPTIONS}
                searchLabel="Search units"
                emptyText="No units found."
                clearable
              />
            )}
          </Field>
          <button type="button">After</button>
        </>
      )
    }
    return renderKit(<Form />)
  }

  it('ComboboxSelect: the label names the trigger, typing filters, Enter chooses and focus goes back', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    const { container } = renderSelect(onValueChange)
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    expect(trigger).toHaveTextContent('Credit Risk')
    expect(trigger).toHaveAccessibleDescription('Where the memo starts.')
    trigger.focus()
    await user.keyboard('{Enter}')
    const search = await screen.findByRole('combobox', { name: 'Search units' })
    await waitFor(() => {
      expect(search).toHaveFocus()
    })
    expect(search).toHaveAttribute('placeholder', 'Search units')
    await expectNoA11yViolations(container)
    await user.keyboard('tre')
    await waitFor(() => {
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Treasury'])
    })
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(onValueChange).toHaveBeenLastCalledWith('treasury', { value: 'treasury', label: 'Treasury' })
    expect(trigger).toHaveTextContent('Treasury')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })

  it('ComboboxSelect: says when nothing matches; Escape closes without choosing; Clear in the popup empties it', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    renderSelect(onValueChange)
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    await user.click(trigger)
    const search = await screen.findByRole('combobox', { name: 'Search units' })
    await user.type(search, 'zzz')
    expect(await screen.findByText('No units found.')).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: 'Search units' })).not.toBeInTheDocument()
    })
    expect(onValueChange).not.toHaveBeenCalled()
    expect(trigger).toHaveTextContent('Credit Risk')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
    // Clear is in the popup while something is chosen.
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Clear Credit Risk' }))
    expect(onValueChange).toHaveBeenLastCalledWith(null, null)
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveTextContent('')
    await user.click(trigger)
    await screen.findByRole('listbox')
    expect(screen.queryByRole('button', { name: /^Clear/ })).not.toBeInTheDocument()
  })

  it('renders no untranslatable "Dismiss" button and does not hide the page while open', async () => {
    const user = userEvent.setup()
    renderSelect()
    const trigger = screen.getByRole('combobox', { name: 'Unit' })
    await user.click(trigger)
    await screen.findByRole('listbox')
    expect(document.querySelector('[aria-label="Dismiss"]')).toBeNull()
    expect(screen.getByRole('button', { name: 'After' }).closest('[aria-hidden="true"]')).toBeNull()
  })
})

describe('InputOTP (Base UI OTP field)', () => {
  function Code({ onComplete }: { onComplete?: (v: string) => void }) {
    const [value, setValue] = useState('')
    return (
      <>
        <Field label="Code" error={value === '000000' ? 'That code is not valid.' : undefined}>
          {(p) => <InputOTP {...p} value={value} onValueChange={setValue} onComplete={onComplete} />}
        </Field>
        <output data-testid="value">{value}</output>
      </>
    )
  }

  it('is six boxes in two groups of three; the label names the first, which takes autofill', async () => {
    const { container } = renderKit(<Code />)
    const first = screen.getByLabelText('Code')
    expect(first).toBe(screen.getByRole('textbox', { name: 'Code' }))
    expect(first).toHaveAttribute('autocomplete', 'one-time-code')
    expect(first).toHaveAttribute('inputmode', 'numeric')
    expect(first).toHaveAttribute('maxlength', '6')
    const boxes = container.querySelectorAll('[data-slot="input-otp-slot"]')
    expect(boxes).toHaveLength(6)
    expect(container.querySelectorAll('[data-slot="input-otp-group"]')).toHaveLength(2)
    expect(screen.getByRole('textbox', { name: 'Character 6 of 6' })).toBe(boxes[5])
    for (const box of [...boxes].slice(1)) expect(box).toHaveAttribute('autocomplete', 'off')
    await expectNoA11yViolations(container)
  })

  it('a paste fills every box and gives the code', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderKit(<Code onComplete={onComplete} />)
    await user.click(screen.getByLabelText('Code'))
    await user.paste('123 456')
    expect(screen.getByTestId('value')).toHaveTextContent('123456')
    expect(screen.getByLabelText('Code')).toHaveValue('1')
    expect(screen.getByRole('textbox', { name: 'Character 6 of 6' })).toHaveValue('6')
    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith('123456')
    })
  })

  it('autofill (the whole code into the first box) fills every box; typing moves on box by box', async () => {
    const user = userEvent.setup()
    renderKit(<Code />)
    const first = screen.getByLabelText('Code')
    fireEvent.change(first, { target: { value: '654321' } })
    expect(screen.getByTestId('value')).toHaveTextContent('654321')
    expect(screen.getByRole('textbox', { name: 'Character 6 of 6' })).toHaveValue('1')
    // Typing replaces from the box with focus onwards.
    await user.click(first)
    await user.keyboard('987')
    await waitFor(() => {
      expect(screen.getByTestId('value')).toHaveTextContent('987321')
    })
  })

  it('is one Tab stop, and the field error describes the first box', async () => {
    const user = userEvent.setup()
    renderKit(
      <>
        <button type="button">Before</button>
        <Code />
        <button type="button">After</button>
      </>,
    )
    await user.click(screen.getByRole('button', { name: 'Before' }))
    await user.tab()
    expect(screen.getByLabelText('Code')).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
    act(() => {
      fireEvent.change(screen.getByLabelText('Code'), { target: { value: '000000' } })
    })
    expect(screen.getByLabelText('Code')).toHaveAccessibleDescription('That code is not valid.')
    expect(screen.getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true')
  })

  it('keeps the boxes left to right on a right-to-left page', () => {
    const { container } = renderKit(<Code />, { locale: 'ar' })
    expect(container.querySelector('[data-slot="input-otp"]')).toHaveAttribute('dir', 'ltr')
  })
})

describe('DatePicker', () => {
  function Dated({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial)
    return (
      <>
        <Field label="Due date">{(p) => <DatePicker {...p} value={value} onChange={setValue} />}</Field>
        <output data-testid="value">{value}</output>
        <button type="button">After</button>
      </>
    )
  }

  it('shows an ISO value day, month, year', () => {
    renderKit(<Dated initial="2026-11-28" />)
    expect(screen.getByRole('textbox', { name: 'Due date' })).toHaveValue('28 Nov 2026')
  })

  it.each([
    ['28/11/2026', '2026-11-28'],
    ['1.2.2027', '2027-02-01'],
    ['2026-11-28', '2026-11-28'],
    ['28 November 2026', '2026-11-28'],
  ])('takes a typed date (%s) as ISO when the field is left', async (typed, iso) => {
    const user = userEvent.setup()
    renderKit(<Dated />)
    const field = screen.getByRole('textbox', { name: 'Due date' })
    await user.type(field, typed)
    await user.tab()
    expect(screen.getByTestId('value')).toHaveTextContent(iso)
    expect(field).toHaveValue(
      new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)),
    )
  })

  it('gives a whole typed day at once, so Enter sends it with the form and a next field does not lose it (E02 T6c)', async () => {
    const user = userEvent.setup()
    const sent = vi.fn()
    function Meeting() {
      const [form, setForm] = useState({ date: '', from: '' })
      return (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            sent(form)
          }}
        >
          <Field label="Date">
            {(p) => (
              <DatePicker
                {...p}
                value={form.date}
                onChange={(date) => {
                  setForm({ ...form, date })
                }}
              />
            )}
          </Field>
          <label>
            From
            <input
              value={form.from}
              onChange={(e) => {
                setForm({ ...form, from: e.target.value })
              }}
            />
          </label>
          <button type="submit">Schedule</button>
        </form>
      )
    }
    renderKit(<Meeting />)
    const date = screen.getByRole('textbox', { name: 'Date' })
    await user.type(date, '2026-12-27')
    // The next field changes in the same moment as the date field is left (Playwright's fill does this).
    act(() => {
      fireEvent.blur(date)
      fireEvent.change(screen.getByRole('textbox', { name: 'From' }), { target: { value: '14:00' } })
    })
    await user.click(screen.getByRole('textbox', { name: 'From' }))
    await user.keyboard('{Enter}')
    expect(sent).toHaveBeenLastCalledWith({ date: '2026-12-27', from: '14:00' })
    expect(date).toHaveValue('27 Dec 2026')
  })

  it('keeps text that is not a date, gives no value and says so under the field', async () => {
    const user = userEvent.setup()
    renderKit(<Dated initial="2026-11-28" />)
    const field = screen.getByRole('textbox', { name: 'Due date' })
    await user.clear(field)
    await user.type(field, '31/02/2026{Enter}')
    expect(screen.getByTestId('value')).toBeEmptyDOMElement()
    expect(field).toHaveValue('31/02/2026')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription(/^Not a date/)
  })

  it('opens the calendar from its button; the arrow keys move and Enter chooses; focus goes back', async () => {
    const user = userEvent.setup()
    renderKit(<Dated initial="2026-11-28" />)
    const button = screen.getByRole('button', { name: 'Choose a date' })
    await user.click(button)
    // The calendar loads on first open.
    const grid = await screen.findByRole('grid', {}, { timeout: 5000 })
    await waitFor(() => {
      expect(within(grid).getByRole('button', { name: /Saturday, 28 November 2026/ })).toHaveFocus()
    })
    await user.keyboard('{ArrowRight}{ArrowDown}')
    await waitFor(() => {
      expect(within(grid).getByRole('button', { name: /Sunday, 6 December 2026/ })).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(screen.queryByRole('grid')).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('value')).toHaveTextContent('2026-12-06')
    expect(screen.getByRole('textbox', { name: 'Due date' })).toHaveValue('6 Dec 2026')
    await waitFor(() => {
      expect(button).toHaveFocus()
    })
  })
})
