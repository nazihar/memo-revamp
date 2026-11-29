// The old form controls, kept importable until E02's sweep moves every page to the kit (removed in T7).
// - `Input` and `Textarea` are the kit's (same native props).
// - `Select` stays the native <select> until T3's Select and Combobox replace it page by page.
// - `Checkbox` stays native: pages pass `checked` with an `onChange` that reads `event.target.checked`, while the kit's
//   Checkbox (Base UI, `./checkbox`) takes `onCheckedChange(checked)`. The sweep moves each page over.
import type * as React from 'react'
import { cn } from '@/lib/utils'
import { controlClassName } from './input'

export { Input } from './input'
export { Textarea } from './textarea'

export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(controlClassName, 'pe-8', className)} {...props} />
}

/**
 * A 16 px box. Its target is the label that wraps it, or the 24 px of space around it (WCAG 2.5.8's spacing exception);
 * axe's `target-size` rule checks both on every e2e page.
 */
export function Checkbox({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) {
  return <input type="checkbox" data-slot="checkbox" className={cn('size-4 accent-primary', className)} {...props} />
}
