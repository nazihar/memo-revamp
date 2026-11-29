// The kit's Label (redesign E02 T1): shadcn's (shadcn@4.23.1 add label, style base-nova), a native <label>. `Field`
// uses it; a Checkbox, Switch or radio wrapped in one takes it as its name (Base UI finds the enclosing label).
import type * as React from 'react'
import { cn } from '@/lib/utils'

export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn(
        'flex items-center gap-2 text-sm leading-snug font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
        className,
      )}
      {...props}
    />
  )
}
