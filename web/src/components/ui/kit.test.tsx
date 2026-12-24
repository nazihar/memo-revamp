import { CSPProvider } from '@base-ui/react/csp-provider'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { cn } from '@/lib/utils'
import { media } from '@/test/setup'
import { Alert, AlertDescription, AlertTitle } from './alert'
import { Badge, StatusPill } from './badge'
import { Checkbox } from './checkbox'
import { CopyButton } from './copy-button'
import { Field } from './field'
import { Input } from './input'
import { Label } from './label'
import { RadioGroup, RadioGroupItem } from './radio-group'
import { ResponsiveMenu, ResponsiveMenuItem } from './responsive-menu'
import { Skeleton } from './skeleton'
import { Switch } from './switch'
import { Tabs, TabsContent, TabsList, TabsTrigger, type TabsLook } from './tabs'
import { Textarea } from './textarea'
import { ToastProvider } from './toast'

/** As in the app: Base UI under `CSPProvider disableStyleElements` (ADR-0071). */
function renderKit(ui: ReactElement, options: { locale?: 'en' | 'ar' } = {}) {
  return renderWithProviders(<CSPProvider disableStyleElements>{ui}</CSPProvider>, options)
}

describe('Checkbox (Base UI)', () => {
  it('is named by the label around it, toggles by click and Space, and reports the new value', async () => {
    const user = userEvent.setup()
    const onCheckedChange = vi.fn()
    renderKit(
      <Label>
        <Checkbox onCheckedChange={onCheckedChange} />
        Watch this memo
      </Label>,
    )
    const box = screen.getByRole('checkbox', { name: 'Watch this memo' })
    expect(box).not.toBeChecked()
    await user.click(box)
    expect(box).toBeChecked()
    expect(onCheckedChange).toHaveBeenLastCalledWith(true, expect.anything())
    await user.keyboard(' ')
    expect(box).not.toBeChecked()
    // The label is a target too.
    await user.click(screen.getByText('Watch this memo'))
    expect(box).toBeChecked()
  })

  it('is controlled by `checked` and cannot change while disabled', async () => {
    const user = userEvent.setup()
    function Controlled() {
      const [on, setOn] = useState(true)
      return (
        <>
          <Label>
            <Checkbox checked={on} onCheckedChange={setOn} />
            Controlled
          </Label>
          <Label>
            <Checkbox disabled />
            Disabled
          </Label>
        </>
      )
    }
    renderKit(<Controlled />)
    const controlled = screen.getByRole('checkbox', { name: 'Controlled' })
    expect(controlled).toBeChecked()
    await user.click(controlled)
    expect(controlled).not.toBeChecked()
    const disabled = screen.getByRole('checkbox', { name: 'Disabled' })
    await user.click(disabled)
    expect(disabled).not.toBeChecked()
    expect(disabled).toHaveAttribute('aria-disabled', 'true')
  })

  it('is a 16 px box with a 24 px target and a 44 px one on touch screens', () => {
    renderKit(<Checkbox aria-label="Box" />)
    const classes = screen.getByRole('checkbox', { name: 'Box' }).className.split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['size-4', 'after:-inset-1', 'touch:after:-inset-3.5']))
  })
})

describe('Switch (Base UI)', () => {
  it('is a switch named by its label that toggles by click and Space', async () => {
    const user = userEvent.setup()
    const onCheckedChange = vi.fn()
    renderKit(
      <Label>
        <Switch onCheckedChange={onCheckedChange} />
        Email me
      </Label>,
    )
    const toggle = screen.getByRole('switch', { name: 'Email me' })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    expect(toggle).toBeChecked()
    await user.keyboard(' ')
    expect(toggle).not.toBeChecked()
    expect(onCheckedChange).toHaveBeenCalledTimes(2)
  })
})

describe('RadioGroup (Base UI)', () => {
  function Attend({ onValueChange }: { onValueChange?: (value: unknown) => void }) {
    return (
      <>
        <button type="button">Before</button>
        <div id="attend">Will you attend?</div>
        <RadioGroup aria-labelledby="attend" defaultValue="online" {...(onValueChange ? { onValueChange } : {})}>
          {['In person', 'Online', 'Send apologies'].map((name) => (
            <Label key={name}>
              <RadioGroupItem value={name === 'Online' ? 'online' : name} />
              {name}
            </Label>
          ))}
        </RadioGroup>
        <button type="button">After</button>
      </>
    )
  }

  it('is one Tab stop; arrow keys move and choose; Tab leaves the group', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    renderKit(<Attend onValueChange={onValueChange} />)
    expect(screen.getByRole('radiogroup', { name: 'Will you attend?' })).toBeInTheDocument()
    const online = screen.getByRole('radio', { name: 'Online' })
    expect(online).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Before' }))
    await user.tab()
    expect(online).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const apologies = screen.getByRole('radio', { name: 'Send apologies' })
    expect(apologies).toHaveFocus()
    expect(apologies).toBeChecked()
    expect(online).not.toBeChecked()
    expect(onValueChange).toHaveBeenLastCalledWith('Send apologies', expect.anything())
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(screen.getByRole('radio', { name: 'In person' })).toBeChecked()
    await user.tab()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  })

  it('chooses by clicking the label', async () => {
    const user = userEvent.setup()
    renderKit(<Attend />)
    await user.click(screen.getByText('In person'))
    expect(screen.getByRole('radio', { name: 'In person' })).toBeChecked()
  })
})

describe('Tabs (Base UI, three looks)', () => {
  function Sections({ look }: { look: TabsLook }) {
    return (
      <Tabs defaultValue="overview">
        <TabsList look={look} aria-label="Memo sections">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="notes">Note sheet</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">Overview panel</TabsContent>
        <TabsContent value="notes">Notes panel</TabsContent>
        <TabsContent value="history">History panel</TabsContent>
      </Tabs>
    )
  }

  for (const look of ['underline', 'segmented', 'pills'] as const) {
    it(`${look}: arrow keys move between tabs and show their panel; Home and End go to the ends`, async () => {
      const user = userEvent.setup()
      renderKit(<Sections look={look} />)
      const list = screen.getByRole('tablist', { name: 'Memo sections' })
      expect(list).toHaveAttribute('data-look', look)
      const overview = screen.getByRole('tab', { name: 'Overview' })
      expect(overview).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tabpanel')).toHaveTextContent('Overview panel')
      await user.click(overview)
      await user.keyboard('{ArrowRight}')
      const notes = screen.getByRole('tab', { name: 'Note sheet' })
      expect(notes).toHaveFocus()
      expect(notes).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tabpanel')).toHaveTextContent('Notes panel')
      await user.keyboard('{End}')
      expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus()
      expect(screen.getByRole('tabpanel')).toHaveTextContent('History panel')
      await user.keyboard('{Home}')
      expect(overview).toHaveFocus()
      await user.keyboard('{ArrowLeft}')
      // Wraps around to the last tab.
      expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus()
    })
  }

  it('follows the reading direction: in Arabic the left arrow moves forward', async () => {
    const user = userEvent.setup()
    renderKit(
      <div dir="rtl">
        <Sections look="underline" />
      </div>,
      { locale: 'ar' },
    )
    await user.click(screen.getByRole('tab', { name: 'Overview' }))
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Note sheet' })).toHaveFocus()
  })

  it('the underline list wraps instead of widening the page (WCAG 1.4.10); pills scroll in one row', () => {
    renderKit(
      <>
        <Sections look="underline" />
        <Sections look="pills" />
      </>,
    )
    const [underline, pills] = screen.getAllByRole('tablist')
    expect(underline).toHaveClass('flex-wrap')
    expect(pills).toHaveClass('overflow-x-auto')
  })

  it('pills: once the fonts are in, the chosen pill is lined up again from the row’s start, whenever they came', async () => {
    let fontsIn: (() => void) | undefined
    const ready = new Promise<void>((resolve) => {
      fontsIn = resolve
    })
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } })
    // jsdom has no layout: a 300 px row of 500 px, the chosen pill (History) at 350–420 px from its start.
    const rect = (left: number, width: number) => DOMRect.fromRect({ x: left, y: 0, width, height: 32 })
    const width = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500)
    const client = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
    const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.getAttribute('role') === 'tablist') return rect(0, 300)
      return this.hasAttribute('data-active') ? rect(350 - this.parentElement!.scrollLeft, 70) : rect(0, 0)
    })
    try {
      renderKit(
        <Tabs defaultValue="history">
          <TabsList look="pills" aria-label="Memo sections">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
        </Tabs>,
      )
      const row = screen.getByRole('tablist', { name: 'Memo sections' })
      // Measured in the fallback font, the row was left elsewhere.
      row.scrollLeft = 37
      fontsIn?.()
      await waitFor(() => {
        expect(row.scrollLeft).toBe(120)
      })
    } finally {
      width.mockRestore()
      client.mockRestore()
      box.mockRestore()
      Reflect.deleteProperty(document, 'fonts')
    }
  })
})

describe('Field with the kit controls', () => {
  it('labels an Input and announces its hint and error', () => {
    renderKit(
      <Field label="Amount" hint="In BDT" error="Required." required>
        {(p) => <Input {...p} />}
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: 'Amount' })
    expect(input).toHaveAccessibleDescription('In BDT Required.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toBeRequired()
  })

  it('labels a Textarea, and a Checkbox through its hidden input', async () => {
    const user = userEvent.setup()
    renderKit(
      <>
        <Field label="Remark" optionalLabel="(optional)">
          {(p) => <Textarea {...p} rows={4} />}
        </Field>
        <Field label="Confidential" hint="Only the approvers see it.">
          {(p) => <Checkbox {...p} />}
        </Field>
      </>,
    )
    const remark = screen.getByRole('textbox', { name: 'Remark (optional)' })
    expect(remark).toHaveAttribute('rows', '4')
    const box = screen.getByRole('checkbox', { name: 'Confidential' })
    expect(box).toHaveAccessibleDescription('Only the approvers see it.')
    await user.click(screen.getByText('Confidential'))
    expect(box).toBeChecked()
  })
})

describe('Badge, StatusPill, Alert, Skeleton', () => {
  it('a badge says its status in words, with its tone and icon; overdue is pale red', () => {
    renderKit(
      <>
        <Badge tone="overdue">Overdue 1 day</Badge>
        <Badge tone="muted">Recommended</Badge>
        <StatusPill tone="blue" data-rag="BLUE">
          Marked done
        </StatusPill>
      </>,
    )
    const overdue = screen.getByText('Overdue 1 day')
    expect(overdue).toHaveAttribute('data-tone', 'overdue')
    expect(overdue).toHaveClass('bg-status-danger-bg', 'text-status-danger-fg')
    expect(overdue.querySelector('svg')).not.toBeNull()
    expect(screen.getByText('Recommended').querySelector('svg')).toBeNull()
    const pill = screen.getByText('Marked done')
    expect(pill).toHaveAttribute('data-rag', 'BLUE')
    expect(pill.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('a refusal is an alert with its title and description; a skeleton is hidden from assistive technology', async () => {
    const { container } = renderKit(
      <>
        <Alert variant="destructive">
          <AlertTitle>Not done</AlertTitle>
          <AlertDescription>The memo changed meanwhile.</AlertDescription>
        </Alert>
        <Skeleton className="h-4" />
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Not doneThe memo changed meanwhile.')
    expect(container.querySelector('[data-slot="skeleton"]')).toHaveAttribute('aria-hidden', 'true')
    await expectNoA11yViolations(container)
  })
})

describe('ResponsiveMenu with words on its trigger (redesign E09 T1)', () => {
  function Triage({ onAction }: { onAction: (action: string) => void }) {
    return (
      <ResponsiveMenu text="Triage" label="Triage P-2026-014">
        <ResponsiveMenuItem
          onSelect={() => {
            onAction('accept')
          }}
        >
          Accept
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() => {
            onAction('defer')
          }}
        >
          Defer
        </ResponsiveMenuItem>
      </ResponsiveMenu>
    )
  }

  it('on desktop is an outline button with its words and ▾, named by its label, opening a menu named by it', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    const { container } = renderKit(<Triage onAction={onAction} />)
    const trigger = screen.getByRole('button', { name: 'Triage P-2026-014' })
    expect(trigger).toHaveTextContent(/^Triage$/)
    expect(trigger.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(trigger.className.split(/\s+/)).toEqual(expect.arrayContaining(['border', 'min-h-7']))
    await expectNoA11yViolations(container)
    trigger.focus()
    await user.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    expect(menu).toHaveAttribute('aria-labelledby', trigger.id)
    await user.click(within(menu).getByRole('menuitem', { name: 'Defer' }))
    expect(onAction).toHaveBeenCalledWith('defer')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })

  it('takes the room size: 44 px', () => {
    renderKit(
      <ResponsiveMenu text="Triage" label="Triage P-2026-014" size="room">
        <ResponsiveMenuItem onSelect={vi.fn()}>Accept</ResponsiveMenuItem>
      </ResponsiveMenu>,
    )
    expect(screen.getByRole('button', { name: 'Triage P-2026-014' }).className.split(/\s+/)).toContain('min-h-11')
  })

  it('on a phone opens a bottom sheet titled by its label, and focus comes back to the trigger', async () => {
    media.phone = true
    const user = userEvent.setup()
    const onAction = vi.fn()
    const { container } = renderKit(<Triage onAction={onAction} />)
    const trigger = screen.getByRole('button', { name: 'Triage P-2026-014' })
    expect(trigger).toHaveTextContent(/^Triage$/)
    await user.click(trigger)
    const sheet = await screen.findByRole('dialog', { name: 'Triage P-2026-014' })
    expect(sheet).toHaveAttribute('data-swipe-direction', 'down')
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Accept', 'Defer', 'Close'])
    await expectNoA11yViolations(container)
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(onAction).toHaveBeenCalledWith('accept')
  })
})

describe('text-room (redesign E09 T1)', () => {
  it('is a font size to cn(): a colour beside it keeps it, another size replaces it', () => {
    expect(cn('text-room', 'text-muted-foreground')).toBe('text-room text-muted-foreground')
    expect(cn('text-sm', 'text-room')).toBe('text-room')
    expect(cn('text-room', 'text-lg')).toBe('text-lg')
  })
})

describe('CopyButton (redesign E06 T1)', () => {
  const words = { label: 'Copy all', copied: 'Copied.', failed: 'Could not copy. Select the codes and copy them.' }

  it('puts the value on the clipboard, says "Copied" politely, keeps its name and the focus, and passes axe', async () => {
    const user = userEvent.setup()
    const { container } = renderKit(<CopyButton value={() => 'AAAAA-BBBBB\nCCCCC-DDDDD'} {...words} />)
    const button = screen.getByRole('button', { name: 'Copy all' })
    const said = screen.getByRole('status')
    expect(said).toHaveAttribute('aria-live', 'polite')
    expect(said).toHaveTextContent('')
    await user.click(button)
    expect(await navigator.clipboard.readText()).toBe('AAAAA-BBBBB\nCCCCC-DDDDD')
    await waitFor(() => {
      expect(said).toHaveTextContent('Copied.')
    })
    expect(button).toHaveAccessibleName('Copy all')
    expect(button).toHaveAttribute('data-copied')
    expect(button).toHaveFocus()
    await expectNoA11yViolations(container)
  })

  it('with only its icon is still named by its label', () => {
    renderKit(<CopyButton value="JBSW Y3DP EHPK 3PXP" iconOnly {...words} label="Copy the key" />)
    const button = screen.getByRole('button', { name: 'Copy the key' })
    expect(button).toHaveTextContent('')
  })

  it('says so when the browser refuses, without the tick', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'))
    renderKit(<CopyButton value="x" {...words} />)
    const button = screen.getByRole('button', { name: 'Copy all' })
    await user.click(button)
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Could not copy. Select the codes and copy them.')
    })
    expect(button).not.toHaveAttribute('data-copied')
  })

  it('with `toast` says it once, in the toast, on a page that confirms with toasts', async () => {
    const user = userEvent.setup()
    renderKit(
      <ToastProvider>
        <CopyButton value="x" toast {...words} />
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Copy all' }))
    expect(await screen.findByText('Copied.')).toBeInTheDocument()
    expect(screen.getAllByText('Copied.')).toHaveLength(1)
  })
})
