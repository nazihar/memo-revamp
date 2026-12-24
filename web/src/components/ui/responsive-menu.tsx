// A row's "⋯" menu (redesign E02 T2, Rules §9 "Admin lists"): a DropdownMenu on desktop; on phones (below 640 px) a
// bottom sheet titled "Actions for …" with one full-width button per action and Close (the committee boards' phone
// pattern). The trigger is the ⋯ icon button, named by [label]; with [text] it is an outline button with words and ▾
// ("Triage ▾" on a paper's row, redesign E09 T1), still named by [label] ("Triage P-2026-014"), which titles the sheet.
import { Check, ChevronDown, Ellipsis } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import type { ButtonSize } from './button-size'
import { Drawer, DrawerClose, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from './drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu'
import { usePhone } from '@/lib/use-media-query'

/** On a phone, the sheet's way to close itself before an action runs; null in the desktop menu. */
const SheetClose = createContext<(() => void) | null>(null)

export function ResponsiveMenu({
  id,
  label,
  text,
  size,
  outline = false,
  warn = false,
  disabled,
  align = 'end',
  className,
  triggerClassName,
  children,
}: {
  /** The trigger's id, for pages that put focus back on a row's menu by id (the agenda builder). */
  id?: string
  /** "Actions for Managing Director": the trigger's accessible name and the phone sheet's title. */
  label: string
  /**
   * The trigger's words ("Triage"), shown with ▾ in place of ⋯. [label] starts with them, so the name says what the
   * eye reads (WCAG 2.5.3).
   */
  text?: string
  /**
   * The trigger's size: for ⋯ `icon-sm` (28 px, in tables, Rules §4; the default), `icon` or `icon-lg`; for words `sm` (the
   * default), `default` or `room` (44 px, the committee room). 44 px on touch screens either way.
   */
  size?: Extract<ButtonSize, 'icon' | 'icon-sm' | 'icon-lg' | 'sm' | 'default' | 'room'>
  /**
   * An outlined ⋯, beside a page's other outlined buttons (a page header, a decision bar), so it reads as a button;
   * ghost in tables and lists (Rules §4). A trigger with words is always outlined.
   */
  outline?: boolean
  /** Words in the amber of something still to fill in ("Set the time" on an agenda's row). */
  warn?: boolean
  disabled?: boolean
  align?: 'start' | 'center' | 'end'
  /** The desktop menu's popup. */
  className?: string
  /** The trigger's own classes (its width, in a form). */
  triggerClassName?: string
  /** `ResponsiveMenuItem`s and `ResponsiveMenuSeparator`s. */
  children: ReactNode
}) {
  const intl = useIntl()
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  // An `id` only when given: an explicit undefined would replace the id Base UI gives its trigger, and focus would no
  // longer go back to it when the menu closes.
  const trigger = (
    <Button
      {...(id === undefined ? {} : { id })}
      variant={warn ? 'return' : text === undefined && !outline ? 'ghost' : 'outline'}
      size={size ?? (text === undefined ? 'icon-sm' : 'sm')}
      disabled={disabled}
      aria-label={label}
      className={triggerClassName}
    />
  )
  const face =
    text === undefined ? (
      <Ellipsis aria-hidden="true" />
    ) : (
      <>
        {text}
        <ChevronDown aria-hidden="true" />
      </>
    )

  if (phone) {
    return (
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerTrigger render={trigger}>{face}</DrawerTrigger>
        <DrawerContent data-slot="responsive-menu">
          <DrawerHeader className="pb-2">
            <DrawerTitle className="text-lg font-semibold">{label}</DrawerTitle>
          </DrawerHeader>
          <div className="flex flex-col px-2">
            <SheetClose.Provider
              value={() => {
                setOpen(false)
              }}
            >
              {children}
            </SheetClose.Provider>
          </div>
          <DrawerFooter className="pt-3">
            <DrawerClose render={<Button variant="outline" size="lg" />}>
              {intl.formatMessage({ id: 'dialog.close', defaultMessage: 'Close' })}
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={trigger}>{face}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={className}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** One action: a menu item on desktop, a full-width button in the phone sheet (which closes before it runs). */
export function ResponsiveMenuItem({
  onSelect,
  destructive = false,
  disabled,
  current,
  className,
  children,
}: {
  onSelect: () => void
  /** The action that ends something: last, in red (Rules §9). */
  destructive?: boolean
  disabled?: boolean
  /** Given in a menu that chooses a value: whether this is the one chosen now, which has a tick. */
  current?: boolean
  className?: string
  children: ReactNode
}) {
  const close = useContext(SheetClose)
  const tick =
    current === undefined ? null : <Check aria-hidden="true" className={cn('ms-auto', !current && 'invisible')} />
  if (close) {
    return (
      <Button
        variant="ghost"
        size="lg"
        disabled={disabled}
        {...(current ? { 'aria-current': 'true' as const } : {})}
        className={cn('justify-start text-base', destructive && 'text-destructive hover:text-destructive', className)}
        onClick={() => {
          close()
          onSelect()
        }}
      >
        {children}
        {tick}
      </Button>
    )
  }
  return (
    <DropdownMenuItem
      {...(current ? { 'aria-current': 'true' as const } : {})}
      variant={destructive ? 'destructive' : 'default'}
      disabled={disabled}
      className={className}
      onSelect={onSelect}
    >
      {children}
      {tick}
    </DropdownMenuItem>
  )
}

export function ResponsiveMenuSeparator() {
  const close = useContext(SheetClose)
  return close ? <hr className="my-1 border-border" /> : <DropdownMenuSeparator />
}
