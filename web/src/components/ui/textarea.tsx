// The kit's Textarea (redesign E02 T1): shadcn's Base UI Textarea (shadcn@4.23.1 add textarea, style base-nova) at our
// density. Not `field-sizing: content` as shadcn ships it: that would ignore the `rows` the pages set for remarks and
// notes; the person can still drag it taller.
import type * as React from 'react'
import { cn } from '@/lib/utils'
import { textareaControlClassName } from './input'

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(textareaControlClassName, 'py-1.5 leading-relaxed', className)}
      {...props}
    />
  )
}
