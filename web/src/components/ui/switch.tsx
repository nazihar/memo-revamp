// The kit's Switch (redesign E02 T1): shadcn's Base UI Switch (shadcn@4.23.1 add switch, style base-nova), for a
// setting that takes effect at once (Rules §1, §9: personal preferences save as they change). 18 × 32 px; its target
// is 24 px high on desktop and 44 px on phones and touch screens, through an invisible ::after.
//
// Off, the track is --ring (3:1 against every surface, WCAG 1.4.11) with a thumb in the page colour; on, it is the
// primary colour with a thumb in the primary's text colour. The thumb's side follows the direction (right-to-left).
import { Switch as SwitchPrimitive } from '@base-ui/react/switch'
import { cn } from '@/lib/utils'

export function Switch({
  className,
  ...props
}: Omit<SwitchPrimitive.Root.Props, 'className'> & { className?: string }) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer group/switch relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-transparent transition-colors',
        'after:absolute after:-inset-x-1 after:-inset-y-[3px] touch:after:-inset-x-1.5 touch:after:-inset-y-[13px]',
        'data-checked:bg-primary data-unchecked:bg-ring aria-invalid:border-destructive',
        'data-disabled:cursor-not-allowed data-disabled:opacity-60',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-4 rounded-full transition-transform',
          'data-unchecked:translate-x-0 data-unchecked:bg-background data-checked:bg-primary-foreground',
          'data-checked:translate-x-[calc(100%-2px)] rtl:data-checked:-translate-x-[calc(100%-2px)]',
        )}
      />
    </SwitchPrimitive.Root>
  )
}
