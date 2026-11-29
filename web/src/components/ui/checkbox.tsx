// The kit's Checkbox (redesign E02 T1): shadcn's Base UI Checkbox (shadcn@4.23.1 add checkbox, style base-nova). A
// 16 px box (Rules §4: 4 px corners) whose target is 24 px (WCAG 2.5.8) and 44 px on phones and touch screens, through
// an invisible ::after; a label that wraps it (or a `Field`) is its name and a target too.
//
// API: Base UI's — `checked` / `defaultChecked` with `onCheckedChange(checked)`. The old native one in
// `form-controls` (`onChange` with the event) stays for the pages until the sweep moves them.
import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox'
import { CheckIcon, MinusIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Checkbox({
  className,
  ...props
}: Omit<CheckboxPrimitive.Root.Props, 'className'> & { className?: string }) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // The unticked border is --ring, the grey that keeps 3:1 on every surface (WCAG 1.4.11; --input does not).
        'peer relative flex size-4 shrink-0 items-center justify-center rounded-xs border border-ring bg-transparent transition-colors',
        'after:absolute after:-inset-1 touch:after:-inset-3.5',
        'data-disabled:cursor-not-allowed data-disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30',
        'data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground',
        'data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        {props.indeterminate ? <MinusIcon aria-hidden="true" /> : <CheckIcon aria-hidden="true" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
