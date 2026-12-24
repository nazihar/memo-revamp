import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Eye, Lock, Paperclip, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import {
  getMemoQueryKey,
  listClassificationLevelsOptions,
  listMemoAttachmentsQueryKey,
  listMemoAttachmentsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { changeMemoAttachment, removeMemoAttachment } from '@/api/generated/sdk.gen'
import type { AttachmentView, MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { FilesUpload } from '@/components/page/FilesUpload'
import { LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SimpleSelect } from '@/components/ui/select'
import { useMyAccess } from '@/features/access/access'
import { FilePreviewDialog } from './FilePreviewDialog'
import { fileSize } from './file-size'
import { tm } from './parts-messages'
import { useConfirm } from '@/components/ui/confirm'

const m = defineMessages({
  title: { id: 'memo.attachments', defaultMessage: 'Attachments' },
  upload: { id: 'memo.attachments.upload', defaultMessage: 'Add attachments' },
  restricted: { id: 'memo.attachments.restricted', defaultMessage: 'Restricted attachment' },
  restrictedHint: { id: 'memo.attachments.restricted.hint', defaultMessage: 'Classified above your clearance.' },
  sameAsMemo: { id: 'memo.attachments.sameAsMemo', defaultMessage: 'Same as the memo' },
  removeText: {
    id: 'memo.attachments.remove.text',
    defaultMessage: 'The file leaves the memo. To have it back, upload it again.',
  },
  removeConfirm: { id: 'memo.attachments.remove.confirm', defaultMessage: 'Remove' },
})

const named = defineMessages<{
  remove: { title: string }
  removeTitle: { title: string }
  preview: { title: string }
  level: { title: string }
  download: { title: string }
}>({
  download: { id: 'memo.attachments.downloadNamed', defaultMessage: 'Download {title}' },
  remove: { id: 'memo.attachments.removeNamed', defaultMessage: 'Remove {title}' },
  removeTitle: { id: 'memo.attachments.remove.title', defaultMessage: 'Remove {title}?' },
  preview: { id: 'memo.attachments.previewNamed', defaultMessage: 'Preview {title}' },
  level: { id: 'memo.attachments.levelNamed', defaultMessage: 'Classification of {title}' },
})

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp'
const MAX_BYTES = 50 * 1024 * 1024
/** The most a memo takes (ADR-0046); the server checks again. */
const MAX_ATTACHMENTS = 50

/** The kind of file, in words, from its media type or its name (the board's "PDF · 1.8 MB · version 1"). */
function kindOf(intl: IntlShape, a: AttachmentView): string {
  const type = a.mediaType ?? ''
  const name = (a.title ?? '').toLowerCase()
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
  if (type === 'application/pdf' || ext === 'pdf') return intl.formatMessage(tm.kindPdf)
  if (type.includes('wordprocessingml') || ext === 'docx') return intl.formatMessage(tm.kindWord)
  if (type.includes('spreadsheetml') || ext === 'xlsx' || ext === 'csv') return intl.formatMessage(tm.kindExcel)
  if (type.includes('presentationml') || ext === 'pptx') return intl.formatMessage(tm.kindPowerPoint)
  if (type.includes('opendocument') || ['odt', 'ods', 'odp'].includes(ext))
    return intl.formatMessage(tm.kindOpenDocument)
  if (type.startsWith('image/')) return intl.formatMessage(tm.kindImage)
  if (type.startsWith('text/') || ext === 'txt') return intl.formatMessage(tm.kindText)
  if (type.includes('zip') || ext === 'zip') return intl.formatMessage(tm.kindZip)
  return intl.formatMessage(tm.kindFile)
}

/** "PDF · 1.8 MB · version 1", or "· added 3 Dec" for a file added since the memo was submitted. */
function metaOf(intl: IntlShape, a: AttachmentView, submittedAt: string | null | undefined): string {
  const parts = [kindOf(intl, a), fileSize(intl, a.sizeBytes)].filter(Boolean)
  const added = a.addedAt && submittedAt && Date.parse(a.addedAt) > Date.parse(submittedAt)
  if (added && a.addedAt)
    parts.push(intl.formatMessage(tm.addedOn, { date: intl.formatDate(a.addedAt, { dateStyle: 'medium' }) }))
  else if (a.versionNumber) parts.push(intl.formatMessage(tm.versionNumber, { version: a.versionNumber }))
  return parts.join(' · ')
}

/**
 * The Attachments tab (ADR-0046; redesign E05 T17, design §12, the `MemoParts` board): the files in order, each with its
 * kind, size and version, Preview and Download named by the file, and a classification above the memo's where one is
 * set. A restricted file shows only that it exists: "Restricted attachment · Classified above your clearance." While the
 * memo may change, its initiator and co-authors add files (with the upload's progress), choose a stricter
 * classification per file (a Select) and remove them. With none, it says what will appear.
 */
export function MemoAttachments({
  memo,
  onProblem,
  onBusy,
}: {
  memo: MemoView
  onProblem: (problem: Problem | undefined) => void
  /** Told when files start and stop being on their way. */
  onBusy?: (busy: boolean) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const options = listMemoAttachmentsOptions({ path: { id: memo.id } })
  const list = useQuery(options)
  const levels = useQuery(listClassificationLevelsOptions())
  const access = useMyAccess()
  const [previewing, setPreviewing] = useState<AttachmentView>()
  const [confirm, confirmDialog] = useConfirm()
  const editable = memo.allowedActions.includes('UPLOAD_DOCUMENT')
  const clearance = access.data?.clearance.rank ?? 0
  // Stricter than the memo, and no higher than the actor may see.
  const stricter = (levels.data ?? []).filter((l) => l.rank > memo.classification.rank && l.rank <= clearance)
  // The list and the memo (its tab count) are read again after a change.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: listMemoAttachmentsQueryKey({ path: { id: memo.id } }) }),
      queryClient.invalidateQueries({ queryKey: getMemoQueryKey({ path: { id: memo.id } }) }),
    ])

  const reclassify = async (attachment: AttachmentView, value: string) => {
    try {
      await changeMemoAttachment({
        path: { id: memo.id, attachmentId: attachment.id },
        headers: { 'If-Match': `"${String(attachment.version ?? 0)}"` },
        body: value ? { classificationId: value } : { sameAsMemo: true },
        throwOnError: true,
      })
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    }
    await refresh()
  }

  const remove = async (attachment: AttachmentView) => {
    try {
      await removeMemoAttachment({ path: { id: memo.id, attachmentId: attachment.id }, throwOnError: true })
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    }
    await refresh()
  }

  const rows = list.data ?? []
  return (
    <section
      aria-label={intl.formatMessage(m.title)}
      className="flex flex-col rounded-lg border bg-card text-card-foreground"
    >
      {list.isPending ? (
        <div className="p-4">
          <LoadingState rows={2} />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-4 text-meta text-muted-foreground">{intl.formatMessage(tm.attachmentsEmpty)}</p>
      ) : (
        <ul>
          {rows.map((a) =>
            a.restricted ? (
              <li
                key={a.id}
                className="flex items-center gap-3 border-b border-hover px-4 py-2.5 text-sm last:border-b-0"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
                >
                  <Lock className="size-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium text-text-2">{intl.formatMessage(m.restricted)}</span>
                  <span className="text-xs text-muted-foreground">{intl.formatMessage(m.restrictedHint)}</span>
                </span>
                <Badge tone="muted" icon={Lock}>
                  {intl.formatMessage(tm.restricted)}
                </Badge>
              </li>
            ) : (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-hover py-2.5 ps-4 pe-3 text-sm last:border-b-0"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
                >
                  <Paperclip className="size-4" />
                </span>
                <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                  <span className="truncate font-medium">{a.title}</span>
                  <span className="text-xs text-muted-foreground">{metaOf(intl, a, memo.submittedAt)}</span>
                </span>
                {a.classification && !(editable && stricter.length > 0) ? (
                  <Badge tone="muted">{a.classification.name}</Badge>
                ) : null}
                {editable && stricter.length > 0 ? (
                  // A handful of classification levels: the kit's Select (design §12).
                  <SimpleSelect
                    aria-label={intl.formatMessage(named.level, { title: a.title ?? '' })}
                    className="w-44"
                    value={a.classification?.id ?? ''}
                    onValueChange={(next) => void reclassify(a, next)}
                    options={[
                      { value: '', label: intl.formatMessage(m.sameAsMemo) },
                      ...stricter.map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                ) : null}
                <span className="flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(named.preview, { title: a.title ?? '' })}
                    onClick={() => {
                      setPreviewing(a)
                    }}
                  >
                    <Eye aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    render={
                      <a
                        href={`/api/v1/files/${a.fileId ?? ''}/versions/${a.versionId ?? ''}/content`}
                        download
                        aria-label={intl.formatMessage(named.download, { title: a.title ?? '' })}
                      />
                    }
                  >
                    <Download aria-hidden="true" />
                  </Button>
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={intl.formatMessage(named.remove, { title: a.title ?? '' })}
                      onClick={() => {
                        confirm({
                          title: intl.formatMessage(named.removeTitle, { title: a.title ?? '' }),
                          description: intl.formatMessage(m.removeText),
                          confirmLabel: intl.formatMessage(m.removeConfirm),
                          destructive: true,
                          onConfirm: () => void remove(a),
                        })
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  ) : null}
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {editable ? (
        <div className="border-t px-4 py-3">
          <FilesUpload
            label={intl.formatMessage(m.upload)}
            hint={intl.formatMessage(tm.attachmentsHint)}
            purpose="memo.attachment"
            owner={memo.id}
            accept={ACCEPT}
            maxBytes={MAX_BYTES}
            room={MAX_ATTACHMENTS - rows.length}
            background
            {...(onBusy ? { onBusy } : {})}
            onUploaded={async () => {
              await refresh()
              return undefined
            }}
          />
        </div>
      ) : null}
      {previewing?.fileId && previewing.versionId ? (
        <FilePreviewDialog
          fileId={previewing.fileId}
          versionId={previewing.versionId}
          title={previewing.title ?? ''}
          mediaType={previewing.mediaType ?? ''}
          onClose={() => {
            setPreviewing(undefined)
          }}
        />
      ) : null}
      {confirmDialog}
    </section>
  )
}
