import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FormPage, FormGrid } from '@/components/page/FormPage'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import { between, required, useAppForm, type Refusal } from './form'
import { FormDialog } from './form-dialog'
import { Input } from './input'
import { ToastProvider } from './toast'

interface Unit {
  name: string
  code: string
}

/** A unit form in a FormDialog: two required fields, and the submit the test gives. */
function UnitDialog({
  onSubmit,
  onClose = () => undefined,
  saved,
  large,
  problemMessage,
}: {
  onSubmit: (value: Unit) => Promise<Refusal | undefined>
  onClose?: () => void
  saved?: string
  large?: boolean
  problemMessage?: (error: unknown) => Refusal
}) {
  const form = useAppForm({ defaultValues: { name: '', code: '' } })
  return (
    <FormDialog
      form={form}
      title="New unit"
      submitLabel="Save"
      onSubmit={onSubmit}
      onClose={onClose}
      {...{ saved, large, problemMessage }}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label="Name" required />}
      </form.AppField>
      <form.AppField name="code" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label="Code" required hint="Up to 30 characters." />}
      </form.AppField>
    </FormDialog>
  )
}

function renderDialog(ui: React.ReactElement) {
  return renderWithProviders(<ToastProvider>{ui}</ToastProvider>)
}

/** The error under a field: the part of its description that is not the hint. */
function messageOf(control: HTMLElement): string {
  return (control.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .filter((text) => text !== 'Up to 30 characters.')
    .join(' ')
}

describe('FormDialog (redesign E02 T4)', () => {
  it('asks before Escape loses what was entered; Keep editing keeps it, Close closes (item 16)', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderDialog(<UnitDialog onSubmit={() => Promise.resolve(undefined)} onClose={onClose} />)
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await user.type(name, 'Credit')
    await user.keyboard('{Escape}')
    let question = await screen.findByRole('alertdialog', { name: 'Close without saving?' })
    expect(question).toHaveTextContent('What you entered here will be lost.')
    await expectNoA11yViolations(document.body)
    await user.click(within(question).getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    expect(name).toHaveValue('Credit')
    expect(onClose).not.toHaveBeenCalled()

    name.focus()
    await user.keyboard('{Escape}')
    question = await screen.findByRole('alertdialog', { name: 'Close without saving?' })
    await user.click(within(question).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('closes on Escape without a question while nothing was entered, or once it is taken back', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderDialog(<UnitDialog onSubmit={() => Promise.resolve(undefined)} onClose={onClose} />)
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.type(name, 'C{Backspace}')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('shows "Required." under both missing fields, focuses the first and keeps the button enabled', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve(undefined))
    renderDialog(<UnitDialog onSubmit={onSubmit} />)
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    const save = within(dialog).getByRole('button', { name: 'Save' })
    await user.click(save)

    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    const code = within(dialog).getByRole('textbox', { name: 'Code' })
    await waitFor(() => {
      expect(name).toHaveFocus()
    })
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(code).toHaveAttribute('aria-invalid', 'true')
    expect(messageOf(name)).toBe('Required.')
    expect(messageOf(code)).toBe('Required.')
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    expect(save).toBeEnabled()
    expect(onSubmit).not.toHaveBeenCalled()
    // No "Not done" alert for a mistake the fields explain.
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    // Once submitted, a field's message goes as soon as it is fixed; the other stays.
    await user.type(name, 'Credit Risk')
    expect(name).not.toHaveAttribute('aria-invalid')
    expect(within(dialog).getAllByText('Required.')).toHaveLength(1)
    await user.type(code, 'CRD')
    await user.click(save)
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Credit Risk', code: 'CRD' })
    })
  })

  it('submits on Enter in a field, the button being in the footer', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve(undefined))
    renderDialog(<UnitDialog onSubmit={onSubmit} />)
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Treasury')
    await user.type(within(dialog).getByRole('textbox', { name: 'Code' }), 'TRS{Enter}')
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Treasury', code: 'TRS' })
    })
  })

  it('puts a server field error under its field and focuses it; what was typed stays', async () => {
    const user = userEvent.setup()
    renderDialog(
      <UnitDialog
        onSubmit={() => Promise.resolve({ fields: { code: 'This code is already used by another unit.' } })}
      />,
    )
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    const code = within(dialog).getByRole('textbox', { name: 'Code' })
    await user.type(name, 'Credit Risk')
    await user.type(code, 'TAKEN')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(code).toHaveFocus()
    })
    expect(code).toHaveAttribute('aria-invalid', 'true')
    expect(messageOf(code)).toBe('This code is already used by another unit.')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(name).toHaveValue('Credit Risk')
    expect(code).toHaveValue('TAKEN')
    // Changing the field clears the server's message.
    await user.type(code, '2')
    expect(code).not.toHaveAttribute('aria-invalid')
  })

  it('submits again after a server error on a field with no rule of its own (E02 T6a)', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn<(value: { note: string }) => Promise<Refusal | undefined>>()
    onSubmit.mockResolvedValueOnce({ fields: { note: 'Not now.' } }).mockResolvedValue(undefined)
    function NoteDialog() {
      const form = useAppForm({ defaultValues: { note: '' } })
      return (
        <FormDialog form={form} title="Note" submitLabel="Save" onSubmit={onSubmit} onClose={() => undefined}>
          <form.AppField name="note">{(field) => <field.TextField label="Note" />}</form.AppField>
        </FormDialog>
      )
    }
    renderDialog(<NoteDialog />)
    const dialog = await screen.findByRole('dialog', { name: 'Note' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Not now.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(2)
    })
  })

  it('shows any other refusal in the "Not done" alert, keeps what was typed and the button enabled', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderDialog(
      <UnitDialog
        onClose={onClose}
        onSubmit={() =>
          Promise.resolve({ message: 'Someone changed this unit meanwhile.', fields: { parentId: 'Not a unit.' } })
        }
      />,
    )
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Credit Risk')
    await user.type(within(dialog).getByRole('textbox', { name: 'Code' }), 'CRD')
    const save = within(dialog).getByRole('button', { name: 'Save' })
    await user.click(save)
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    // A field error for a field the form does not have is shown in the alert too.
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Someone changed this unit meanwhile.', 'Not a unit.'])
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Credit Risk')
    expect(within(dialog).getByRole('textbox', { name: 'Code' })).toHaveValue('CRD')
    expect(save).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
    await expectNoA11yViolations(dialog)
  })

  it('turns a thrown API problem into field errors, and anything else into "That did not work."', async () => {
    const user = userEvent.setup()
    const problem = { type: 'urn:memo:problem:validation', status: 400, errors: [{ field: 'code', message: 'Taken.' }] }
    let thrown: unknown = problem
    renderDialog(
      <UnitDialog
        onSubmit={async () => {
          await Promise.resolve()
          throw thrown
        }}
      />,
    )
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    const code = within(dialog).getByRole('textbox', { name: 'Code' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Credit Risk')
    await user.type(code, 'CRD')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(messageOf(code)).toBe('Taken.')
    })
    thrown = new Error('offline')
    await user.type(code, '2')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not doneThat did not work. Try again.')
  })

  it('reads a thrown error through problemMessage', async () => {
    const user = userEvent.setup()
    renderDialog(
      <UnitDialog
        onSubmit={() => Promise.reject(new Error('412'))}
        problemMessage={() => 'Someone else changed it. Reload and try again.'}
      />,
    )
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'A')
    await user.type(within(dialog).getByRole('textbox', { name: 'Code' }), 'B')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Someone else changed it. Reload and try again.')
  })

  it('with `saved`, says so in a toast and closes on success', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderDialog(<UnitDialog saved="Saved." onClose={onClose} onSubmit={() => Promise.resolve(undefined)} />)
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'A')
    await user.type(within(dialog).getByRole('textbox', { name: 'Code' }), 'B')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('Saved.')
  })

  it('keeps the old props: children with their own state, a refusal sentence, a second action, large buttons', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    function Legacy() {
      const [note, setNote] = useState('')
      return (
        <FormDialog
          large
          title="Schedule the meeting"
          submitLabel="Schedule"
          secondary={{
            label: 'Save as draft',
            onSubmit: () => {
              calls.push(`draft:${note}`)
              return Promise.resolve(undefined)
            },
          }}
          onSubmit={() => {
            calls.push(`schedule:${note}`)
            return Promise.resolve(note ? undefined : 'Say what the meeting is for.')
          }}
          onClose={() => undefined}
        >
          <label>
            Purpose
            <Input
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
              }}
            />
          </label>
        </FormDialog>
      )
    }
    renderDialog(<Legacy />)
    const dialog = await screen.findByRole('dialog', { name: 'Schedule the meeting' })
    await user.click(within(dialog).getByRole('button', { name: 'Schedule' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Say what the meeting is for.')
    await user.type(within(dialog).getByRole('textbox', { name: 'Purpose' }), 'Budget')
    await user.click(within(dialog).getByRole('button', { name: 'Save as draft' }))
    await waitFor(() => {
      expect(calls).toEqual(['schedule:', 'draft:Budget'])
    })
    // The refusal went with the next try.
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    for (const name of ['Cancel', 'Save as draft', 'Schedule']) {
      expect(within(dialog).getByRole('button', { name }).className.split(/\s+/)).toContain('min-h-11')
    }
  })

  it('on a phone is a bottom sheet with the action first, still one form', async () => {
    media.phone = true
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve(undefined))
    renderDialog(<UnitDialog onSubmit={onSubmit} />)
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    const footer = dialog.querySelector('[data-slot="dialog-footer"]')!
    expect(footer.className).toContain('flex-col-reverse')
    expect([...footer.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Cancel', 'Save'])
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveFocus()
    })
    await expectNoA11yViolations(dialog)
  })
})

describe('the kit form fields (redesign E02 T4)', () => {
  it('Select, Combobox, date, checkbox and number fields say "Required." or the range, and focus the first', async () => {
    const user = userEvent.setup()
    function Fields() {
      const form = useAppForm({
        defaultValues: { level: '', unit: '', due: '', agree: false, minutes: '', tags: [] as string[] },
      })
      return (
        <FormDialog
          form={form}
          title="Everything"
          submitLabel="Save"
          onSubmit={() => Promise.resolve(undefined)}
          onClose={() => undefined}
        >
          <form.AppField name="level" validators={{ onDynamic: required }}>
            {(field) => (
              <field.SelectField
                label="Priority"
                required
                options={[
                  { value: 'high', label: 'High' },
                  { value: 'low', label: 'Low' },
                ]}
              />
            )}
          </form.AppField>
          <form.AppField name="unit" validators={{ onDynamic: required }}>
            {(field) => (
              <field.ComboboxField
                label="Unit"
                required
                searchLabel="Search units"
                options={[{ value: 'u1', label: 'Treasury' }]}
              />
            )}
          </form.AppField>
          <form.AppField name="due" validators={{ onDynamic: required }}>
            {(field) => <field.DateField label="Due on" required />}
          </form.AppField>
          <form.AppField name="minutes" validators={{ onDynamic: between(5, 480) }}>
            {(field) => <field.TextField label="Minutes" inputMode="numeric" />}
          </form.AppField>
          <form.AppField name="tags" validators={{ onDynamic: required }}>
            {(field) => (
              <field.CheckboxGroupField
                legend="Tags"
                options={[
                  { value: 'a', label: 'Audit' },
                  { value: 'b', label: 'Budget' },
                ]}
              />
            )}
          </form.AppField>
          <form.AppField name="agree" validators={{ onDynamic: required }}>
            {(field) => <field.CheckboxField label="I have read the papers" required />}
          </form.AppField>
        </FormDialog>
      )
    }
    renderDialog(<Fields />)
    const dialog = await screen.findByRole('dialog', { name: 'Everything' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Minutes' }), '3')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    const priority = within(dialog).getByRole('combobox', { name: 'Priority' })
    await waitFor(() => {
      expect(priority).toHaveFocus()
    })
    expect(within(dialog).getAllByText('Required.')).toHaveLength(5)
    expect(within(dialog).getByText('Between 5 and 480.')).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: 'Unit' })).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('checkbox', { name: 'I have read the papers' })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await user.click(within(dialog).getByRole('checkbox', { name: 'Budget' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(4)
    await expectNoA11yViolations(dialog)
  })

  it('says it in Arabic', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ToastProvider>
        <UnitDialog onSubmit={() => Promise.resolve('x')} />
      </ToastProvider>,
      { locale: 'ar' },
    )
    const dialog = await screen.findByRole('dialog', { name: 'New unit' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findAllByText('مطلوب.')).toHaveLength(2)
  })
})

describe('FormPage (redesign E02 T4)', () => {
  function Settings({ onSubmit }: { onSubmit: (value: Unit) => Promise<Refusal | undefined> }) {
    const form = useAppForm({ defaultValues: { name: 'Credit Risk', code: 'CRD' } })
    return (
      <FormPage form={form} onSubmit={onSubmit} submitLabel="Save changes" guard={false}>
        <FormGrid>
          <form.AppField name="name" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label="Name" required />}
          </form.AppField>
          <form.AppField name="code" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label="Code" required />}
          </form.AppField>
        </FormGrid>
      </FormPage>
    )
  }

  it('is a noValidate form: missing fields say "Required.", focus goes to the first, Save stays enabled', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve(undefined))
    const { container } = renderWithProviders(<Settings onSubmit={onSubmit} />)
    expect(container.querySelector('form')).toHaveAttribute('novalidate')
    const name = screen.getByRole('textbox', { name: 'Name' })
    const code = screen.getByRole('textbox', { name: 'Code' })
    await user.clear(name)
    await user.clear(code)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(name).toHaveFocus()
    })
    expect(screen.getAllByText('Required.')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('shows a field refusal under the field, another in the alert, and starts again from what was saved', async () => {
    const user = userEvent.setup()
    let refusal: Refusal | undefined = { fields: { code: 'This code is already used by another unit.' } }
    renderWithProviders(<Settings onSubmit={() => Promise.resolve(refusal)} />)
    const code = screen.getByRole('textbox', { name: 'Code' })
    const discard = screen.getByRole('button', { name: 'Discard changes' })
    expect(discard).toBeDisabled()
    await user.type(code, 'X')
    expect(discard).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(code).toHaveFocus()
    })
    expect(screen.getByText('This code is already used by another unit.')).toBeInTheDocument()

    refusal = 'The organisation is read-only today.'
    await user.type(code, 'Y')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not doneThe organisation is read-only today.')
    expect(code).toHaveValue('CRDXY')

    refusal = undefined
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(discard).toBeDisabled()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(code).toHaveValue('CRDXY')
  })
})
