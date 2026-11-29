import { CSPProvider } from '@base-ui/react/csp-provider'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/render'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './alert-dialog'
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
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from './drawer'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './sheet'
import { createToastManager, Toaster } from './toast'

/** As in the app: Base UI under `CSPProvider disableStyleElements` (ADR-0071). */
function renderBase(ui: ReactElement) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>)
}

const before = <button type="button">Before</button>
const after = <button type="button">After</button>

const modals: { name: string; role: 'dialog' | 'alertdialog'; ui: ReactElement }[] = [
  {
    name: 'Dialog',
    role: 'dialog',
    ui: (
      <Dialog>
        <DialogTrigger render={<Button />}>Open</DialogTrigger>
        <DialogContent>
          <DialogTitle>Edit unit</DialogTitle>
          <DialogDescription>Change the name.</DialogDescription>
          <input aria-label="Name" />
          <DialogClose render={<Button />}>Save</DialogClose>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: 'AlertDialog',
    role: 'alertdialog',
    ui: (
      <AlertDialog>
        <AlertDialogTrigger render={<Button />}>Open</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Edit unit</AlertDialogTitle>
          <AlertDialogDescription>Change the name.</AlertDialogDescription>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    ),
  },
  {
    name: 'Sheet',
    role: 'dialog',
    ui: (
      <Sheet>
        <SheetTrigger render={<Button />}>Open</SheetTrigger>
        <SheetContent>
          <SheetTitle>Edit unit</SheetTitle>
          <SheetDescription>Change the name.</SheetDescription>
          <input aria-label="Name" />
          <SheetClose render={<Button />}>Save</SheetClose>
        </SheetContent>
      </Sheet>
    ),
  },
  {
    name: 'Drawer',
    role: 'dialog',
    ui: (
      <Drawer>
        <DrawerTrigger render={<Button />}>Open</DrawerTrigger>
        <DrawerContent>
          <DrawerTitle>Edit unit</DrawerTitle>
          <DrawerDescription>Change the name.</DrawerDescription>
          <input aria-label="Name" />
          <DrawerClose render={<Button />}>Save</DrawerClose>
        </DrawerContent>
      </Drawer>
    ),
  },
]

describe('Base UI modal surfaces (ADR-0071)', () => {
  for (const modal of modals) {
    it(`${modal.name}: focus moves in, Tab stays inside, Escape closes and focus returns to the trigger`, async () => {
      const user = userEvent.setup()
      renderBase(
        <>
          {before}
          {modal.ui}
          {after}
        </>,
      )
      const trigger = screen.getByRole('button', { name: 'Open' })
      await user.click(trigger)
      const surface = await screen.findByRole(modal.role, { name: 'Edit unit' })
      expect(surface).toHaveAccessibleDescription('Change the name.')
      await waitFor(() => {
        expect(surface).toContainElement(document.activeElement as HTMLElement)
      })
      // The page behind is hidden from assistive technology while the modal is open.
      expect(trigger.closest('[aria-hidden="true"]')).not.toBeNull()

      for (const shift of [false, false, false, false, true, true, true, true]) {
        await user.tab({ shift })
        await waitFor(() => {
          expect(surface).toContainElement(document.activeElement as HTMLElement)
        })
      }

      await user.keyboard('{Escape}')
      await waitFor(() => {
        expect(screen.queryByRole(modal.role)).not.toBeInTheDocument()
      })
      await waitFor(() => {
        expect(trigger).toHaveFocus()
      })
      expect(trigger.closest('[aria-hidden="true"]')).toBeNull()
    })
  }

  it('AlertDialog: a destructive confirmation starts on Cancel, not on its action', async () => {
    const user = userEvent.setup()
    renderBase(modals[1]!.ui)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const surface = await screen.findByRole('alertdialog', { name: 'Edit unit' })
    await waitFor(() => {
      expect(within(surface).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    })
    expect(within(surface).getByRole('button', { name: 'Delete' })).not.toHaveFocus()
  })
})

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

describe('Base UI Toast', () => {
  it('shows the message in a polite live region named from our catalogue', async () => {
    const manager = createToastManager()
    renderBase(
      <Toaster toastManager={manager}>
        <p>Page</p>
      </Toaster>,
    )
    act(() => {
      manager.add({ title: 'Draft saved', description: 'You can leave this page.' })
    })
    const region = screen.getByRole('region', { name: 'Messages' })
    expect(region).toHaveAttribute('aria-live', 'polite')
    const toast = await within(region).findByRole('dialog', { name: 'Draft saved' })
    expect(toast).toHaveAccessibleDescription('You can leave this page.')
    // Base UI hides the close button from assistive technology until the toasts are expanded or it has focus, so
    // the announcement is the message alone.
    const close = toast.querySelector<HTMLButtonElement>('[data-slot="toast-close"]')!
    expect(close).toHaveAttribute('aria-hidden', 'true')
    act(() => {
      close.focus()
    })
    await waitFor(() => {
      expect(close).not.toHaveAttribute('aria-hidden', 'true')
    })
    expect(close).toHaveAccessibleName('Close the message')
  })
})
