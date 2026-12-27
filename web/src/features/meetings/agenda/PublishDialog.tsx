import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { previewAgendaPublicationOptions } from '@/api/generated/@tanstack/react-query.gen'
import { publishAgenda } from '@/api/generated/sdk.gen'
import type { ItemChangeResponse, PublishPreviewResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { ListChecks } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { all, atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { FormDialog } from '@/components/ui/form-dialog'
import { refreshMeetings } from '@/features/meetings/shared'
import { newIdempotencyKey } from '@/lib/idempotency'
import { useQueryClient } from '@tanstack/react-query'
import { CheckField } from './CheckField'
import { allItems } from './draft'
import { ap, apv, flagLabels } from './messages'
import { bo } from './open-messages'
import { useAgenda } from './useAgenda'

/** What stops a publication, in the server's order (design E03 §1.3), as sentences. */
function blockers(
  intl: ReturnType<typeof useIntl>,
  preview: PublishPreviewResponse,
  paperTitle: (id: string) => string,
): string[] {
  return [
    preview.meetingNotScheduled ? intl.formatMessage(ap.MEETING_NOT_SCHEDULED) : undefined,
    preview.chairAgreementMissing ? intl.formatMessage(ap.CHAIR_AGREEMENT_REQUIRED) : undefined,
    preview.unreadablePapers.length
      ? intl.formatMessage(apv.PAPER_NOT_READABLE, {
          titles: intl.formatList(preview.unreadablePapers.map(paperTitle)),
          count: preview.unreadablePapers.length,
        })
      : undefined,
    preview.nothingToPublish ? intl.formatMessage(ap.NOTHING_TO_PUBLISH) : undefined,
  ].filter((x): x is string => Boolean(x))
}

/** One line of the change summary: "Moved · Term loan, Delta Textiles — now item 5 (was 6)". */
function changeLine(intl: ReturnType<typeof useIntl>, c: ItemChangeResponse): string {
  const flags = intl.formatList(
    c.flags.map((f) => intl.formatMessage(flagLabels[f])),
    { type: 'unit' },
  )
  const item = c.number ? intl.formatMessage(apv.changeItem, { number: c.number, title: c.title }) : c.title
  return c.previousNumber && c.previousNumber !== c.number
    ? intl.formatMessage(apv.changeLineWas, { flags, item, was: c.previousNumber })
    : intl.formatMessage(apv.changeLine, { flags, item })
}

/**
 * Publish (flow O5): what changed since the agenda was last published (as the publish preview computes it),
 * the note to members (required from the second time), "Tell the members", what waits for the chair and is left out, and
 * whatever would stop the publication, in words, before the secretary presses Publish.
 *
 * What would stop it is a checklist the preview computes before anything is sent, so it is said as one (a plain alert
 * with "Before you can publish"), not in a refusal's red; pressing Publish while it stands, or a refusal from the
 * server, shows in the kit's "Not done" alert above the buttons (owner feedback 2026-12-19: refusals in one place).
 */
export function PublishDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { meeting, draft, change, announce } = useAgenda()
  const preview = useQuery(previewAgendaPublicationOptions({ path: { meetingId: meeting.id } }))
  const form = useAppForm({ defaultValues: { note: '', notify: true } })
  const papers = allItems(draft).flatMap((i) => i.papers)
  const paperTitle = (id: string) => papers.find((p) => p.id === id)?.title ?? id
  const p = preview.data
  const revision = p?.revision ?? draft.currentRevision + 1
  // Without a committee only the changes after the invitation come here (the first agenda goes with it).
  const open = !meeting.forumId

  const submit = async ({ note, notify }: { note: string; notify: boolean }): Promise<Refusal | undefined> => {
    if (!p) return undefined
    const stops = blockers(intl, p, paperTitle)
    if (stops.length) return stops.join(' ')
    const out = await change((headers) =>
      publishAgenda({
        path: { meetingId: meeting.id },
        headers: { ...headers, 'Idempotency-Key': newIdempotencyKey() },
        body: { note: note.trim() || null, notify },
        throwOnError: true,
      }),
    )
    if (out.draft) {
      const text = intl.formatMessage(open ? bo.changesSent : revision === 1 ? ap.published : ap.changesPublished)
      toast.show(text, 'success')
      announce(text)
      void refreshMeetings(queryClient)
      onClose()
      return undefined
    }
    void preview.refetch()
    return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
  }

  const stops = p ? blockers(intl, p, paperTitle) : []
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(open ? bo.sendChanges : revision === 1 ? ap.publishTitle : ap.publishAgainTitle)}
      description={intl.formatMessage(open ? bo.changesLead : revision === 1 ? ap.publishFirstLead : ap.publishLead)}
      submitLabel={intl.formatMessage(open ? bo.sendChanges : ap.publish)}
      tone="approve"
      cancelLabel={intl.formatMessage(ap.cancel)}
      onSubmit={submit}
      onClose={onClose}
    >
      {preview.isPending ? <LoadingState rows={3} /> : null}
      {preview.isError ? <ErrorState error={preview.error} onRetry={() => void preview.refetch()} /> : null}
      {p ? (
        <>
          {stops.length ? (
            // Part of the dialog from the start, not news: a note, not an alert (the kit Alert's default role).
            <Alert role="note">
              <ListChecks aria-hidden="true" />
              <AlertTitle>{intl.formatMessage(ap.publishStops)}</AlertTitle>
              <AlertDescription className="text-foreground">
                <ul className="list-disc ps-5">
                  {stops.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          {p.changes.length ? (
            <section aria-labelledby="publish-changes" className="flex flex-col gap-1">
              <h3 id="publish-changes" className="text-sm font-semibold">
                {intl.formatMessage(open ? bo.changes : revision === 1 ? ap.publishFirstChanges : ap.publishChanges)}
              </h3>
              <ul className="list-disc ps-5 text-sm">
                {p.changes.map((c) => (
                  <li key={c.itemId} dir="auto" className={c.removed ? 'line-through' : undefined}>
                    {changeLine(intl, c)}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <form.AppField
            name="note"
            // Required from revision 2 (the preview says so), at most 500 characters.
            validators={{ onDynamic: p.noteRequired ? all(required, atMost(500)) : atMost(500) }}
          >
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(open ? bo.note : ap.note)}
                required={p.noteRequired}
                optional={!p.noteRequired}
                hint={intl.formatMessage(ap.noteHint)}
                dir="auto"
                rows={2}
              />
            )}
          </form.AppField>
          <form.AppField name="notify">
            {(field) => (
              <CheckField
                label={intl.formatMessage(open ? bo.notify : ap.notify)}
                hint={intl.formatMessage(ap.notifyHint)}
                checked={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                }}
              />
            )}
          </form.AppField>
          {open ? null : <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.publishBook)}</p>}
          {p.awaitingChair.length ? (
            <p className="text-sm">
              {intl.formatMessage(apv.awaitingLeftOut, {
                count: p.awaitingChair.length,
                titles: intl.formatList(p.awaitingChair.map((a) => a.title)),
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </FormDialog>
  )
}
