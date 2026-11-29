// The kit's RadioGroup (redesign E02 T1): shadcn's Base UI RadioGroup (shadcn@4.23.1 add radio-group, style base-nova),
// for 2–4 choices that should stay visible (Rules §1). Arrow keys move and choose; Tab leaves the group. Each radio is a
// 16 px circle with a 24 px target (44 px on phones and touch screens) through an invisible ::after, named by the label
// that wraps it.
//
// API: Base UI's — `value` / `defaultValue` with `onValueChange(value)` on the group, `value` on each item.
import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import { cn } from '@/lib/utils'

export function RadioGroup({
  className,
  ...props
}: Omit<RadioGroupPrimitive.Props, 'className'> & { className?: string }) {
  return <RadioGroupPrimitive data-slot="radio-group" className={cn('grid w-full gap-2', className)} {...props} />
}

export function RadioGroupItem({
  className,
  ...props
}: Omit<RadioPrimitive.Root.Props, 'className'> & { className?: string }) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      className={cn(
        // The unchosen ring is --ring (3:1 on every surface, WCAG 1.4.11).
        'peer relative flex aspect-square size-4 shrink-0 rounded-full border border-ring bg-transparent dark:bg-input/30',
        'after:absolute after:-inset-1 touch:after:-inset-3.5',
        'data-disabled:cursor-not-allowed data-disabled:opacity-60 aria-invalid:border-destructive',
        'data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex size-full items-center justify-center"
      >
        <span className="size-1.5 rounded-full bg-primary-foreground" />
      </RadioPrimitive.Indicator>
    </RadioPrimitive.Root>
  )
}
