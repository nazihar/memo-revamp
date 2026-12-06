import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './button'
import { ButtonSizeContext } from './button-size'

/** The class list as a set, so `min-h-11` is not found inside `touch:min-h-11`. */
function classes(name: string): string[] {
  return screen.getByRole('button', { name }).className.split(/\s+/)
}

describe('Button sizes (ADR-0072, Rules §4)', () => {
  it('is 32 px by default, 28 px small, 36 px large, 44 px in the room, with icon squares of 32 and 28 px', () => {
    render(
      <>
        <Button>Default</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button size="room">Room</Button>
        <Button size="icon" aria-label="Icon" />
        <Button size="icon-sm" aria-label="Small icon" />
      </>,
    )
    expect(classes('Default')).toContain('min-h-8')
    expect(classes('Small')).toContain('min-h-7')
    expect(classes('Large')).toContain('min-h-9')
    expect(classes('Room')).toEqual(expect.arrayContaining(['min-h-11', 'text-base']))
    expect(classes('Icon')).toContain('size-8')
    expect(classes('Small icon')).toContain('size-7')
  })

  it('wraps a room button’s label inside its box rather than push a 320 px page sideways (E10 T2)', () => {
    render(<Button size="room">Ask someone else for comments…</Button>)
    const room = classes('Ask someone else for comments…')
    expect(room).toEqual(expect.arrayContaining(['max-w-full', 'whitespace-normal']))
    expect(room).not.toContain('whitespace-nowrap')
  })

  it('grows every size to the 44 px touch target on phones and touch screens', () => {
    render(
      <>
        <Button>Default</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button size="icon" aria-label="Icon" />
        <Button size="icon-sm" aria-label="Small icon" />
      </>,
    )
    for (const name of ['Default', 'Small', 'Large']) {
      expect(classes(name)).toEqual(expect.arrayContaining(['touch:min-h-11', 'touch:min-w-11']))
    }
    for (const name of ['Icon', 'Small icon']) expect(classes(name)).toContain('touch:size-11')
  })

  it('takes its surface size when it sets none, and keeps a size it sets', () => {
    render(
      <ButtonSizeContext.Provider value="lg">
        <Button>Inherited</Button>
        <Button size="icon" aria-label="Own size" />
      </ButtonSizeContext.Provider>,
    )
    expect(classes('Inherited')).toContain('min-h-9')
    expect(classes('Inherited')).not.toContain('min-h-8')
    expect(classes('Own size')).toContain('size-8')
  })

  it('lets a page class win over the size (tailwind-merge)', () => {
    render(<Button className="min-h-10">Override</Button>)
    expect(classes('Override')).toContain('min-h-10')
    expect(classes('Override')).not.toContain('min-h-8')
  })
})

describe('Button on Base UI (redesign E02 T1)', () => {
  it('is a native button that never submits by accident, and submits when it says so', () => {
    render(
      <form noValidate>
        <Button>Plain</Button>
        <Button type="submit">Send</Button>
      </form>,
    )
    expect(screen.getByRole('button', { name: 'Plain' })).toHaveAttribute('type', 'button')
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('type', 'submit')
  })

  it('draws its look on a link with `render`, which stays a link', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn((e: MouseEvent) => {
      e.preventDefault()
    })
    render(
      <Button
        variant="outline"
        size="sm"
        render={
          <a
            href="/memos"
            onClick={(e) => {
              onClick(e.nativeEvent)
            }}
          />
        }
      >
        All memos
      </Button>,
    )
    const link = screen.getByRole('link', { name: 'All memos' })
    expect(link).toHaveAttribute('href', '/memos')
    expect(link).not.toHaveAttribute('role')
    expect(link).toHaveAttribute('data-slot', 'button')
    expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-7', 'border']))
    expect(screen.queryByRole('button')).toBeNull()
    await user.click(link)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('draws on the element `render` gives, keeping its own role and its content when the Button has none', () => {
    render(
      <>
        <Button size="lg" className="w-full" render={<a href="/help" />}>
          Help
        </Button>
        <Button render={<a href="/open">Open</a>} />
      </>,
    )
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('data-slot', 'button')
    const link = screen.getByRole('link', { name: 'Help' })
    expect(link).not.toHaveAttribute('type')
    expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-9', 'w-full']))
  })

  it('takes its surface size through `render` too', () => {
    render(
      <ButtonSizeContext.Provider value="lg">
        <Button render={<a href="/a" />}>Rendered</Button>
        <Button render={<a href="/b" />}>Child</Button>
      </ButtonSizeContext.Provider>,
    )
    expect(screen.getByRole('link', { name: 'Rendered' }).className.split(/\s+/)).toContain('min-h-9')
    expect(screen.getByRole('link', { name: 'Child' }).className.split(/\s+/)).toContain('min-h-9')
  })

  it('makes a real button of another element with `nativeButton={false}`', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <Button render={<span />} nativeButton={false} onClick={onClick}>
        Span
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Span' })
    expect(button.tagName).toBe('SPAN')
    button.focus()
    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('is disabled natively', () => {
    render(<Button disabled>Off</Button>)
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()
  })
})
