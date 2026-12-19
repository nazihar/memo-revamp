// The foot of every list (owner feedback 2026-12-19): the count or a note on the left, and "Show more" (outline) on the
// right while there is more; "Try again" when the next rows failed. DataTable draws it under its rows; a list of its
// own (search results, notifications) puts it under its last row, inside the same card.
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { listFooterMessages as messages } from './list-footer-messages'

export function ListFooter({
  note,
  hasMore = false,
  loading = false,
  failed = false,
  onShowMore,
  showMoreLabel,
  className,
}: {
  /** The left side: the count or a note. */
  note?: ReactNode
  hasMore?: boolean
  loading?: boolean
  failed?: boolean
  onShowMore?: () => void
  /** In place of "Show more" ("Show earlier meetings"). */
  showMoreLabel?: string
  className?: string
}) {
  const intl = useIntl()
  return (
    <div
      data-slot="list-footer"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-3 py-2 text-sm text-muted-foreground',
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        {failed ? (
          <p role="alert" className="text-destructive">
            {intl.formatMessage(messages.moreFailed)}
          </p>
        ) : (
          note
        )}
      </div>
      {onShowMore && (hasMore || failed) ? (
        <Button variant="outline" disabled={loading} onClick={onShowMore}>
          {failed ? intl.formatMessage(messages.retry) : (showMoreLabel ?? intl.formatMessage(messages.showMore))}
        </Button>
      ) : null}
    </div>
  )
}
