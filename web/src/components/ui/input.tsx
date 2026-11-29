// The kit's Input (redesign E02 T1): shadcn's Base UI Input (shadcn@4.23.1 add input, style base-nova) at our density
// (ADR-0072, Rules §4): 32 px on desktop; on phones and touch screens 40 px with 16 px text (which also keeps iOS from
// zooming into a focused field).
//
// It renders the native <input>, not Base UI's `Input`: that one is Base UI's `Field.Control`, with its own ids and
// validity tracking. The kit labels fields with our `Field` and validates with TanStack Form (E02 design §4), and a
// native input keeps every prop, ref and event the pages already pass (`form-controls` re-exports it).
import type * as React from 'react'
import { cn } from '@/lib/utils'

/** The shared look of text fields and the native select (`form-controls`) until T3 replaces it. */
export const controlClassName =
  'w-full min-w-0 min-h-8 rounded-md border border-input bg-transparent px-2.5 py-1 text-sm text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive dark:bg-input/30 touch:min-h-10 touch:text-base'

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        controlClassName,
        'file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground',
        className,
      )}
      {...props}
    />
  )
}
