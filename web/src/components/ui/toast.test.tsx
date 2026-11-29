import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { Button } from './button'
import { Dialog } from './dialog'
import { ToastProvider } from './toast'
import { useToast } from './toast-context'

function Page() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        onClick={() => {
          toast.show('Saved.')
        }}
      >
        save
      </Button>
      <Button
        onClick={() => {
          toast.show('The copy was not sent.', 'error')
        }}
      >
        fail
      </Button>
      <Button
        onClick={() => {
          setOpen(true)
        }}
      >
        rename
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Rename unit"
        footer={
          <Button
            onClick={() => {
              toast.show('Renamed.')
              setOpen(false)
            }}
          >
            Rename
          </Button>
        }
      />
    </>
  )
}

describe('Toast (Base UI behind useToast)', () => {
  it('says the message in a polite live region named from our catalogue, which screen readers hear', async () => {
    const user = userEvent.setup()
    const { container } = renderWithProviders(
      <ToastProvider>
        <Page />
      </ToastProvider>,
    )
    const region = screen.getByRole('status', { name: 'Messages' })
    expect(region).toHaveAttribute('aria-live', 'polite')
    await user.click(screen.getByRole('button', { name: 'save' }))
    const toast = await within(region).findByRole('group', { name: 'Saved.' })
    expect(toast).toHaveAttribute('data-tone', 'success')
    // Its words are a line of text, not a heading: a toast must not add to the page's outline (Base UI renders an h2).
    expect(within(region).queryByRole('heading')).toBeNull()
    expect(toast.querySelector('p')).toHaveTextContent('Saved.')
    // A toast is not a dialog: a page that checks no dialog is left open after it closes one still finds none.
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'fail' }))
    expect(await within(region).findByRole('group', { name: 'The copy was not sent.' })).toHaveAttribute(
      'data-tone',
      'error',
    )
    await expectNoA11yViolations(container)

    // A group without Base UI's aria-modal, and nothing to tab to (Base UI's close button hides from assistive
    // technology while it stays in the tab order).
    expect(toast).not.toHaveAttribute('aria-modal')
    expect(within(toast).queryByRole('button', { hidden: true })).toBeNull()
  })

  it('stays readable while a modal hides the page, so a dialog that closes with a message is heard', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ToastProvider>
        <Page />
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'rename' }))
    await screen.findByRole('dialog', { name: 'Rename unit' })
    const region = screen.getByRole('status', { name: 'Messages' })
    // Base UI keeps live regions out of what it hides behind a modal.
    expect(region.closest('[aria-hidden="true"]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    expect(await within(region).findByRole('group', { name: 'Renamed.' })).toBeInTheDocument()
  })

  it('useToast outside the provider is an error', () => {
    function Lost() {
      useToast()
      return null
    }
    expect(() => renderWithProviders(<Lost />)).toThrow('useToast must be used inside <ToastProvider>')
  })
})
