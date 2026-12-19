// The kit's Popover (redesign E02 T3): shadcn's Base UI Popover (shadcn@4.23.1 add popover, style base-nova), moved from
// `ui/base`. The bell, the filter pickers and the date picker open in one (Rules §1). Non-modal: the page stays usable,
// Escape and a click outside close it, and focus goes back to the trigger.
//
// Inside one of our modal dialogs the popup renders into the dialog (ModalLayer): the browser makes everything outside
// a modal <dialog> inert, so a popup in the document body could not be reached.
import { Popover as PopoverPrimitive } from '@base-ui/react/popover'
import { useContext } from 'react'
import type * as React from 'react'
import { cn } from '@/lib/utils'
import { ModalLayer } from './modal-layer'

function Popover({ ...props }: PopoverPrimitive.Root.Props) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />
}

function PopoverTrigger({ ...props }: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  align = 'center',
  alignOffset = 0,
  side = 'bottom',
  sideOffset = 4,
  anchor,
  ...props
}: Omit<PopoverPrimitive.Popup.Props, 'className'> & { className?: string } & Pick<
    PopoverPrimitive.Positioner.Props,
    'align' | 'alignOffset' | 'side' | 'sideOffset' | 'anchor'
  >) {
  const layer = useContext(ModalLayer)
  return (
    <PopoverPrimitive.Portal container={layer ?? undefined}>
      <PopoverPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        {...(anchor ? { anchor } : {})}
        className="isolate z-50"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            'z-50 flex w-72 max-w-(--available-width) origin-(--transform-origin) flex-col gap-2.5 rounded-lg border bg-popover p-2.5 text-sm text-popover-foreground shadow-md duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-start-2 data-[side=inline-start]:slide-in-from-end-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            className,
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  )
}

function PopoverHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="popover-header" className={cn('flex flex-col gap-0.5 text-sm', className)} {...props} />
}

function PopoverTitle({
  className,
  ...props
}: Omit<PopoverPrimitive.Title.Props, 'className'> & { className?: string }) {
  return <PopoverPrimitive.Title data-slot="popover-title" className={cn('font-medium', className)} {...props} />
}

function PopoverDescription({
  className,
  ...props
}: Omit<PopoverPrimitive.Description.Props, 'className'> & { className?: string }) {
  return (
    <PopoverPrimitive.Description
      data-slot="popover-description"
      className={cn('text-muted-foreground', className)}
      {...props}
    />
  )
}

export { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger }
