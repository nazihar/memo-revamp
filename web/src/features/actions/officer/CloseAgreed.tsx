import { useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type SyntheticEvent } from 'react'
import { useIntl } from 'react-intl'
import { closeAgreedActions } from '@/api/generated/sdk.gen'
import type { ActionReportResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { ao } from './messages'
import { officerRefusal, reasonWords } from './problems'
import { refreshActions } from './shared'

/**
 * "Close what the committee agreed" (flow AM2, design §1.9; a dialog from the report's toolbar on the `ActionReport`
 * boards, 2026-12-17): at the meeting whose agenda carries the report, the verifier ticks the actions proposed to close
 * that the committee agreed, and closes them in one request; each is verified on its own with the remark "Agreed at BRC
 * 4/2026, item 3" (or the one given). The server says who may: the report's `can.closeAgreed`, and each row's
 * `canClose` by the verifier's rule (never the owner, a contributor or anyone recused from the item, and only while the
 * meeting runs, is held or has its minutes approved). Only those rows are offered. When all are closed the dialog closes
 * and the page says so; a refusal that comes back anyway (another verifier was quicker) is said in the dialog, in words,
 * with the ones not closed still ticked.
 */
export function CloseAgreedDialog({
  report,
  onClose,
  onDone,
}: {
  report: ActionReportResponse
  onClose: () => void
  /** All the ticked actions were closed: [said] is the sentence for the page. */
  onDone: (said: string, count: number) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const hintId = useId()
  const rows = (report.sections.find((s) => s.section === 'TO_CLOSE')?.rows ?? []).filter((r) => r.canClose)
  const [chosen, setChosen] = useState<string[]>([])
  const [remark, setRemark] = useState('')
  const [key, setKey] = useState(() => newIdempotencyKey())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const firstBox = useRef<HTMLElement>(null)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    if (!chosen.length) {
      setError(intl.formatMessage(ao.closeChooseOne))
      firstBox.current?.focus()
      return
    }
    setError(undefined)
    setProblem(undefined)
    setBusy(true)
    try {
      const { data } = await closeAgreedActions({
        path: { meetingId: report.meetingId },
        headers: { 'Idempotency-Key': key },
        body: { actionIds: chosen, ...(remark.trim() ? { remark: remark.trim() } : {}) },
        throwOnError: true,
      })
      setKey(newIdempotencyKey())
      const closed = data.results.filter((r) => r.closed).length
      const failed = data.results.filter((r) => !r.closed)
      await refreshActions(queryClient)
      if (!failed.length) {
        onDone(intl.formatMessage(ao.closedAll, { count: closed }), closed)
        return
      }
      const ref = new Map(rows.map((r) => [r.actionId, r.reference]))
      setProblem(
        [
          intl.formatMessage(ao.closedSome, { closed, failed: failed.length }),
          ...failed.map((r) =>
            intl.formatMessage(ao.notSentLine, {
              title: ref.get(r.actionId) ?? r.reference ?? '',
              why: reasonWords(intl, terms, r.reason),
            }),
          ),
        ].join('\n'),
      )
      setChosen(failed.map((r) => r.actionId))
    } catch (refused) {
      setProblem(officerRefusal(intl, terms, refused))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(ao.closeAgreedTitle)}
      description={intl.formatMessage(ao.closeAgreedHint)}
      form={{ onSubmit: (e) => void submit(e) }}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {intl.formatMessage(ao.cancel)}
          </Button>
          <Button type="submit" disabled={busy}>
            {intl.formatMessage(ao.closeAgreed, { count: chosen.length })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {problem ? (
          <p
            role="alert"
            className="rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm whitespace-pre-line text-status-danger-fg"
          >
            {problem}
          </p>
        ) : null}
        <fieldset className="flex flex-col gap-1" aria-describedby={error ? hintId : undefined}>
          <legend className="sr-only">{intl.formatMessage(ao.closeAgreedTitle)}</legend>
          {rows.map((r, i) => (
            <label key={r.actionId} className="flex cursor-pointer items-start gap-2.5 py-1 text-sm">
              <Checkbox
                ref={i === 0 ? firstBox : undefined}
                className="mt-0.5"
                checked={chosen.includes(r.actionId)}
                aria-label={intl.formatMessage(ao.closeAgreedRow, { reference: r.reference })}
                onCheckedChange={(checked) => {
                  setChosen((c) => (checked ? [...c, r.actionId] : c.filter((x) => x !== r.actionId)))
                }}
              />
              <span>
                <span className="me-1.5 font-mono text-[0.8125rem] text-text-2">{r.reference}</span>
                {r.title}
              </span>
            </label>
          ))}
          {error ? (
            <p id={hintId} className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </fieldset>
        <Field
          label={intl.formatMessage(ao.closeAgreedRemark)}
          hint={intl.formatMessage(ao.closeAgreedRemarkHint)}
          optionalLabel={intl.formatMessage(ao.optional)}
        >
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={2000}
              value={remark}
              onChange={(e) => {
                setRemark(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
    </Dialog>
  )
}
