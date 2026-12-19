import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import { Button } from './button'
import { useConfirm } from './confirm'
import { AlertDialog, Dialog, Sheet, type DialogSize } from './dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu'
import { focusLost } from './modal-layer'

function DialogHarness({ size, side }: { size?: DialogSize; side?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false)
  const close = () => {
    setOpen(false)
  }
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true)
        }}
      >
        open-dialog
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Rename unit"
        description="Shown everywhere"
        size={size}
        side={side}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={close}>Rename</Button>
          </>
        }
      >
        <input aria-label="Name" />
        <input aria-label="Short name" />
      </Dialog>
      <button type="button">After</button>
    </>
  )
}

function ConfirmHarness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true)
        }}
      >
        open-confirm
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        title="Deactivate?"
        description="They will be signed out."
        confirmLabel="Deactivate"
        cancelLabel="Cancel"
        destructive
        onConfirm={onConfirm}
      />
    </>
  )
}

async function expectFocusInside(surface: HTMLElement) {
  await waitFor(() => {
    expect(surface).toContainElement(document.activeElement as HTMLElement)
  })
}

async function expectGone(role: 'dialog' | 'alertdialog' = 'dialog') {
  await waitFor(() => {
    expect(screen.queryByRole(role)).not.toBeInTheDocument()
  })
}

describe('Dialog (Base UI, redesign E02 T2)', () => {
  it('opens as a modal, moves focus in, closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    const { container } = renderWithProviders(<DialogHarness />)
    const trigger = screen.getByRole('button', { name: 'open-dialog' })
    await user.click(trigger)

    const dialog = screen.getByRole('dialog', { name: 'Rename unit' })
    expect(dialog).toBeVisible()
    expect(dialog).toHaveAccessibleDescription('Shown everywhere')
    await expectFocusInside(dialog)
    // The page behind is hidden from assistive technology while the dialog is open.
    expect(trigger.closest('[aria-hidden="true"]')).not.toBeNull()
    await expectNoA11yViolations(container)

    await user.keyboard('{Escape}')
    await expectGone()
    expect(trigger).toHaveFocus()
    expect(trigger.closest('[aria-hidden="true"]')).toBeNull()
  })

  it('keeps Tab and Shift+Tab inside', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DialogHarness />)
    await user.click(screen.getByRole('button', { name: 'open-dialog' }))
    const dialog = screen.getByRole('dialog', { name: 'Rename unit' })
    await expectFocusInside(dialog)
    for (const shift of [false, false, false, false, false, true, true, true, true, true]) {
      await user.tab({ shift })
      await expectFocusInside(dialog)
    }
  })

  it('returns focus to the control pressed to open it when the browser did not focus it (Safari)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DialogHarness />)
    const trigger = screen.getByRole('button', { name: 'open-dialog' })
    // WebKit: a click does not focus a button. fireEvent dispatches the events without moving focus.
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)
    expect(document.body).toHaveFocus()
    const dialog = await screen.findByRole('dialog', { name: 'Rename unit' })
    await expectFocusInside(dialog)
    await user.keyboard('{Escape}')
    await expectGone()
    expect(trigger).toHaveFocus()
  })

  it('returns focus to the opener when the page removes it, and leaves focus where the page then puts it', async () => {
    const user = userEvent.setup()
    function Page() {
      const [open, setOpen] = useState(false)
      const [said, setSaid] = useState(0)
      const saidRef = useRef<HTMLParagraphElement>(null)
      useEffect(() => {
        if (said > 0) saidRef.current?.focus()
      }, [said])
      return (
        <>
          <Button
            onClick={() => {
              setOpen(true)
            }}
          >
            post
          </Button>
          <p ref={saidRef} tabIndex={-1} role="status">
            {said > 0 ? 'Your update was posted.' : ''}
          </p>
          {open ? (
            <Dialog
              open
              onOpenChange={(next) => {
                if (!next) setOpen(false)
              }}
              title="Post an update"
              footer={
                <Button
                  onClick={() => {
                    setOpen(false)
                    setSaid((n) => n + 1)
                  }}
                >
                  Post
                </Button>
              }
            />
          ) : null}
        </>
      )
    }
    renderWithProviders(<Page />)
    const trigger = screen.getByRole('button', { name: 'post' })
    await user.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Post an update' })
    await user.click(within(dialog).getByRole('button', { name: 'Post' }))
    const said = screen.getByRole('status')
    await waitFor(() => {
      expect(said).toHaveFocus()
    })
    // Base UI's own return of focus comes a moment later; it must not take focus back to the opener.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(said).toHaveFocus()

    // Closed with Escape, focus goes back to the opener although the page removes the dialog rather than closing it.
    await user.click(trigger)
    await screen.findByRole('dialog', { name: 'Post an update' })
    await user.keyboard('{Escape}')
    await expectGone()
    expect(trigger).toHaveFocus()
  })

  it('tells the page about a close it made itself, once, as the <dialog> surfaces did', async () => {
    const user = userEvent.setup()
    const changes: boolean[] = []
    function Page() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <Dialog
            open={open}
            onOpenChange={(next) => {
              changes.push(next)
              setOpen(next)
            }}
            title="Rename unit"
          >
            <Button
              onClick={() => {
                setOpen(false)
              }}
            >
              Done
            </Button>
          </Dialog>
          <Button
            onClick={() => {
              setOpen(true)
            }}
          >
            again
          </Button>
        </>
      )
    }
    renderWithProviders(<Page />)
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    await waitFor(() => {
      expect(changes).toEqual([false])
    })
    await expectGone()
    await user.click(screen.getByRole('button', { name: 'again' }))
    await screen.findByRole('dialog', { name: 'Rename unit' })
    await user.keyboard('{Escape}')
    await expectGone()
    expect(changes).toEqual([false, false])
  })

  it('renders a menu opened inside it into the dialog, not under it where the page is hidden (E03 T9)', async () => {
    const user = userEvent.setup()
    const chosen = vi.fn()
    renderWithProviders(
      <Dialog open onOpenChange={() => undefined} title="Item 3">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button />}>Actions for the paper</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={chosen}>Remove from the pack</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Dialog>,
    )
    await user.click(await screen.findByRole('button', { name: 'Actions for the paper' }))
    const item = await screen.findByRole('menuitem', { name: 'Remove from the pack' })
    expect(screen.getByRole('dialog', { name: 'Item 3' })).toContainElement(item)
    expect(item.closest('[aria-hidden="true"]')).toBeNull()
    // Escape closes the menu, not the dialog.
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('dialog', { name: 'Item 3' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Actions for the paper' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove from the pack' }))
    expect(chosen).toHaveBeenCalledOnce()
  })

  it('opened from a menu item, takes focus, closes on Escape and gives focus back to the menu button', async () => {
    const user = userEvent.setup()
    function Row() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button />}>Actions for Credit Risk</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onSelect={() => {
                  setOpen(true)
                }}
              >
                Rename
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog open={open} onOpenChange={setOpen} title="Rename unit">
            <input aria-label="Name" />
          </Dialog>
        </>
      )
    }
    renderWithProviders(<Row />)
    const trigger = screen.getByRole('button', { name: 'Actions for Credit Risk' })
    for (const how of ['pointer', 'keyboard'] as const) {
      if (how === 'pointer') {
        await user.click(trigger)
        await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
      } else {
        trigger.focus()
        await user.keyboard('{Enter}')
        await screen.findByRole('menuitem', { name: 'Rename' })
        await user.keyboard('{ArrowDown}{Enter}')
      }
      const dialog = await screen.findByRole('dialog', { name: 'Rename unit' })
      await expectFocusInside(dialog)
      // Escape reaches the dialog at once (E03 T9: a fading menu once kept it).
      await user.keyboard('{Escape}')
      await expectGone()
      await waitFor(() => {
        expect(trigger).toHaveFocus()
      })
    }
  })

  it('the close button closes it', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DialogHarness />)
    await user.click(screen.getByRole('button', { name: 'open-dialog' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await expectGone()
  })

  it('is 460, 560 or 900 px wide (Rules §6); a long form is a side sheet on the end of the reading direction', async () => {
    const user = userEvent.setup()
    const widths = { form: 'max-w-[460px]', list: 'max-w-[560px]', preview: 'max-w-[900px]' } as const
    for (const [size, width] of Object.entries(widths) as [keyof typeof widths, string][]) {
      const { unmount } = renderWithProviders(<DialogHarness size={size} />)
      await user.click(screen.getByRole('button', { name: 'open-dialog' }))
      expect(screen.getByRole('dialog').className.split(/\s+/)).toContain(width)
      unmount()
    }
    for (const [locale, side] of [
      ['en', 'right'],
      ['ar', 'left'],
    ] as const) {
      const { unmount } = renderWithProviders(<DialogHarness side="end" />, { locale })
      await user.click(screen.getByRole('button', { name: 'open-dialog' }))
      expect(screen.getByRole('dialog')).toHaveAttribute('data-side', side)
      unmount()
    }
  })
})

describe('Dialog on a phone (below 640 px, Rules §6)', () => {
  it('is a bottom sheet with the primary button first; Tab stays inside, Escape closes it and focus returns', async () => {
    media.phone = true
    const user = userEvent.setup()
    const { container } = renderWithProviders(<DialogHarness />)
    const trigger = screen.getByRole('button', { name: 'open-dialog' })
    await user.click(trigger)
    const sheet = await screen.findByRole('dialog', { name: 'Rename unit' })
    expect(sheet).toHaveAttribute('data-swipe-direction', 'down')
    expect(sheet).toHaveAccessibleDescription('Shown everywhere')
    await expectFocusInside(sheet)
    // The page passes Cancel, then the action; the footer stacks them in reverse, the action on top.
    const footer = sheet.querySelector<HTMLElement>('[data-slot="dialog-footer"]')
    if (!footer) throw new Error('no footer')
    expect(footer.className.split(/\s+/)).toContain('flex-col-reverse')
    expect(
      within(footer)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Cancel', 'Rename'])
    await expectNoA11yViolations(container)

    for (const shift of [false, false, false, true, true, true]) {
      await user.tab({ shift })
      await expectFocusInside(sheet)
    }
    await user.keyboard('{Escape}')
    await expectGone()
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })

  it('a long form is a tall bottom sheet; a document viewer stays full screen', async () => {
    media.phone = true
    const user = userEvent.setup()
    let view = renderWithProviders(<DialogHarness side="end" />)
    await user.click(screen.getByRole('button', { name: 'open-dialog' }))
    const tall = await screen.findByRole('dialog')
    expect(tall).toHaveAttribute('data-swipe-direction', 'down')
    expect(tall.className.split(/\s+/)).toContain('h-[calc(100dvh-1.5rem)]')
    view.unmount()
    view = renderWithProviders(<DialogHarness size="full" />)
    await user.click(screen.getByRole('button', { name: 'open-dialog' }))
    expect(await screen.findByRole('dialog')).not.toHaveAttribute('data-swipe-direction')
    expect(await screen.findByRole('dialog')).toHaveAttribute('data-size', 'full')
    view.unmount()
  })

  it('a confirmation is a bottom sheet too: an alert dialog that starts on Cancel', async () => {
    media.phone = true
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderWithProviders(<ConfirmHarness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'open-confirm' }))
    const sheet = await screen.findByRole('alertdialog', { name: 'Deactivate?' })
    expect(sheet).toHaveAttribute('data-swipe-direction', 'down')
    await waitFor(() => {
      expect(within(sheet).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    })
    await user.click(within(sheet).getByRole('button', { name: 'Deactivate' }))
    // Once the dialog has gone, so the page can move focus.
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledOnce()
    })
    await expectGone('alertdialog')
  })
})

describe('AlertDialog', () => {
  it('starts on Cancel so Enter never confirms a destructive action by accident', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderWithProviders(<ConfirmHarness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'open-confirm' }))
    const confirm = screen.getByRole('alertdialog', { name: 'Deactivate?' })
    expect(confirm).toHaveAccessibleDescription('They will be signed out.')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    })
    expect(screen.getByRole('button', { name: 'Deactivate' })).not.toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('confirm runs the action and closes', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderWithProviders(<ConfirmHarness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'open-confirm' }))
    await user.click(screen.getByRole('button', { name: 'Deactivate' }))
    // Once the dialog has gone, so the page can move focus.
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledOnce()
    })
    await expectGone('alertdialog')
  })

  it('keeps Tab inside, closes on Escape and returns focus', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ConfirmHarness onConfirm={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'open-confirm' })
    await user.click(trigger)
    const confirm = screen.getByRole('alertdialog')
    await expectFocusInside(confirm)
    for (const shift of [false, false, false, true, true, true]) {
      await user.tab({ shift })
      await expectFocusInside(confirm)
    }
    await user.keyboard('{Escape}')
    await expectGone('alertdialog')
    expect(trigger).toHaveFocus()
  })
})

describe('Sheet', () => {
  function SheetHarness({ side }: { side?: 'start' | 'end' }) {
    const [open, setOpen] = useState(false)
    return (
      <>
        <Button
          onClick={() => {
            setOpen(true)
          }}
        >
          menu
        </Button>
        <Sheet open={open} onOpenChange={setOpen} label="Main navigation" side={side}>
          <a href="#status">Status</a>
          <a href="#inbox">Inbox</a>
        </Sheet>
      </>
    )
  }

  it('opens on the start of the reading direction (or the side asked for), keeps focus inside, Escape closes', async () => {
    const user = userEvent.setup()
    for (const [locale, side, physical] of [
      ['en', undefined, 'left'],
      ['ar', undefined, 'right'],
      ['en', 'end', 'right'],
      ['ar', 'end', 'left'],
    ] as const) {
      const { unmount } = renderWithProviders(<SheetHarness side={side} />, { locale })
      const trigger = screen.getByRole('button', { name: 'menu' })
      await user.click(trigger)
      const sheet = screen.getByRole('dialog', { name: 'Main navigation' })
      expect(sheet).toHaveAttribute('data-side', physical)
      await expectFocusInside(sheet)
      await user.tab()
      await user.tab()
      await expectFocusInside(sheet)
      await user.keyboard('{Escape}')
      await expectGone()
      expect(trigger).toHaveFocus()
      unmount()
    }
  })
})

describe('Dialog buttons (Rules §4)', () => {
  it('are 36 px: the footer gives its buttons the large size, the close button stays an icon button', async () => {
    renderWithProviders(
      <Dialog open onOpenChange={() => undefined} title="Rename unit" footer={<Button>Rename</Button>}>
        <input aria-label="Name" />
      </Dialog>,
    )
    expect((await screen.findByRole('button', { name: 'Rename' })).className.split(/\s+/)).toContain('min-h-9')
    expect(screen.getByRole('button', { name: 'Close' }).className.split(/\s+/)).toContain('size-8')
  })
})

describe('focus after an action that removes its own opener (the agenda item sheet, E03 T9)', () => {
  function Pack() {
    const [papers, setPapers] = useState(['Credit proposal'])
    const [confirming, setConfirming] = useState<string>()
    const [removed, setRemoved] = useState(0)
    const lead = useRef<HTMLParagraphElement>(null)
    useEffect(() => {
      if (removed > 0) lead.current?.focus()
    }, [removed])
    return (
      <Dialog open onOpenChange={() => undefined} title="Item 3 papers">
        <p ref={lead} tabIndex={-1}>
          Papers in the order members see them.
        </p>
        {papers.map((paper) => (
          <DropdownMenu key={paper}>
            <DropdownMenuTrigger render={<Button />}>{`Actions for the paper ${paper}`}</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onSelect={() => {
                  setConfirming(paper)
                }}
              >
                Remove from the pack
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ))}
        <AlertDialog
          open={confirming !== undefined}
          onOpenChange={(next) => {
            if (!next) setConfirming(undefined)
          }}
          title="Remove it from the pack?"
          description="It stays with the memo."
          confirmLabel="Remove from the pack"
          cancelLabel="Keep it"
          destructive
          onConfirm={() => {
            setPapers((all) => all.filter((p) => p !== confirming))
            setRemoved((n) => n + 1)
          }}
        />
      </Dialog>
    )
  }

  for (const how of ['pointer', 'keyboard'] as const) {
    it(`leaves focus where the page puts it once the paper and its menu are gone (${how})`, async () => {
      const user = userEvent.setup()
      renderWithProviders(<Pack />)
      const trigger = await screen.findByRole('button', { name: 'Actions for the paper Credit proposal' })
      if (how === 'pointer') {
        await user.click(trigger)
        await user.click(await screen.findByRole('menuitem', { name: 'Remove from the pack' }))
      } else {
        trigger.focus()
        await user.keyboard('{Enter}')
        await screen.findByRole('menuitem', { name: 'Remove from the pack' })
        await user.keyboard('{Enter}')
      }
      const confirm = await screen.findByRole('alertdialog', { name: 'Remove it from the pack?' })
      await user.click(within(confirm).getByRole('button', { name: 'Remove from the pack' }))
      await expectGone('alertdialog')
      const lead = screen.getByText('Papers in the order members see them.')
      await waitFor(() => {
        expect(lead).toHaveFocus()
      })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(lead).toHaveFocus()
    })
  }
})

describe('focusLost (ui/modal-layer)', () => {
  it('counts the body, a removed element and an open modal’s own popup as lost; a control inside it as not', async () => {
    renderWithProviders(
      <Dialog open onOpenChange={() => undefined} title="Item 3">
        <button type="button">Next paper</button>
      </Dialog>,
    )
    const dialog = await screen.findByRole('dialog', { name: 'Item 3' })
    const next = within(dialog).getByRole('button', { name: 'Next paper' })
    next.focus()
    expect(focusLost()).toBe(false)
    dialog.focus()
    expect(focusLost()).toBe(true)
    next.blur()
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(focusLost()).toBe(true)
  })
})

describe('Dialog as a document viewer (redesign E09 T3)', () => {
  function Viewer() {
    const [open, setOpen] = useState(false)
    const pages = useRef<HTMLDivElement>(null)
    return (
      <>
        <Button
          onClick={() => {
            setOpen(true)
          }}
        >
          open-viewer
        </Button>
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title="Credit memo"
          size="full"
          initialFocus={pages}
          bar={{
            start: (
              <Button
                onClick={() => {
                  setOpen(false)
                }}
              >
                Back to the agenda
              </Button>
            ),
            end: <span>1 / 14</span>,
          }}
        >
          <div ref={pages} tabIndex={0} role="region" aria-label="Pages" />
        </Dialog>
      </>
    )
  }

  it('puts the bar around the title in place of the close button and starts on the given element', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Viewer />)
    const opener = screen.getByRole('button', { name: 'open-viewer' })
    await user.click(opener)
    const viewer = await screen.findByRole('dialog', { name: 'Credit memo' })
    expect(viewer).toHaveAttribute('data-size', 'full')
    expect(within(viewer).queryByRole('button', { name: 'Close' })).toBeNull()
    const header = within(viewer).getByRole('heading', { name: 'Credit memo' }).parentElement
    expect(header?.textContent).toBe('Back to the agendaCredit memo1 / 14')
    await waitFor(() => {
      expect(within(viewer).getByRole('region', { name: 'Pages' })).toHaveFocus()
    })
    await expectNoA11yViolations(document.body)

    await user.click(within(viewer).getByRole('button', { name: 'Back to the agenda' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(opener).toHaveFocus()
  })
})

describe('useConfirm (owner feedback 2026-12-19)', () => {
  function Remover({ onRemove }: { onRemove: () => void }) {
    const [confirm, confirmDialog] = useConfirm()
    return (
      <>
        <Button
          onClick={() => {
            confirm({
              title: 'Remove the file?',
              description: 'To have it back, upload it again.',
              confirmLabel: 'Remove',
              destructive: true,
              onConfirm: onRemove,
            })
          }}
        >
          Remove report.pdf
        </Button>
        {confirmDialog}
      </>
    )
  }

  it('asks first, with Cancel focused; the action runs only once confirmed, and focus goes back', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    renderWithProviders(<Remover onRemove={onRemove} />)
    const opener = screen.getByRole('button', { name: 'Remove report.pdf' })
    await user.click(opener)
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove the file?' })
    expect(dialog).toHaveAccessibleDescription('To have it back, upload it again.')
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    expect(onRemove).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(opener).toHaveFocus()
    })
    await user.click(opener)
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      expect(onRemove).toHaveBeenCalledTimes(1)
    })
  })
})
