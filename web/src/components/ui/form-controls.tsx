// Native form controls at the compact density (ADR-0072, Rules §4): 32 px on desktop; on phones and touch screens 40 px
// with 16 px text (which also keeps iOS from zooming into a focused field). Native elements keep keyboard, autofill and
// screen-reader behaviour.
import type * as React from 'react'
import { cn } from '@/lib/utils'

const control =
  'w-full min-h-8 rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground disabled:opacity-60 aria-invalid:border-destructive touch:min-h-10 touch:text-base'

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(control, className)} {...props} />
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(control, 'py-1.5 leading-relaxed', className)} {...props} />
}

export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(control, 'pe-8', className)} {...props} />
}

/**
 * A 16 px box. Its target is the label that wraps it, or the 24 px of space around it (WCAG 2.5.8's spacing exception);
 * axe's `target-size` rule checks both on every e2e page.
 */
export function Checkbox({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) {
  return <input type="checkbox" data-slot="checkbox" className={cn('size-4 accent-primary', className)} {...props} />
}
