import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMemoRenditionOptions, getMemoRenditionQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { regenerateMemoRendition, retryMemoRendition } from '@/api/generated/sdk.gen'
import type { MemoView, RecordVersionView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { holds, useMyAccess } from '@/features/access/access'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { FilePreviewDialog } from './FilePreviewDialog'
import { tm } from './parts-messages'

const m = defineMessages({
  title: { id: 'memo.record.title', defaultMessage: 'Final record' },
  failed: {
    id: 'memo.record.failed',
    defaultMessage: 'The final record could not be made. Administrators have been told.',
  },
  download: { id: 'memo.record.download', defaultMessage: 'Download' },
  retry: { id: 'memo.record.retry', defaultMessage: 'Retry' },
  regenerate: { id: 'memo.record.regenerate', defaultMessage: 'Make a new version' },
  englishOnly: { id: 'memo.record.englishOnly', defaultMessage: 'The record itself is in English.' },
  valid: { id: 'memo.record.valid', defaultMessage: 'Valid PDF/A' },
  invalid: { id: 'memo.record.invalid', defaultMessage: 'Not valid PDF/A' },
  copy: { id: 'memo.record.copy', defaultMessage: 'Copy the SHA-256' },
  copied: { id: 'memo.record.copied', defaultMessage: 'SHA-256 copied.' },
  earlier: { id: 'memo.record.earlier', defaultMessage: 'Earlier versions' },
  dialogTitle: { id: 'memo.record.dialogTitle', defaultMessage: 'Make a new version of the final record' },
  dialogLead: {
    id: 'memo.record.dialogLead',
    defaultMessage: 'The current version stays as it is and can still be opened. Say why a new version is needed.',
  },
  reason: { id: 'memo.record.reason', defaultMessage: 'Reason' },
  cancel: { id: 'memo.record.cancel', defaultMessage: 'Cancel' },
  done: { id: 'memo.record.done', defaultMessage: 'A new version is being made.' },
  sha: { id: 'memo.record.sha', defaultMessage: 'SHA-256' },
  // Why an earlier version was replaced when the next was made at the close (redesign E11 decision 9).
  triggerClosed: { id: 'memo.record.triggerClosed', defaultMessage: 'Made again when the memo closed' },
})

const mv = defineMessages<{
  fileName: { reference: string }
  notCleared: { version: number; classification: string }
  checked: { validator: string; profile: string }
  failedRules: { count: number }
  flags: { rasterised: number; placeholders: number }
  madeWith: { renderer: string }
  replaced: { version: number; time: string; reason: string }
  makeVersion: { version: number }
  downloadVersion: { version: number }
}>({
  fileName: { id: 'memoPage.record.fileName', defaultMessage: '{reference} final record' },
  notCleared: {
    id: 'memo.record.notCleared',
    defaultMessage: 'Version {version, number} · Classified {classification}. You are not cleared to open it.',
  },
  checked: { id: 'memo.record.checked', defaultMessage: '{validator}, profile {profile}' },
  failedRules: {
    id: 'memo.record.failedRules',
    defaultMessage: '{count, plural, one {# rule failed} other {# rules failed}}',
  },
  flags: {
    id: 'memo.record.flags',
    defaultMessage:
      '{rasterised, plural, =0 {} one {# page without text} other {# pages without text}}{rasterised, select, 0 {} other { · }}{placeholders, plural, =0 {no attachment kept as an original} one {# attachment kept as an original} other {# attachments kept as originals}}',
  },
  madeWith: { id: 'memo.record.madeWith', defaultMessage: 'Made with {renderer}' },
  replaced: { id: 'memo.record.replaced', defaultMessage: 'v{version, number} · {time}{reason}' },
  makeVersion: { id: 'memo.record.makeVersion', defaultMessage: 'Make version {version, number}' },
  downloadVersion: { id: 'memo.record.downloadVersion', defaultMessage: 'Download version {version, number}' },
})

/** The redesigned card's own words (E05 T12), in the memo page's catalogue part. */
const rm = defineMessages({
  preparing: { id: 'memoPage.record.preparing', defaultMessage: 'Being prepared…' },
  preparingText: {
    id: 'memoPage.record.preparing.text',
    defaultMessage:
      'The final record combines the approved document, the approvals, the note sheet and the attachments in one PDF/A file. This page updates when it is ready.',
  },
  open: { id: 'memoPage.record.open', defaultMessage: 'Open' },
  copy: { id: 'memoPage.record.copy', defaultMessage: 'Copy' },
})

const rmv = defineMessages<{
  ready: { version: number; pages: number }
  readyMade: { version: number; pages: number; time: string }
  combines: { version: number; approvals: number; attachments: number; earlier: string }
}>({
  ready: {
    id: 'memoPage.record.ready',
    defaultMessage: 'Version {version, number} · {pages, plural, one {# page} other {# pages}} · PDF/A',
  },
  readyMade: {
    id: 'memoPage.record.readyMade',
    defaultMessage: 'Version {version, number} · {pages, plural, one {# page} other {# pages}} · PDF/A · made {time}',
  },
  combines: {
    id: 'memoPage.record.combines',
    defaultMessage:
      'Combines the approved document (version {version, number}), {approvals, plural, =0 {the approvals} one {the approval} other {the # approvals}}, the note sheet and {attachments, plural, =0 {no attachments} one {the attachment} other {the # attachments}} in one file.{earlier, select, none { No earlier versions.} other {}}',
  },
})

function contentUrl(v: RecordVersionView): string | undefined {
  return v.fileId && v.versionId ? `/api/v1/files/${v.fileId}/versions/${v.versionId}/content` : undefined
}

/**
 * The memo's final record (ADR-0053, design E04 flow G; redesign E05 T12, design §5.4, the `Approved` board): the file
 * card with Download and Open, auditors' PDF/A check and SHA-256 with Copy, what it combines, and its pending (polled)
 * and failed states. Readers not cleared for it see that it exists. Holders of `memo.rendition.regenerate` retry a failed
 * record or make a new version with a reason; earlier versions stay listed and downloadable.
 */
export function FinalRecord({
  memo,
  onProblem,
}: {
  memo: MemoView
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const access = useMyAccess()
  const withStepUp = useWithStepUp()
  const [regenerating, setRegenerating] = useState(false)
  const [opening, setOpening] = useState<RecordVersionView>()
  const record = useQuery({
    ...getMemoRenditionOptions({ path: { id: memo.id } }),
    refetchInterval: (query) => (query.state.data?.state === 'PENDING' ? POLL_MS : false),
  })
  const keeper = holds(access.data, 'memo.rendition.regenerate')
  const refresh = () => queryClient.invalidateQueries({ queryKey: getMemoRenditionQueryKey({ path: { id: memo.id } }) })

  const retry = async () => {
    try {
      await retryMemoRendition({ path: { id: memo.id }, throwOnError: true })
      await refresh()
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    }
  }

  const data = record.data
  if (!data || data.state === 'NONE') return null
  const current = data.current
  const earlier = data.versions.filter((v) => v.state === 'READY' && v.version !== current?.version)
  // An earlier version is listed with the reason it was replaced: the reason given for the next version, or the close.
  const replacedBecause = (version: number) => {
    const next = data.versions
      .filter((v) => v.version > version)
      .reduce<(typeof data.versions)[number] | undefined>((a, v) => (!a || v.version < a.version ? v : a), undefined)
    if (next?.trigger === 'CLOSED') return ` · ${intl.formatMessage(m.triggerClosed)}`
    return next?.reason ? ` · ${next.reason}` : ''
  }
  const time = (at: string) => intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
  const name = intl.formatMessage(mv.fileName, { reference: memo.reference ?? '' })

  return (
    <section
      aria-labelledby="final-record"
      className="flex flex-col gap-3 rounded-lg border border-border-strong bg-card px-4 py-3.5 text-card-foreground shadow-xs"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="final-record" className="text-sm font-semibold">
          {intl.formatMessage(m.title)}
        </h2>
        {intl.locale !== 'en' ? (
          <span className="text-xs text-muted-foreground">{intl.formatMessage(m.englishOnly)}</span>
        ) : null}
      </div>
      {data.state === 'PENDING' ? (
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="size-10 shrink-0 rounded-md bg-muted" />
          <div role="status" className="flex flex-1 flex-col gap-2">
            <span className="text-sm font-medium">{intl.formatMessage(rm.preparing)}</span>
            <span className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(rm.preparingText)}</span>
            <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full w-2/5 animate-pulse rounded-full bg-border-strong" />
            </span>
          </div>
        </div>
      ) : null}
      {data.state === 'FAILED' && !current ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-[0.8125rem] text-status-danger-fg">
          <p role="alert" className="flex-[1_1_16rem]">
            {intl.formatMessage(m.failed)}
          </p>
          {keeper ? (
            <Button variant="outline" size="sm" onClick={() => void retry()}>
              {intl.formatMessage(m.retry)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {current ? (
        <CurrentRecord
          version={current}
          name={name}
          time={time}
          combines={intl.formatMessage(rmv.combines, {
            version: memo.document?.number ?? 1,
            approvals: memo.progress.filter((p) => p.state === 'DONE').length,
            attachments: memo.counts.attachments,
            earlier: earlier.length > 0 ? 'some' : 'none',
          })}
          onOpen={() => {
            setOpening(current)
          }}
        />
      ) : null}
      {current && keeper && data.state !== 'PENDING' ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setRegenerating(true)
            }}
          >
            {intl.formatMessage(m.regenerate)}
          </Button>
        </div>
      ) : null}
      {earlier.length > 0 ? (
        <div className="border-t pt-3 text-sm">
          <h3 className="text-[0.8125rem] font-semibold">{intl.formatMessage(m.earlier)}</h3>
          <ul className="mt-1 flex flex-col gap-1">
            {earlier.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                <span>
                  {intl.formatMessage(mv.replaced, {
                    version: v.version,
                    time: time(v.createdAt),
                    reason: replacedBecause(v.version),
                  })}
                </span>
                {contentUrl(v) ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    render={
                      <a
                        href={contentUrl(v)}
                        download
                        aria-label={intl.formatMessage(mv.downloadVersion, { version: v.version })}
                      />
                    }
                  >
                    <Download aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {opening?.fileId && opening.versionId ? (
        <FilePreviewDialog
          fileId={opening.fileId}
          versionId={opening.versionId}
          title={name}
          mediaType="application/pdf"
          onClose={() => {
            setOpening(undefined)
          }}
        />
      ) : null}
      {regenerating ? (
        <RegenerateDialog
          next={(data.versions[0]?.version ?? 0) + 1}
          onClose={() => {
            setRegenerating(false)
          }}
          onSubmit={async (reason) => {
            try {
              await withStepUp(() =>
                regenerateMemoRendition({ path: { id: memo.id }, body: { reason }, throwOnError: true }),
              )
              setRegenerating(false)
              toast.show(intl.formatMessage(m.done), 'success')
              await refresh()
            } catch (problem) {
              onProblem(isProblem(problem) ? problem : undefined)
            }
          }}
        />
      ) : null}
    </section>
  )
}

function CurrentRecord({
  version,
  name,
  time,
  combines,
  onOpen,
}: {
  version: RecordVersionView
  name: string
  time: (at: string) => string
  combines: string
  onOpen: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const url = contentUrl(version)
  const audit = version.audit
  if (!version.readable) {
    return (
      <p className="text-sm">
        {intl.formatMessage(mv.notCleared, { version: version.version, classification: version.classification ?? '' })}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-md bg-status-danger-bg text-[10px] font-bold tracking-wide text-status-danger-fg"
        >
          {intl.formatMessage(tm.kindPdf)}
        </span>
        <div className="flex min-w-0 flex-[1_1_14rem] flex-col">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">
            {version.finishedAt
              ? intl.formatMessage(rmv.readyMade, {
                  version: version.version,
                  pages: version.pages ?? 0,
                  time: time(version.finishedAt),
                })
              : intl.formatMessage(rmv.ready, { version: version.version, pages: version.pages ?? 0 })}
          </span>
        </div>
        {url ? (
          <div className="flex flex-wrap gap-2">
            <Button render={<a href={url} download />}>
              <Download aria-hidden="true" />
              {intl.formatMessage(m.download)}
            </Button>
            <Button variant="outline" onClick={onOpen}>
              {intl.formatMessage(rm.open)}
            </Button>
          </div>
        ) : null}
      </div>
      {audit ? (
        <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 px-3 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Badge tone={audit.compliant ? 'ok' : 'danger'}>
              {intl.formatMessage(audit.compliant ? m.valid : m.invalid)}
            </Badge>
            <span className="text-muted-foreground">
              {intl.formatMessage(mv.checked, { validator: audit.validator, profile: audit.profile })}
            </span>
            {audit.compliant ? null : (
              <span>{intl.formatMessage(mv.failedRules, { count: Object.keys(audit.failedRules).length })}</span>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground">{intl.formatMessage(m.sha)}</span>
            <span className="min-w-0 font-mono break-all text-text-2">{audit.sha256}</span>
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(m.copy)}
              onClick={() => {
                void navigator.clipboard.writeText(audit.sha256).then(() => {
                  toast.show(intl.formatMessage(m.copied), 'success')
                })
              }}
            >
              <Copy aria-hidden="true" />
              {intl.formatMessage(rm.copy)}
            </Button>
          </div>
          <span className="flex flex-wrap gap-x-3 text-muted-foreground">
            <span>
              {intl.formatMessage(mv.flags, { rasterised: audit.rasterisedPages, placeholders: audit.placeholders })}
            </span>
            <span>{intl.formatMessage(mv.madeWith, { renderer: audit.renderer })}</span>
          </span>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{combines}</p>
    </div>
  )
}

function RegenerateDialog({
  next,
  onClose,
  onSubmit,
}: {
  next: number
  onClose: () => void
  onSubmit: (reason: string) => Promise<void>
}) {
  const intl = useIntl()
  // The kit's FormDialog (redesign E02 T6a): the reason is required, said under the field.
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.dialogTitle)}
      description={intl.formatMessage(m.dialogLead)}
      submitLabel={intl.formatMessage(mv.makeVersion, { version: next })}
      cancelLabel={intl.formatMessage(m.cancel)}
      onSubmit={({ reason }) => onSubmit(reason.trim())}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: required }}>
        {(field) => <field.TextareaField label={intl.formatMessage(m.reason)} required maxLength={500} rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}

const POLL_MS = 10_000
