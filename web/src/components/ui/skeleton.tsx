// The kit's Skeleton (redesign E02 T1): shadcn's (shadcn@4.23.1 add skeleton, style base-nova). A placeholder in the
// shape of what is loading (Rules §6: skeletons, not spinners), hidden from assistive technology: the region around it
// says "Loading".
import type * as React from 'react'
import { cn } from '@/lib/utils'

export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', className)}
      {...props}
    />
  )
}
