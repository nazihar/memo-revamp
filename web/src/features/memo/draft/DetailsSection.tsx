import { useIntl } from 'react-intl'
import type { MemoDetailView, MemoField, MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { detailText, dm } from '../memo-details'
import { drm, drmv } from './draft-messages'
import { DraftSection } from './DraftSection'
import { missingFields } from './readiness'

/**
 * The type's details as a definition list (design §10.1, the `Draft` board), in form order. An empty required field says
 * "Needed before you submit" with Add, which opens Edit details on that field; an empty optional one says "Not given
 * (optional)". A draft whose type dropped fields since it was written says so, and lists those values apart (§15).
 */
export function DetailsSection({
  view,
  fields,
  onEdit,
}: {
  view: MemoView
  /** The type's fields; undefined while unknown, when the details the memo has are shown alone. */
  fields: readonly MemoField[] | undefined
  /** Opens Edit details, on the field named [focus] when given; absent for those who may not edit. */
  onEdit: ((focus?: string) => void) | undefined
}) {
  const intl = useIntl()
  const values = new Map(view.details.map((d) => [d.key, d]))
  const missing = new Set(missingFields(view, fields).map((f) => f.key))
  const rows: { key: string; label: string; detail: MemoDetailView | undefined; field: MemoField | undefined }[] =
    fields && fields.length > 0
      ? fields.map((f) => ({ key: f.key, label: f.label, detail: values.get(f.key), field: f }))
      : view.details.map((d) => ({ key: d.key, label: d.label, detail: d, field: undefined }))
  if (rows.length === 0 && view.staleDetails.length === 0) return null

  return (
    <DraftSection
      title={intl.formatMessage(drmv.detailsTitle, { type: view.type.name })}
      action={
        onEdit ? (
          <Button
            variant="ghost"
            aria-label={intl.formatMessage(drm.editLabel)}
            onClick={() => {
              onEdit()
            }}
          >
            {intl.formatMessage(drm.edit)}
          </Button>
        ) : null
      }
    >
      {view.staleDetails.length > 0 ? (
        <p role="note" className="rounded-md bg-status-warn-bg p-3 text-sm text-status-warn-fg">
          {intl.formatMessage(dm.stale)}
        </p>
      ) : null}
      <dl className="grid gap-x-4 gap-y-2.5 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="break-words whitespace-pre-line">
              {row.detail && !missing.has(row.key) ? (
                detailText(intl, row.detail)
              ) : missing.has(row.key) ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-medium text-status-warn-fg">{intl.formatMessage(drm.needed)}</span>
                  {onEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={intl.formatMessage(drmv.addField, { field: row.label })}
                      onClick={() => {
                        onEdit(row.key)
                      }}
                    >
                      {intl.formatMessage(drm.addValue)}
                    </Button>
                  ) : null}
                </span>
              ) : (
                <span className="text-muted-foreground">{intl.formatMessage(drm.notGiven)}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {view.staleDetails.length > 0 ? (
        <>
          <h3 className="text-sm font-semibold">{intl.formatMessage(dm.noLongerOnForm)}</h3>
          <dl className="grid gap-x-4 gap-y-2.5 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            {view.staleDetails.map((d) => (
              <div key={d.key} className="contents">
                <dt className="text-muted-foreground">{d.label}</dt>
                <dd className="break-words whitespace-pre-line">{detailText(intl, d)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </DraftSection>
  )
}
