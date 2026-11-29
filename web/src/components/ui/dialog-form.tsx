// The `<form>` a Dialog can wrap its body and footer in (redesign E02 T4, ui/form-dialog): one form, so a submit button
// in the footer submits it and Enter in a field does too, on desktop and in the phone bottom sheet.
import type { ComponentProps, ReactNode } from 'react'

/** The `<form>`'s props; it is always `noValidate` (design §4). */
export type DialogForm = Omit<ComponentProps<'form'>, 'children' | 'className' | 'noValidate'>

export function DialogFormFrame({ form, children }: { form?: DialogForm; children: ReactNode }) {
  if (!form) return children
  return (
    <form noValidate {...form} className="flex min-h-0 flex-1 flex-col">
      {children}
    </form>
  )
}
