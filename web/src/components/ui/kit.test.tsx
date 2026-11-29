import { CSPProvider } from '@base-ui/react/csp-provider'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { Alert, AlertDescription, AlertTitle } from './alert'
import { Badge, StatusPill } from './badge'
import { Checkbox } from './checkbox'
import { Field } from './field'
import { Checkbox as NativeCheckbox, Input as OldInput, Textarea as OldTextarea } from './form-controls'
import { Input } from './input'
import { Label } from './label'
import { RadioGroup, RadioGroupItem } from './radio-group'
import { Skeleton } from './skeleton'
import { Switch } from './switch'
import { Tabs, TabsContent, TabsList, TabsTrigger, type TabsLook } from './tabs'
import { Textarea } from './textarea'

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

  it('the old form-controls names still work: Input and Textarea are the kit’s, Checkbox stays native', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn((e: React.ChangeEvent<HTMLInputElement>) => e.target.checked)
    renderKit(
      <>
        <OldInput aria-label="Old input" />
        <OldTextarea aria-label="Old textarea" />
        <label>
          <NativeCheckbox checked={false} onChange={onChange} />
          Native
        </label>
      </>,
    )
    expect(OldInput).toBe(Input)
    expect(OldTextarea).toBe(Textarea)
    expect(screen.getByRole('textbox', { name: 'Old input' })).toHaveAttribute('data-slot', 'input')
    const native = screen.getByRole('checkbox', { name: 'Native' })
    expect(native.tagName).toBe('INPUT')
    await user.click(native)
    expect(onChange).toHaveReturnedWith(true)
  })
})

describe('Badge, StatusPill, Alert, Skeleton', () => {
  it('a badge says its status in words, with its tone; overdue is the solid one', () => {
    renderKit(
      <>
        <Badge tone="overdue">Overdue 1 day</Badge>
        <Badge tone="muted">Recommended</Badge>
        <StatusPill tone="blue" data-rag="BLUE">
          Done, to be verified
        </StatusPill>
      </>,
    )
    const overdue = screen.getByText('Overdue 1 day')
    expect(overdue).toHaveAttribute('data-tone', 'overdue')
    expect(overdue).toHaveClass('bg-destructive')
    expect(overdue.querySelector('svg')).not.toBeNull()
    expect(screen.getByText('Recommended').querySelector('svg')).toBeNull()
    const pill = screen.getByText('Done, to be verified')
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
