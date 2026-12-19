// The kit's parts added or changed at the close of E02 (T7): the radio field, the time field, the room size, the
// Combobox's "All", ref and direction, the Select's icon, and the destructive button's hover.
import { CSPProvider } from '@base-ui/react/csp-provider'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, useState, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { Button } from './button'
import { ComboboxSelect } from './combobox'
import { Field } from './field'
import { required, useAppForm } from './form'
import { FormDialog } from './form-dialog'
import { RadioField } from './radio-field'
import { SimpleSelect } from './select'
import { parseTypedTime, TimeInput } from './time-input'

function renderKit(ui: ReactElement, options: { locale?: 'en' | 'ar' } = {}) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>, options)
}

const ATTEND = [
  { value: 'inPerson', label: 'In person' },
  { value: 'online', label: 'Online' },
  { value: 'apologies', label: 'Send apologies', detail: 'The secretary records them.' },
]

describe('RadioField', () => {
  it('is a group named by its label and described by its hint and error; arrows choose', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    function Attend() {
      const [value, setValue] = useState<string | null>('inPerson')
      return (
        <RadioField
          label="Will you attend?"
          hint="The secretary sees your answer."
          error="Choose one."
          value={value}
          onValueChange={(next) => {
            setValue(next)
            onValueChange(next)
          }}
          options={ATTEND}
        />
      )
    }
    const { container } = renderKit(<Attend />)
    const group = screen.getByRole('radiogroup', { name: 'Will you attend?' })
    expect(group).toHaveAccessibleDescription('The secretary sees your answer. Choose one.')
    const inPerson = screen.getByRole('radio', { name: 'In person' })
    expect(inPerson).toBeChecked()
    expect(inPerson).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('The secretary records them.')).toBeInTheDocument()
    inPerson.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('radio', { name: 'Online' })).toBeChecked()
    expect(onValueChange).toHaveBeenLastCalledWith('online')
    expect(container.querySelector('[data-slot="field"]')).toHaveAttribute('data-invalid')
    await expectNoA11yViolations(container)
  })

  it('takes aria-label when the dialog says the question; the room size is 16 px; boxed choices are bordered', () => {
    renderKit(
      <RadioField
        aria-label="How is it going?"
        size="room"
        look="boxed"
        value={null}
        onValueChange={() => undefined}
        options={ATTEND}
      />,
    )
    const group = screen.getByRole('radiogroup', { name: 'How is it going?' })
    const label = screen.getByText('Online').closest('label')
    expect(label).toHaveClass('text-base', 'border', 'rounded-md')
    expect(group.closest('[data-slot="field"]')).toHaveAttribute('data-size', 'room')
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
  })
})

describe('field.RadioField and field.TimeField in a kit form', () => {
  function Dialog({
    onSubmit,
    large,
  }: {
    onSubmit: (v: { how: string; at: string }) => Promise<void>
    large?: boolean
  }) {
    const form = useAppForm({ defaultValues: { how: '', at: '' } })
    return (
      <FormDialog
        form={form}
        title="Record"
        submitLabel="Save"
        onSubmit={onSubmit}
        onClose={() => undefined}
        large={large}
      >
        <form.AppField name="how" validators={{ onDynamic: required }}>
          {(field) => <field.RadioField label="How did they agree?" options={ATTEND} />}
        </form.AppField>
        <form.AppField name="at" validators={{ onDynamic: required }}>
          {(field) => <field.TimeField label="When was this item taken?" required />}
        </form.AppField>
      </FormDialog>
    )
  }

  it('says "Required." under each, focus goes to the group; the values come back', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve())
    renderKit(<Dialog onSubmit={onSubmit} />)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findAllByText('Required.')).toHaveLength(2)
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'In person' })).toHaveFocus()
    })
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: 'Online' }))
    await user.type(screen.getByRole('textbox', { name: 'When was this item taken?' }), '9.30')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ how: 'online', at: '09:30' })
    })
  })

  it('a large FormDialog makes its fields the room size', () => {
    renderKit(<Dialog onSubmit={() => Promise.resolve()} large />)
    const time = screen.getByRole('textbox', { name: 'When was this item taken?' })
    expect(time.closest('[data-slot="field"]')).toHaveAttribute('data-size', 'room')
    expect(screen.getByText('When was this item taken?')).toHaveClass('text-base')
    expect(screen.getByText('Online').closest('label')).toHaveClass('text-base')
  })
})

describe('TimeInput', () => {
  it('reads times as people type them', () => {
    expect(parseTypedTime('14:30')).toBe('14:30')
    expect(parseTypedTime('9:05')).toBe('09:05')
    expect(parseTypedTime('9.05')).toBe('09:05')
    expect(parseTypedTime('0930')).toBe('09:30')
    expect(parseTypedTime('930')).toBe('09:30')
    expect(parseTypedTime('9')).toBe('09:00')
    expect(parseTypedTime('2:30 pm')).toBe('14:30')
    expect(parseTypedTime('12 am')).toBe('00:00')
    expect(parseTypedTime('12:15 p.m.')).toBe('12:15')
    expect(parseTypedTime('١٤:٣٠')).toBe('14:30')
    expect(parseTypedTime('٢:٣٠ م')).toBe('14:30')
    expect(parseTypedTime('24:00')).toBeNull()
    expect(parseTypedTime('9:60')).toBeNull()
    expect(parseTypedTime('13 pm')).toBeNull()
    expect(parseTypedTime('noon')).toBeNull()
  })

  it('gives a whole time at once, shows it as HH:mm on blur, and says when the text is not a time', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    function Time() {
      const [value, setValue] = useState('')
      return (
        <Field label="Starts at" hint="On a 24-hour clock.">
          {(p) => (
            <TimeInput
              {...p}
              value={value}
              onChange={(next) => {
                setValue(next)
                onChange(next)
              }}
            />
          )}
        </Field>
      )
    }
    const { container } = renderKit(<Time />)
    const input = screen.getByRole('textbox', { name: 'Starts at' })
    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveAttribute('dir', 'ltr')
    await user.type(input, '930')
    expect(onChange).toHaveBeenLastCalledWith('09:30')
    await user.tab()
    expect(input).toHaveValue('09:30')
    await user.clear(input)
    await user.type(input, 'soon')
    await user.tab()
    expect(onChange).toHaveBeenLastCalledWith('')
    expect(input).toHaveValue('soon')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(
      'On a 24-hour clock. Not a time. Type it like 14:30, or choose it in the list.',
    )
    await expectNoA11yViolations(container)
  })

  it('opens a list of times on the nearest one; the keys move through it and Enter chooses', async () => {
    const user = userEvent.setup()
    function Time() {
      const [value, setValue] = useState('10:20')
      return <TimeInput aria-label="Starts at" value={value} onChange={setValue} />
    }
    renderKit(<Time />)
    await user.click(screen.getByRole('button', { name: 'Choose a time' }))
    const list = await screen.findByRole('listbox', { name: 'Times' })
    expect(list.children).toHaveLength(96)
    // 10:20 is nearest 10:15.
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '10:15' })).toHaveFocus()
    })
    await user.keyboard('{ArrowDown}{PageDown}{Enter}')
    expect(screen.getByRole('textbox', { name: 'Starts at' })).toHaveValue('11:30')
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
  })

  it('takes a new value from outside (a reset)', async () => {
    const user = userEvent.setup()
    function Reset() {
      const [value, setValue] = useState('10:00')
      return (
        <>
          <TimeInput aria-label="At" value={value} onChange={setValue} />
          <Button
            onClick={() => {
              setValue('11:15')
            }}
          >
            Reset
          </Button>
        </>
      )
    }
    renderKit(<Reset />)
    expect(screen.getByRole('textbox', { name: 'At' })).toHaveValue('10:00')
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByRole('textbox', { name: 'At' })).toHaveValue('11:15')
  })
})

describe('Field room size', () => {
  it('makes the label 16 px and the kit control 44 px with 16 px text', () => {
    renderKit(
      <Field label="Remark" size="room" hint="Short.">
        {(p) => (
          <SimpleSelect {...p} value={null} onValueChange={() => undefined} options={[{ value: 'a', label: 'A' }]} />
        )}
      </Field>,
    )
    const field = screen.getByText('Remark').closest('[data-slot="field"]')
    expect(field).toHaveAttribute('data-size', 'room')
    expect(field).toHaveClass('group/field')
    expect(screen.getByText('Remark')).toHaveClass('text-base')
    expect(screen.getByText('Short.')).toHaveClass('text-sm')
    expect(screen.getByRole('combobox', { name: 'Remark' }).className).toContain(
      'group-data-[size=room]/field:min-h-11',
    )
  })
})

describe('Select icon', () => {
  it('is an icon only, with no "▼" text in the trigger', () => {
    renderKit(
      <SimpleSelect
        aria-label="Status"
        value="a"
        onValueChange={() => undefined}
        options={[{ value: 'a', label: 'Open' }]}
      />,
    )
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    expect(trigger.textContent).toBe('Open')
    expect(trigger.querySelector('svg')).not.toBeNull()
  })
})

describe('ComboboxSelect', () => {
  const OPTIONS = [
    { value: '', label: 'All codes' },
    { value: 'E01', label: 'E01 (3)' },
    { value: 'W02', label: 'W02 (1)' },
  ]

  it('shows an "All" option with the value "" as chosen, takes a ref and sets the values\' direction', async () => {
    const user = userEvent.setup()
    const ref = createRef<HTMLButtonElement>()
    function Codes() {
      const [value, setValue] = useState<string | null>('')
      return (
        <ComboboxSelect
          ref={ref}
          aria-label="Code"
          dir="ltr"
          value={value}
          onValueChange={(next) => {
            setValue(next)
          }}
          options={OPTIONS}
          searchLabel="Search codes"
        />
      )
    }
    renderKit(<Codes />, { locale: 'ar' })
    const trigger = screen.getByRole('combobox', { name: 'Code' })
    expect(ref.current).toBe(trigger)
    expect(trigger).toHaveTextContent('All codes')
    expect(screen.getByText('All codes')).toHaveAttribute('dir', 'ltr')
    await user.click(trigger)
    expect(await screen.findByRole('combobox', { name: 'Search codes' })).toHaveAttribute('dir', 'ltr')
    await user.click(await screen.findByRole('option', { name: 'E01 (3)' }))
    await waitFor(() => {
      expect(trigger).toHaveTextContent('E01 (3)')
    })
  })

  it('field.ComboboxField keeps an "All" option with "" chosen', () => {
    function Filter() {
      const form = useAppForm({ defaultValues: { code: '' } })
      return (
        <form.AppField name="code">
          {(field) => <field.ComboboxField label="Code" options={OPTIONS} searchLabel="Search codes" />}
        </form.AppField>
      )
    }
    renderKit(<Filter />)
    expect(screen.getByRole('combobox', { name: 'Code' })).toHaveTextContent('All codes')
  })
})

describe('DataTable row headers', () => {
  it("a rowHeader column's cells name their rows", () => {
    const columns: DataTableColumn<{ id: string; name: string; status: string }>[] = [
      { id: 'name', header: 'Member', accessorKey: 'name', rowHeader: true, phone: 'title' },
      { id: 'status', header: 'Status', accessorKey: 'status' },
    ]
    renderKit(
      <DataTable
        caption="Attendance"
        columns={columns}
        rows={[{ id: '1', name: 'Farah Begum', status: 'Present' }]}
        getRowId={(r) => r.id}
      />,
    )
    const header = screen.getByRole('rowheader', { name: 'Farah Begum' })
    expect(header).toHaveAttribute('scope', 'row')
    expect(screen.getByRole('cell', { name: 'Present' })).toBeInTheDocument()
  })
})

describe('Destructive button', () => {
  it('darkens on hover (--destructive-hover, 6.5:1 under white) instead of lightening', () => {
    renderKit(<Button variant="destructive">Reject</Button>)
    const button = screen.getByRole('button', { name: 'Reject' })
    expect(button).toHaveClass('hover:bg-destructive-hover')
    expect(button.className).not.toContain('bg-destructive/90')
  })
})
