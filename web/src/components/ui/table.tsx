// The kit's Table parts (redesign E02 T1): shadcn's (shadcn@4.23.1 add table, style base-nova) with the Rules' look
// (§6): a 40 px header in muted text, 12 px cell padding, row dividers a step lighter than borders. The box scrolls
// sideways inside itself, never the page (WCAG 1.4.10), as `TableScroll` does. `DataTable` moves onto these parts in T5.
import type * as React from 'react'
import { TableScroll } from '@/components/page/TableScroll'
import { cn } from '@/lib/utils'

export function Table({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <TableScroll data-slot="table-container" className="w-full">
      <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </TableScroll>
  )
}

export function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />
}

export function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />
}

export function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('border-t bg-muted/50 font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  )
}

export function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        // A selected row is a lighter --hover tint, not --active: muted text on --active is 4.3:1 (WCAG 1.4.3 wants
        // 4.5); on --hover at 60 % it is 4.8:1 in light and 6.9:1 in dark (redesign E02 T7).
        'border-b border-border/70 transition-colors hover:bg-hover aria-selected:bg-hover/60 data-[state=selected]:bg-hover/60',
        className,
      )}
      {...props}
    />
  )
}

export function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-10 px-3 text-start align-middle font-medium whitespace-nowrap text-muted-foreground [&:has([role=checkbox])]:pe-0',
        className,
      )}
      {...props}
    />
  )
}

export function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn('px-3 py-2 align-middle [&:has([role=checkbox])]:pe-0', className)}
      {...props}
    />
  )
}

/** A cell that names its row (`<th scope="row">`), with a plain cell's look. */
export function TableRowHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-row-head"
      scope="row"
      className={cn('px-3 py-2 text-start align-middle font-medium', className)}
      {...props}
    />
  )
}

export function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return (
    <caption data-slot="table-caption" className={cn('mt-3 text-sm text-muted-foreground', className)} {...props} />
  )
}
