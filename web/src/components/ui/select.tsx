// The kit's Select (redesign E02 T3): shadcn's Base UI Select (shadcn@4.23.1 add select, style base-nova), moved from
// `ui/base` and set to our density (ADR-0072): a 32 px trigger and 32 px options, 44 px on phones and touch screens,
// the global focus outline instead of shadcn's ring.
//
// For a fixed list of about 10 options or fewer (Rules §1: statuses, outcomes, periods, languages). A longer list, or
// one made of the organisation's own data, is a Combobox (`./combobox`); 2–4 choices that should stay in view are a
// RadioGroup.
//
// Keyboard (Base UI): Enter, Space or the arrows open it; the arrows move; typing a letter moves to the next option that
// starts with it; Enter chooses; Escape closes without choosing; focus goes back to the trigger.
//
// The trigger is a <button>, so a `Field`'s <label for> names it: pass the `Field`'s props to `SelectTrigger` (or to
// `SimpleSelect`). Inside one of our modal dialogs the list renders into the dialog (ModalLayer).
import { Select as SelectPrimitive } from '@base-ui/react/select'
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { useContext } from 'react'
import { cn } from '@/lib/utils'
import { roomControlClassName } from './field-size'
import { ModalLayer } from './modal-layer'

const Select = SelectPrimitive.Root

interface ClassName {
  className?: string
}

function SelectGroup({ className, ...props }: Omit<SelectPrimitive.Group.Props, 'className'> & ClassName) {
  return <SelectPrimitive.Group data-slot="select-group" className={cn('scroll-my-1 p-1', className)} {...props} />
}

function SelectValue({ className, ...props }: Omit<SelectPrimitive.Value.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn('flex min-w-0 flex-1 truncate text-start', className)}
      {...props}
    />
  )
}

/** The trigger's look, shared with the Combobox trigger: a 32 px field with a chevron (44 px with 16 px text on phones). */
export const selectTriggerClassName = cn(
  "flex min-h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-1 pe-2 ps-2.5 text-sm text-foreground whitespace-nowrap transition-colors select-none disabled:cursor-not-allowed disabled:opacity-60 data-disabled:cursor-not-allowed data-disabled:opacity-60 aria-invalid:border-destructive data-placeholder:text-muted-foreground dark:bg-input/30 dark:hover:bg-input/50 touch:min-h-11 touch:text-base [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  roomControlClassName,
)

function SelectTrigger({
  className,
  children,
  ...props
}: Omit<SelectPrimitive.Trigger.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.Trigger data-slot="select-trigger" className={cn(selectTriggerClassName, className)} {...props}>
      {children}
      {/* An icon only: Base UI's Icon puts its "▼" text inside whatever it renders unless given children. */}
      <SelectPrimitive.Icon className="flex text-muted-foreground">
        <ChevronDownIcon aria-hidden="true" className="pointer-events-none size-4" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  alignOffset = 0,
  alignItemWithTrigger = false,
  ...props
}: Omit<SelectPrimitive.Popup.Props, 'className'> &
  ClassName &
  Pick<SelectPrimitive.Positioner.Props, 'align' | 'alignOffset' | 'side' | 'sideOffset' | 'alignItemWithTrigger'>) {
  const layer = useContext(ModalLayer)
  return (
    <SelectPrimitive.Portal container={layer ?? undefined}>
      <SelectPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        alignItemWithTrigger={alignItemWithTrigger}
        className="isolate z-50"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          data-align-trigger={alignItemWithTrigger}
          className={cn(
            'relative isolate z-50 max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-md duration-100 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            className,
          )}
          {...props}
        >
          <SelectScrollUpButton />
          <SelectPrimitive.List className="p-1">{children}</SelectPrimitive.List>
          <SelectScrollDownButton />
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({ className, ...props }: Omit<SelectPrimitive.GroupLabel.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-label"
      className={cn('px-2 py-1 text-xs text-muted-foreground', className)}
      {...props}
    />
  )
}

/** One option: 32 px, 44 px on phones and touch screens; a tick on the chosen one. */
export const optionClassName =
  "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-md py-1 pe-8 ps-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-60 touch:min-h-11 touch:text-base [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

function SelectItem({ className, children, ...props }: Omit<SelectPrimitive.Item.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.Item data-slot="select-item" className={cn(optionClassName, className)} {...props}>
      <SelectPrimitive.ItemText className="flex min-w-0 flex-1 gap-2">{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator
        render={<span className="pointer-events-none absolute end-2 flex size-4 items-center justify-center" />}
      >
        <CheckIcon className="pointer-events-none" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({ className, ...props }: Omit<SelectPrimitive.Separator.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn('pointer-events-none -mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: Omit<SelectPrimitive.ScrollUpArrow.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.ScrollUpArrow
      data-slot="select-scroll-up-button"
      className={cn('top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1', className)}
      {...props}
    >
      <ChevronUpIcon className="size-4" />
    </SelectPrimitive.ScrollUpArrow>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: Omit<SelectPrimitive.ScrollDownArrow.Props, 'className'> & ClassName) {
  return (
    <SelectPrimitive.ScrollDownArrow
      data-slot="select-scroll-down-button"
      className={cn('bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1', className)}
      {...props}
    >
      <ChevronDownIcon className="size-4" />
    </SelectPrimitive.ScrollDownArrow>
  )
}

export interface SelectOption<V extends string = string> {
  value: V
  label: string
  disabled?: boolean
}

/**
 * The usual case in one element, for the sweep (T6): a fixed list of `options` with a string `value`. The props a
 * `Field` passes (`id`, `aria-describedby`, `aria-invalid`, `aria-required`) go on the trigger, so the label names it.
 * `placeholder` shows while nothing is chosen (`value` null).
 */
function SimpleSelect<V extends string>({
  id,
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  name,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  'aria-required': required,
  'aria-label': label,
  'aria-labelledby': labelledBy,
}: {
  id?: string
  value: V | null
  onValueChange: (value: V) => void
  options: readonly SelectOption<V>[]
  placeholder?: string
  disabled?: boolean
  name?: string
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-required'?: boolean | 'true' | 'false'
  'aria-label'?: string
  'aria-labelledby'?: string
}) {
  return (
    <Select<V>
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next)
      }}
      disabled={disabled}
      name={name}
    >
      <SelectTrigger
        id={id}
        className={className}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        aria-required={required}
        aria-label={label}
        aria-labelledby={labelledBy}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  SimpleSelect,
}
