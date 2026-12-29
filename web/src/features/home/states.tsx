import { useIntl } from 'react-intl'
import { isProblem } from '@/api/http'
import { SECTION_BOX, SECTION_ROW } from '@/components/page/PageSection'
import { SectionError } from '@/components/page/States'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { hm } from './home-messages'

/** A section's placeholder while it reads: [rows] rows in the box's shape, "Loading…" for screen readers. */
export function RowsSkeleton({ rows }: { rows: number }) {
  const intl = useIntl()
  return (
    <div className={SECTION_BOX}>
      <span className="sr-only">{intl.formatMessage(hm.loading)}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={cn(SECTION_ROW, 'flex min-h-12 items-center gap-3 px-4')}>
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  )
}

/** A section whose read failed: its sentence, the reference and Try again; the rest of Home stays (E03 T5). */
export function ReadError({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  return (
    <SectionError title={title} correlationId={isProblem(error) ? error.correlationId : undefined} onRetry={onRetry} />
  )
}
