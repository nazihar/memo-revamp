// The kit's Combobox (redesign E02 T3): shadcn's Base UI Combobox (shadcn@4.23.1 add combobox, style base-nova), moved
// from `ui/base`, in shadcn's "Combobox in Popup" form: the trigger is a button that shows the chosen value, and the
// search field is inside the popup. With the field on the page instead, Base UI hides the rest of the page while the
// list is open but leaves it tabbable, which axe fails (`aria-hidden-focus`, E01 research R1). With the field in a
// non-modal popup, Base UI renders neither that `aria-hidden` nor its untranslatable "Dismiss" button.
//
// For a list longer than about 10, or one made of the organisation's own data (Rules §1: memo types, workflows, roles,
// units, versions, time zones); the directory search (people, positions, units) is `features/org/PeoplePicker`, built
// on `ComboboxSelect` with the server's search instead of the built-in filter.
//
// Keyboard (Base UI): Enter, Space or the arrows open it and focus goes to the search field; typing filters; the arrows
// move through the options; Enter chooses; Escape closes without choosing; focus goes back to the trigger.
//
// Phones (below 640 px): the popup is a bottom sheet over a dimmed page (Rules §1, "a Drawer on phones"). It is the
// Combobox's own popup pinned to the bottom of the screen, not the Drawer component, so it keeps the Combobox's
// keyboard and list semantics and renders into our modal dialogs (ModalLayer) like the desktop popup.
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { CheckIcon, ChevronDownIcon, SearchIcon, XIcon } from 'lucide-react'
import { useContext, useId, useMemo, useState, type ReactNode, type Ref } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ModalLayer } from './modal-layer'
import { optionClassName, selectTriggerClassName } from './select'

interface ClassName {
  className?: string
}

const Combobox = ComboboxPrimitive.Root

function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />
}

/** The trigger: a button with the field's look and a chevron, showing the chosen value. */
function ComboboxTrigger({
  className,
  children,
  ...props
}: Omit<ComboboxPrimitive.Trigger.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      className={cn(selectTriggerClassName, className)}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate text-start">{children}</span>
      <ChevronDownIcon aria-hidden="true" className="pointer-events-none size-4 text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  )
}

/** The popup: below the trigger on desktop, a bottom sheet on phones. Put the search field first inside it. */
function ComboboxContent({
  className,
  children,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  alignOffset = 0,
  ...props
}: Omit<ComboboxPrimitive.Popup.Props, 'className'> &
  ClassName &
  Pick<ComboboxPrimitive.Positioner.Props, 'side' | 'align' | 'sideOffset' | 'alignOffset'>) {
  const layer = useContext(ModalLayer)
  return (
    <ComboboxPrimitive.Portal container={layer ?? undefined}>
      <ComboboxPrimitive.Backdrop
        data-slot="combobox-backdrop"
        className="fixed inset-0 z-50 bg-black/30 supports-[backdrop-filter]:bg-black/10 supports-[backdrop-filter]:backdrop-blur-xs sm:hidden"
      />
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        // Phones: pinned to the bottom of the screen over Base UI's computed position.
        className="isolate z-50 max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:transform-none!"
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={cn(
            'group/combobox-content relative flex max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-64 origin-(--transform-origin) flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            'max-sm:max-h-[70dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)] max-sm:data-open:slide-in-from-bottom-10 max-sm:data-open:zoom-in-100',
            className,
          )}
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

/** The search field at the top of the popup. Name it (`aria-label`): "Search people", no ellipsis (Rules §7). */
function ComboboxInput({ className, ...props }: Omit<ComboboxPrimitive.Input.Props, 'className'> & ClassName) {
  return (
    <div data-slot="combobox-search" className="flex items-center gap-2 border-b px-2.5">
      <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <ComboboxPrimitive.Input
        data-slot="combobox-input"
        className={cn(
          'min-h-9 w-full min-w-0 bg-transparent py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground touch:min-h-11 touch:text-base',
          className,
        )}
        {...props}
      />
    </div>
  )
}

function ComboboxList({ className, ...props }: Omit<ComboboxPrimitive.List.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn(
        'max-h-72 min-h-0 flex-1 scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0 max-sm:max-h-none',
        className,
      )}
      {...props}
    />
  )
}

function ComboboxItem({ className, children, ...props }: Omit<ComboboxPrimitive.Item.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.Item data-slot="combobox-item" className={cn(optionClassName, className)} {...props}>
      {children}
      <ComboboxPrimitive.ItemIndicator
        render={<span className="pointer-events-none absolute end-2 flex size-4 items-center justify-center" />}
      >
        <CheckIcon className="pointer-events-none" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
}

function ComboboxGroup({ className, ...props }: Omit<ComboboxPrimitive.Group.Props, 'className'> & ClassName) {
  return <ComboboxPrimitive.Group data-slot="combobox-group" className={cn(className)} {...props} />
}

function ComboboxLabel({ className, ...props }: Omit<ComboboxPrimitive.GroupLabel.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn('px-2 py-1.5 text-xs text-muted-foreground', className)}
      {...props}
    />
  )
}

function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
  return <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />
}

/** Shown when the filter leaves no option ("No memo types found."). */
function ComboboxEmpty({ className, ...props }: Omit<ComboboxPrimitive.Empty.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn('px-2 text-center text-sm text-muted-foreground not-empty:py-3', className)}
      {...props}
    />
  )
}

/** A polite live region for a searching list ("Searching…", "Nobody found."). */
function ComboboxStatus({ className, ...props }: Omit<ComboboxPrimitive.Status.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.Status
      data-slot="combobox-status"
      className={cn('px-3 text-sm text-muted-foreground not-empty:py-2', className)}
      {...props}
    />
  )
}

function ComboboxSeparator({ className, ...props }: Omit<ComboboxPrimitive.Separator.Props, 'className'> & ClassName) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

export interface ComboboxOption {
  value: string
  label: string
  /** A second line under the label (a person's position and unit). */
  detail?: string
  disabled?: boolean
}

/** A server search instead of the built-in filter: the text typed, and what the list says meanwhile. */
export interface ComboboxSearch {
  inputValue: string
  onInputValueChange: (text: string) => void
  /** Read out politely and shown above the options: "Type at least two letters…", "Searching…", "Nobody found.". */
  status?: ReactNode
}

/**
 * The usual case in one element, for the sweep (T6) and the directory picker: a list of `options` with a string `value`
 * (null for none). The props a `Field` passes (`id`, `aria-describedby`, `aria-invalid`, `aria-required`) go on the
 * trigger, so the label names it and the chosen value is its text.
 *
 * - `searchLabel` names the search field and is its placeholder ("Search memo types").
 * - `emptyText` shows when the filter leaves nothing ("No memo types found."); with `search` the list is the server's
 *   answer and `search.status` says why it is empty.
 * - `selected` is the chosen option when `options` may not hold it (a search's earlier answer).
 * - `clearable` puts "Clear Farah Begum" at the top of the popup while something is chosen; it empties the choice.
 * - `''` is a value like any other: an "All" option with the value `''` shows as chosen.
 * - `dir` sets the values' text direction (`ltr` for codes and time zones on an Arabic page): the chosen value, the
 *   options and the search field; the popup's layout still follows the page.
 * - `ref` is the trigger's, so a page can put focus back on it.
 */
function ComboboxSelect({
  id,
  value,
  onValueChange,
  options,
  selected,
  placeholder,
  searchLabel,
  emptyText,
  search,
  clearable = false,
  disabled,
  dir,
  ref,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  'aria-required': required,
  'aria-label': label,
  'aria-labelledby': labelledBy,
}: {
  id?: string
  value: string | null
  onValueChange: (value: string | null, option: ComboboxOption | null) => void
  options: readonly ComboboxOption[]
  selected?: ComboboxOption
  placeholder?: string
  searchLabel: string
  emptyText?: ReactNode
  search?: ComboboxSearch
  clearable?: boolean
  disabled?: boolean
  dir?: 'ltr' | 'rtl' | 'auto'
  ref?: Ref<HTMLButtonElement>
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-required'?: boolean | 'true' | 'false'
  'aria-label'?: string
  'aria-labelledby'?: string
}) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const ownId = useId()
  const triggerId = id ?? ownId
  const current = useMemo(
    () => (value === null ? null : (options.find((o) => o.value === value) ?? selected ?? null)),
    [options, selected, value],
  )
  return (
    <Combobox<ComboboxOption>
      items={options}
      value={current}
      onValueChange={(next) => {
        onValueChange(next?.value ?? null, next ?? null)
      }}
      open={open}
      onOpenChange={setOpen}
      itemToStringLabel={(o) => o.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      filter={search ? null : undefined}
      inputValue={search?.inputValue}
      onInputValueChange={
        search
          ? (text) => {
              search.onInputValueChange(text)
            }
          : undefined
      }
      disabled={disabled}
    >
      <ComboboxTrigger
        ref={ref}
        id={triggerId}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        aria-required={required}
        aria-label={label}
        aria-labelledby={labelledBy}
        className={className}
      >
        {current ? (
          <span dir={dir}>{current.label}</span>
        ) : (
          <span className="text-muted-foreground">{placeholder}</span>
        )}
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput aria-label={searchLabel} placeholder={searchLabel} dir={dir} />
        {clearable && current ? (
          // In the popup, not beside the field: the field keeps the size and look of any other.
          <div className="border-b p-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start font-normal text-muted-foreground"
              onClick={() => {
                onValueChange(null, null)
                setOpen(false)
              }}
            >
              <XIcon aria-hidden="true" />
              {intl.formatMessage(
                { id: 'combobox.clearValue', defaultMessage: 'Clear {value}' },
                { value: current.label },
              )}
            </Button>
          </div>
        ) : null}
        {search ? <ComboboxStatus>{search.status}</ComboboxStatus> : null}
        {!search && emptyText ? <ComboboxEmpty>{emptyText}</ComboboxEmpty> : null}
        <ComboboxList>
          {(option: ComboboxOption) => (
            <ComboboxItem key={option.value} value={option} disabled={option.disabled}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate" dir={dir}>
                  {option.label}
                </span>
                {option.detail ? <span className="truncate text-xs text-muted-foreground">{option.detail}</span> : null}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSelect,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
}
