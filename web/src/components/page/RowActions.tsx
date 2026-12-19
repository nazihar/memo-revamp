import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/**
 * A row's actions (owner feedback 2026-12-19), at the row's end in every table: its ⋯ menu (`RowMenu`), or the one
 * button that is the row's own action ("Sign out", "Open"). Put it in the table's last column.
 */
export function RowActions({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="row-actions" className={cn('flex items-center justify-end gap-1', className)} {...props} />
}
