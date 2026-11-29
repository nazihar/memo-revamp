// The kit's Alert (redesign E02 T1): shadcn's Alert (shadcn@4.23.1 add alert, style base-nova): a title and a
// description, with an optional icon first. `destructive` is the red alert for a problem with the whole form or a
// server refusal ("Not done", Rules §6 and §9), shown inside the dialog or above the fields, never as a toast.
//
// `role="alert"` by default, so an alert that appears is read out; pass another role (or `role={undefined}`) for one
// that is part of the page from the start.
import { cva, type VariantProps } from 'class-variance-authority'
import type * as React from 'react'
import { cn } from '@/lib/utils'

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-3 py-2.5 text-start text-sm has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        destructive:
          'border-status-danger-border bg-status-danger-bg text-status-danger-fg *:data-[slot=alert-description]:text-status-danger-fg',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Alert({
  className,
  variant,
  role = 'alert',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role={role} className={cn(alertVariants({ variant }), className)} {...props} />
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('font-semibold group-has-[>svg]/alert:col-start-2 [&_a]:underline', className)}
      {...props}
    />
  )
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        'text-sm text-muted-foreground group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_p:not(:last-child)]:mb-2',
        className,
      )}
      {...props}
    />
  )
}
