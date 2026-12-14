import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { MemoDetailView, MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { detailText, dm } from './memo-details'
import { om } from './overview/overview-messages'
import { rtmv } from './returned/returned-messages'

/** Long values take two columns of the three, as the boards draw "Reason". */
function wide(detail: MemoDetailView, text: string): boolean {
  return detail.type === 'LONG_TEXT' || text.length > 60
}

function DetailList({ details, compact = false }: { details: MemoDetailView[]; compact?: boolean }) {
  const intl = useIntl()
  if (compact) {
    // One column for the right column (the `Sent` board): the label at the start, the value at the end; long values
    // go under their label.
    return (
      <dl className="flex flex-col text-[0.8125rem]">
        {details.map((d) => {
          const text = detailText(intl, d)
          const long = wide(d, text)
          return (
            <div
              key={d.key}
              className={cn(
                'border-b border-hover py-1.5 last:border-b-0',
                long ? 'flex flex-col gap-0.5' : 'flex items-baseline justify-between gap-3',
              )}
            >
              <dt className="shrink-0 text-muted-foreground">{d.label}</dt>
              <dd className={cn('min-w-0 break-words whitespace-pre-line tabular-nums', !long && 'text-end')}>
                {text}
              </dd>
            </div>
          )
        })}
      </dl>
    )
  }
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {details.map((d) => {
        const text = detailText(intl, d)
        return (
          <div key={d.key} className={wide(d, text) ? 'flex flex-col gap-0.5 sm:col-span-2' : 'flex flex-col gap-0.5'}>
            <dt className="text-xs text-muted-foreground">{d.label}</dt>
            <dd className="break-words whitespace-pre-line tabular-nums">{text}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/**
 * The memo's details (ux-review B3; redesign E05 T12, design §5.6): the values of its type's fields, in form order, as a
 * definition list, with Edit on a returned memo ([onEdit]). A draft whose type dropped fields since it was written says
 * so, and lists those values apart ("No longer on this form").
 */
export function MemoDetails({
  memo,
  onEdit,
  compact = false,
  mark,
}: {
  memo: MemoView
  onEdit?: () => void
  /**
   * Beside the heading: the `Returned` board's Not changed (null when unmarked there). There Edit is outlined, and the
   * card shows even for a type without details, since its Edit is how the subject and the classification change.
   */
  mark?: ReactNode
  /** One column, for the right column of the initiator's page in review. */
  compact?: boolean
}) {
  const intl = useIntl()
  const empty = memo.details.length === 0 && memo.staleDetails.length === 0
  if (empty && !(mark !== undefined && onEdit)) return null
  return (
    <section aria-labelledby="memo-details" className="rounded-lg border bg-card px-4 py-3.5 text-card-foreground">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <h2 id="memo-details" className="text-sm font-semibold">
            {intl.formatMessage(dm.details)}
          </h2>
          {mark}
        </span>
        {onEdit ? (
          <Button variant={mark !== undefined ? 'outline' : 'ghost'} size="sm" onClick={onEdit}>
            {intl.formatMessage(om.editDetails)}
          </Button>
        ) : null}
      </div>
      {memo.staleDetails.length > 0 ? (
        <p role="note" className="mb-3 rounded-md bg-status-warn-bg p-3 text-sm text-status-warn-fg">
          {intl.formatMessage(dm.stale)}
        </p>
      ) : null}
      {empty ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {intl.formatMessage(rtmv.detailsNone, { classification: memo.classification.name })}
        </p>
      ) : (
        <DetailList details={memo.details} compact={compact} />
      )}
      {memo.staleDetails.length > 0 ? (
        <>
          <h3 className="mt-4 mb-2 text-sm font-semibold">{intl.formatMessage(dm.noLongerOnForm)}</h3>
          <DetailList details={memo.staleDetails} compact={compact} />
        </>
      ) : null}
    </section>
  )
}
