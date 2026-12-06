import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { paperEvents, type Submission } from './papers'
import { pm, pmv } from './papers-messages'

/**
 * The timeline as a list: a filled dot for what happened, with its date and who did it; a hollow one for what is next.
 * [dateAbove] (the paper's page, redesign E09 T4) puts each date on a line of its own above what happened; the memo's
 * Committees panel keeps it at the start of the line.
 */
export function PaperTimeline({
  submission,
  className,
  dateAbove = false,
}: {
  submission: Submission
  className?: string
  dateAbove?: boolean
}) {
  const intl = useIntl()
  return (
    <ol aria-label={intl.formatMessage(pm.timeline)} className={cn('flex flex-col gap-2 text-sm', className)}>
      {paperEvents(intl, submission).map((e) => (
        <li key={e.key} className="flex gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-foreground',
              e.next ? 'border-muted-foreground bg-transparent' : 'bg-foreground',
            )}
          />
          <span className={cn('flex flex-col', dateAbove && 'gap-0.5', e.next && 'text-muted-foreground')}>
            {dateAbove && e.at ? (
              <time dateTime={e.at} className="text-[0.8125rem] font-semibold text-foreground">
                {intl.formatDate(e.at, { dateStyle: 'medium' })}
              </time>
            ) : null}
            <span dir="auto">
              {!dateAbove && e.at ? (
                <time dateTime={e.at} className="me-2 font-medium">
                  {intl.formatDate(e.at, { dateStyle: 'medium' })}
                </time>
              ) : null}
              {e.text}
            </span>
            {e.by ? (
              <span className="text-xs text-muted-foreground">{intl.formatMessage(pmv.by, { name: e.by })}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  )
}
