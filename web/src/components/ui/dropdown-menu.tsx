// From the shadcn CLI (shadcn@4.23.1 add dropdown-menu, style base-nova, Base UI); ours to edit (ADR-0071, redesign
// E02 T2). The exports and props are the ones our pages used with the Radix menu before it, so they did not change:
// - `asChild` on the trigger and on an item is kept (Radix's way): the one child element becomes the trigger or the
//   item, through Base UI's `render`. New code passes `render={<Button … />}` directly; T7 can drop `asChild`.
// - An item's `onSelect` runs when it is chosen (click, Enter or Space), as Radix's did; `event.preventDefault()` in it
//   keeps the menu open.
// - Menus are modal, Base UI's default (the Radix menus were not, for the CSP): while one is open the page does not
//   scroll and a press outside only closes it. A non-modal Base UI menu leaves its focus guards (aria-hidden, tabindex
//   0) beside the trigger, which axe reports as aria-hidden-focus in the browser.
// - A radio item closes the menu when chosen, as Radix's did (Base UI keeps it open by default).
// Keyboard: Enter, Space or ArrowDown opens, arrows move, Escape closes and focus goes back to the trigger.
import { Menu as MenuPrimitive } from '@base-ui/react/menu'
import { Children, createContext, isValidElement, useContext, useRef, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ModalLayer } from './modal-layer'

/** Where an item's handler moved focus, for the menu to put it back there once it has closed (DropdownMenuContent). */
const FocusAsked = createContext<(element: HTMLElement) => void>(() => undefined)

/** The element `asChild` passes to Base UI's `render`, or the `render` given. */
function renderOf(asChild: boolean | undefined, children: ReactNode, render: unknown) {
  if (!asChild) return { render, children }
  const child: unknown = Children.only(children)
  if (!isValidElement(child)) throw new Error('asChild takes one element')
  return { render: child, children: undefined }
}

export function DropdownMenu(props: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

export function DropdownMenuTrigger({
  asChild,
  children,
  render,
  ...props
}: MenuPrimitive.Trigger.Props & { asChild?: boolean }) {
  const parts = renderOf(asChild, children, render)
  // Base UI knows its trigger by `id`; one set on the element given (the agenda builder's row menus, which focus moves
  // back to by id) must reach Base UI too, or the element's id replaces Base UI's and the menu no longer opens.
  const own = isValidElement<{ id?: string }>(parts.render) ? parts.render.props.id : undefined
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      render={parts.render as MenuPrimitive.Trigger.Props['render']}
      {...(own === undefined ? {} : { id: own })}
      {...props}
    >
      {parts.children}
    </MenuPrimitive.Trigger>
  )
}

export function DropdownMenuContent({
  align = 'center',
  alignOffset = 0,
  side = 'bottom',
  sideOffset = 4,
  className,
  ...props
}: Omit<MenuPrimitive.Popup.Props, 'className'> & {
  className?: string
} & Pick<MenuPrimitive.Positioner.Props, 'align' | 'alignOffset' | 'side' | 'sideOffset'>) {
  // Inside a modal the menu renders into it (ModalLayer). It fades in but not out: a closing menu stays mounted while
  // it fades, and Escape right after choosing an item that opens a dialog must reach that dialog (E03 T9).
  const layer = useContext(ModalLayer)
  // Where focus goes as the menu closes (Escape, a click outside, an item chosen):
  // - Where the page put it, if the chosen item's handler moved it (the agenda builder's "Papers in the order members
  //   see them."), or if the menu's button is gone with its row.
  // - Otherwise to the menu's button, at once. Base UI would do it a moment later, after the page's own effects, and so
  //   take focus back from a page that moves it as the menu closes; so it is told to leave focus alone.
  // - Inside a modal, Base UI's dialog takes focus to its own popup a moment after that; for a short while after the menu
  //   closes, the button takes it again whenever the dialog's popup gets it.
  const popup = useRef<HTMLDivElement | null>(null)
  const triggerId = useRef<string | null>(null)
  const attach = (node: HTMLDivElement | null) => {
    popup.current = node
    if (node) triggerId.current = node.getAttribute('aria-labelledby')
  }
  const chosen = useRef<HTMLElement | null>(null)
  const ask = (element: HTMLElement) => {
    chosen.current = element
  }
  const finalFocus = () => {
    const trigger = triggerId.current ? document.getElementById(triggerId.current) : null
    const active = document.activeElement
    const moved =
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== layer &&
      !popup.current?.contains(active) &&
      !active.hasAttribute('data-base-ui-focus-guard')
    // The element an item's handler focused while the menu was open, which the open menu took focus back from.
    const asked = chosen.current?.isConnected ? chosen.current : null
    chosen.current = null
    if (moved) return false
    const target = asked ?? (trigger?.isConnected ? trigger : null)
    if (!target) return false
    target.focus({ preventScroll: true })
    if (layer) {
      const keep = (event: FocusEvent) => {
        if (event.target === layer && target.isConnected) target.focus({ preventScroll: true })
      }
      layer.addEventListener('focusin', keep)
      window.setTimeout(() => {
        layer.removeEventListener('focusin', keep)
      }, 400)
    }
    return false
  }
  return (
    <FocusAsked.Provider value={ask}>
      <MenuPrimitive.Portal container={layer ?? undefined}>
        <MenuPrimitive.Positioner
          className="isolate z-50 outline-none"
          align={align}
          alignOffset={alignOffset}
          side={side}
          sideOffset={sideOffset}
        >
          <MenuPrimitive.Popup
            data-slot="dropdown-menu-content"
            ref={attach}
            finalFocus={finalFocus}
            className={cn(
              'max-h-(--available-height) min-w-40 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-card p-1 text-card-foreground shadow-md outline-none',
              'transition-opacity duration-100 data-starting-style:opacity-0',
              className,
            )}
            {...props}
          />
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </FocusAsked.Provider>
  )
}

export function DropdownMenuGroup(props: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
}

/** A heading inside the menu (the menu's purpose, the signed-in person); not an item. */
export function DropdownMenuLabel({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="dropdown-menu-label" className={cn('px-2 py-1.5 text-sm font-semibold', className)} {...props} />
  )
}

const item = [
  'relative flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none touch:min-h-11',
  'focus:bg-accent focus:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground',
  'data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  'data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:text-destructive',
]

export function DropdownMenuItem({
  asChild,
  children,
  render,
  className,
  variant = 'default',
  onSelect,
  onClick,
  ...props
}: Omit<MenuPrimitive.Item.Props, 'className'> & {
  className?: string
  asChild?: boolean
  /** Radix's name for choosing the item; runs after `onClick`. */
  onSelect?: (event: Event) => void
  /** `destructive`: the item that ends something, last and in red (Rules §9). */
  variant?: 'default' | 'destructive'
}) {
  const parts = renderOf(asChild, children, render)
  const ask = useContext(FocusAsked)
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      render={parts.render as MenuPrimitive.Item.Props['render']}
      className={cn(item, className)}
      onClick={(event) => {
        onClick?.(event)
        if (!onSelect) return
        const before = document.activeElement
        onSelect(event.nativeEvent)
        // A handler that focuses something on the page asks for focus to go there once the menu has closed.
        const after = document.activeElement
        if (after !== before && after instanceof HTMLElement && !after.closest('[role="menu"]')) ask(after)
        if (event.nativeEvent.defaultPrevented) event.preventBaseUIHandler()
      }}
      {...props}
    >
      {parts.children}
    </MenuPrimitive.Item>
  )
}

/** A choice of one (language, theme). Radix's types: the value is a string. */
export function DropdownMenuRadioGroup({
  onValueChange,
  ...props
}: Omit<MenuPrimitive.RadioGroup.Props, 'value' | 'defaultValue' | 'onValueChange'> & {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
}) {
  return (
    <MenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
      {...(onValueChange
        ? {
            onValueChange: (value: unknown) => {
              onValueChange(String(value))
            },
          }
        : {})}
    />
  )
}

export function DropdownMenuRadioItem({
  className,
  children,
  closeOnClick = true,
  ...props
}: Omit<MenuPrimitive.RadioItem.Props, 'className'> & { className?: string }) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      closeOnClick={closeOnClick}
      className={cn(item, 'ps-8', className)}
      {...props}
    >
      <span className="absolute start-2 flex size-4 items-center justify-center">
        <MenuPrimitive.RadioItemIndicator>
          <span aria-hidden="true" className="block size-2 rounded-full bg-current" />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  )
}

export function DropdownMenuSeparator({
  className,
  ...props
}: Omit<MenuPrimitive.Separator.Props, 'className'> & { className?: string }) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

/** A submenu (the account menu's Language, redesign E03 T4): its trigger is an item that opens it to the inline end. */
export function DropdownMenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
  return <MenuPrimitive.SubmenuRoot data-slot="dropdown-menu-sub" {...props} />
}

export function DropdownMenuSubTrigger({
  className,
  ...props
}: Omit<MenuPrimitive.SubmenuTrigger.Props, 'className'> & { className?: string }) {
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="dropdown-menu-sub-trigger"
      className={cn(item, 'data-popup-open:bg-accent data-popup-open:text-accent-foreground', className)}
      {...props}
    />
  )
}

/** The submenu's popup, beside its trigger on the inline-end side, so it mirrors in right-to-left. */
export function DropdownMenuSubContent({
  align = 'start',
  alignOffset = -5,
  side = 'inline-end',
  sideOffset = 2,
  ...props
}: ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      data-slot="dropdown-menu-sub-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  )
}
