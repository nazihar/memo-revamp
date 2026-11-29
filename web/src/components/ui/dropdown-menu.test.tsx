import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import { Button } from './button'
import { Dialog } from './dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from './responsive-menu'

describe('DropdownMenu (Base UI, the Radix API kept)', () => {
  it('asChild makes the child the trigger; arrows move, Enter chooses (onSelect), focus goes back', async () => {
    const user = userEvent.setup()
    const claim = vi.fn()
    const release = vi.fn()
    const { container } = renderWithProviders(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">More actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Task</DropdownMenuLabel>
          <DropdownMenuItem onSelect={claim}>Claim</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={release}>
            Release
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    )
    const trigger = screen.getByRole('button', { name: 'More actions' })
    // One element: the Button is the trigger (no button inside a button).
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger.querySelector('button')).toBeNull()
    // Axe before opening: in jsdom it reports Base UI's focus guards (aria-hidden spans that pass focus on) as
    // aria-hidden-focus while a menu is open; a browser does not, and primitives.spec runs axe with the menu open.
    await expectNoA11yViolations(container)
    trigger.focus()
    await user.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    await waitFor(() => {
      expect(within(menu).getByRole('menuitem', { name: 'Claim' })).toHaveFocus()
    })
    await user.keyboard('{ArrowDown}')
    expect(within(menu).getByRole('menuitem', { name: 'Release' })).toHaveFocus()
    expect(within(menu).getByRole('menuitem', { name: 'Release' })).toHaveAttribute('data-variant', 'destructive')
    await user.keyboard('{Enter}')
    expect(release).toHaveBeenCalledOnce()
    expect(claim).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })

  it('Escape closes without choosing; a click outside closes it too', async () => {
    const user = userEvent.setup()
    const claim = vi.fn()
    renderWithProviders(
      <>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>More actions</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={claim}>Claim</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p>Outside</p>
      </>,
    )
    const trigger = screen.getByRole('button', { name: 'More actions' })
    await user.click(trigger)
    await screen.findByRole('menu')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await screen.findByRole('menu')
    await user.click(screen.getByText('Outside'))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(claim).not.toHaveBeenCalled()
  })

  it('event.preventDefault() in onSelect keeps the menu open, as with Radix', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>More actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault()
            }}
          >
            Stay
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    )
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Stay' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('a radio item chooses and closes the menu (the language and theme menus)', async () => {
    const user = userEvent.setup()
    function Theme() {
      const [theme, setTheme] = useState('light')
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button>Theme: {theme}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }
    renderWithProviders(<Theme />)
    await user.click(screen.getByRole('button', { name: 'Theme: light' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Theme: dark' })).toBeInTheDocument()
  })

  it('an item with asChild is the link it wraps', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>More actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem asChild>
            <a href="#paper">Open the paper</a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    )
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const item = await screen.findByRole('menuitem', { name: 'Open the paper' })
    expect(item.tagName).toBe('A')
    expect(item).toHaveAttribute('href', '#paper')
  })
})

function MemberRow({ onAction }: { onAction: (action: string) => void }) {
  return (
    <ResponsiveMenu label="Actions for Managing Director">
      <ResponsiveMenuItem
        onSelect={() => {
          onAction('role')
        }}
      >
        Change role
      </ResponsiveMenuItem>
      <ResponsiveMenuSeparator />
      <ResponsiveMenuItem
        destructive
        onSelect={() => {
          onAction('end')
        }}
      >
        End membership
      </ResponsiveMenuItem>
    </ResponsiveMenu>
  )
}

describe('ResponsiveMenu (a row’s ⋯ menu, Rules §9)', () => {
  it('on desktop is a menu named by its label', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    renderWithProviders(<MemberRow onAction={onAction} />)
    const trigger = screen.getByRole('button', { name: 'Actions for Managing Director' })
    expect(trigger.className.split(/\s+/)).toContain('size-7')
    await user.click(trigger)
    const end = await screen.findByRole('menuitem', { name: 'End membership' })
    expect(end).toHaveAttribute('data-variant', 'destructive')
    await user.click(end)
    expect(onAction).toHaveBeenCalledWith('end')
  })

  it('on desktop keeps Base UI’s trigger id unless given one, so Escape gives focus back to ⋯ (E02 T6c)', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<MemberRow onAction={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'Actions for Managing Director' })
    expect(trigger.id).not.toBe('')
    await user.click(trigger)
    await screen.findByRole('menuitem', { name: 'End membership' })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
    unmount()

    renderWithProviders(
      <ResponsiveMenu id="row-menu" label="Actions for Managing Director">
        <ResponsiveMenuItem onSelect={vi.fn()}>Change role…</ResponsiveMenuItem>
      </ResponsiveMenu>,
    )
    const named = screen.getByRole('button', { name: 'Actions for Managing Director' })
    expect(named.id).toBe('row-menu')
    await user.click(named)
    await screen.findByRole('menuitem', { name: 'Change role…' })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(named).toHaveFocus()
    })
  })

  it('on a phone is a bottom sheet titled "Actions for …" with the actions as buttons and Close', async () => {
    media.phone = true
    const user = userEvent.setup()
    const onAction = vi.fn()
    const { container } = renderWithProviders(<MemberRow onAction={onAction} />)
    const trigger = screen.getByRole('button', { name: 'Actions for Managing Director' })
    await user.click(trigger)
    const sheet = await screen.findByRole('dialog', { name: 'Actions for Managing Director' })
    expect(sheet).toHaveAttribute('data-swipe-direction', 'down')
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Change role', 'End membership', 'Close'])
    await expectNoA11yViolations(container)
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
    expect(onAction).not.toHaveBeenCalled()

    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Change role' }))
    expect(onAction).toHaveBeenCalledWith('role')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('on a phone, an action that opens a dialog gets it, and focus comes back to ⋯ when it closes', async () => {
    media.phone = true
    const user = userEvent.setup()
    function Row() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <MemberRow
            onAction={() => {
              setOpen(true)
            }}
          />
          <Dialog open={open} onOpenChange={setOpen} title="Change the role">
            <input aria-label="Role" />
          </Dialog>
        </>
      )
    }
    renderWithProviders(<Row />)
    const trigger = screen.getByRole('button', { name: 'Actions for Managing Director' })
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Change role' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change the role' })
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })
})

describe('DropdownMenu: where focus goes as it closes', () => {
  function Papers({ inDialog, how }: { inDialog: boolean; how: 'now' | 'effect' | 'remove' }) {
    const [moved, setMoved] = useState(0)
    const [shown, setShown] = useState(true)
    const line = useRef<HTMLParagraphElement>(null)
    useEffect(() => {
      if (moved > 0) line.current?.focus()
    }, [moved])
    const menu = shown ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>Actions for the paper</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            onSelect={() => {
              if (how === 'now') line.current?.focus()
              if (how === 'effect') setMoved((n) => n + 1)
              if (how === 'remove') setShown(false)
            }}
          >
            Put back in the pack
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null
    const body = (
      <>
        <p ref={line} tabIndex={-1}>
          Papers in the order members see them.
        </p>
        {menu}
        <button type="button">Next</button>
      </>
    )
    return inDialog ? (
      <Dialog open onOpenChange={() => undefined} title="Item 3">
        {body}
      </Dialog>
    ) : (
      body
    )
  }

  for (const inDialog of [false, true]) {
    const where = inDialog ? 'inside a dialog' : 'on the page'
    it(`${where}: Escape gives focus back to the menu's button`, async () => {
      const user = userEvent.setup()
      renderWithProviders(<Papers inDialog={inDialog} how="now" />)
      const trigger = await screen.findByRole('button', { name: 'Actions for the paper' })
      await user.click(trigger)
      await screen.findByRole('menuitem', { name: 'Put back in the pack' })
      await user.keyboard('{Escape}')
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      })
      await waitFor(() => {
        expect(trigger).toHaveFocus()
      })
    })

    for (const how of ['now', 'effect'] as const) {
      it(`${where}: an item that moves focus (${how === 'now' ? 'in its handler' : 'in an effect'}) keeps it there`, async () => {
        const user = userEvent.setup()
        renderWithProviders(<Papers inDialog={inDialog} how={how} />)
        await user.click(await screen.findByRole('button', { name: 'Actions for the paper' }))
        await user.click(await screen.findByRole('menuitem', { name: 'Put back in the pack' }))
        const line = screen.getByText('Papers in the order members see them.')
        await waitFor(() => {
          expect(line).toHaveFocus()
        })
        // Base UI's own return of focus comes a moment later; it must not take focus back.
        await new Promise((resolve) => setTimeout(resolve, 100))
        expect(line).toHaveFocus()
      })
    }

    it(`${where}: when the menu's button goes with its row, focus is not forced anywhere`, async () => {
      const user = userEvent.setup()
      renderWithProviders(<Papers inDialog={inDialog} how="remove" />)
      await user.click(await screen.findByRole('button', { name: 'Actions for the paper' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Put back in the pack' }))
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Actions for the paper', hidden: true })).toBeNull()
      })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(screen.queryByRole('menu')).toBeNull()
    })
  }
})
