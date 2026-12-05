import { Link } from '@tanstack/react-router'
import { Download, FilePenLine, FileText, GitCompare, LayoutTemplate } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { fillMemoDocumentFromTemplate } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/lib/use-media-query'
import { CompareVersions } from '../CompareVersions'
import { mm } from '../memo-messages'
import { drm, drmv } from './draft-messages'
import { DraftSection } from './DraftSection'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
const MAX_BYTES = 25 * 1024 * 1024

/**
 * The draft's document (design §10.1, the `Draft` board). Without a file: two choices, "Start from the template" (while
 * the type has one, FILL_FROM_TEMPLATE) and "Upload a Word file". With one: its card with Edit in the browser, Download,
 * Compare versions from the second version, and Upload a new version. Phones read only: the editor needs a computer.
 */
export function DocumentSection({
  view,
  onReplace,
  onUploaded,
  onProblem,
}: {
  view: MemoView
  onReplace: (next: MemoView) => void
  onUploaded: () => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const [filling, setFilling] = useState(false)
  const [comparing, setComparing] = useState(false)
  const allowed = new Set(view.allowedActions)
  const document = view.document
  const upload = allowed.has('UPLOAD_DOCUMENT')

  /** Fill the draft's first document from the type's template (ADR-0048). */
  const fill = async () => {
    setFilling(true)
    try {
      const next = await fillMemoDocumentFromTemplate({ path: { id: view.id }, throwOnError: true })
      onReplace(next.data)
    } catch (problem) {
      onProblem(problem as Problem | undefined)
    } finally {
      setFilling(false)
    }
  }

  return (
    <DraftSection title={intl.formatMessage(mm.document)} note={intl.formatMessage(drm.documentFormat)}>
      {document ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <FileText aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
              <span className="text-sm font-medium break-words">{document.name}</span>
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage(drmv.documentLine, {
                  number: document.number,
                  time: intl.formatDate(document.uploadedAt, { dateStyle: 'medium', timeStyle: 'short' }),
                })}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {allowed.has('EDIT_DOCUMENT') ? (
                <Button
                  variant="outline"
                  className="max-sm:hidden"
                  render={<Link to="/memos/$memoId/document" params={{ memoId: view.id }} search={{ mode: 'edit' }} />}
                >
                  <FilePenLine aria-hidden="true" />
                  {intl.formatMessage(mm.editInBrowser)}
                </Button>
              ) : null}
              {allowed.has('VIEW_DOCUMENT') ? (
                <Button
                  variant="outline"
                  className={allowed.has('EDIT_DOCUMENT') ? 'sm:hidden' : undefined}
                  render={<Link to="/memos/$memoId/document" params={{ memoId: view.id }} search={{ mode: 'view' }} />}
                >
                  <FileText aria-hidden="true" />
                  {intl.formatMessage(mm.openInBrowser)}
                </Button>
              ) : null}
              {document.number > 1 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setComparing(true)
                  }}
                >
                  <GitCompare aria-hidden="true" />
                  {intl.formatMessage(mm.compareVersions)}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(drm.download)}
                render={<a href={`/api/v1/files/${document.fileId}/versions/${document.versionId}/content`} download />}
              >
                <Download aria-hidden="true" />
              </Button>
            </span>
          </div>
          {upload && !phone ? (
            <FileUpload
              label={intl.formatMessage(mm.documentNewVersion)}
              hint={intl.formatMessage(mm.documentHint)}
              purpose="memo.document"
              owner={view.id}
              accept={DOCX}
              maxBytes={MAX_BYTES}
              version={{ fileId: document.fileId, fileVersion: document.fileVersion }}
              onUploaded={onUploaded}
            />
          ) : null}
        </div>
      ) : upload ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {allowed.has('FILL_FROM_TEMPLATE') ? (
            <Button
              variant="outline"
              disabled={filling}
              className="h-auto items-start justify-start gap-3 p-3 text-start whitespace-normal"
              onClick={() => void fill()}
            >
              <LayoutTemplate aria-hidden="true" className="mt-0.5" />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{intl.formatMessage(mm.fillFromTemplate)}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {intl.formatMessage(drmv.templateHint, { type: view.type.name })}
                </span>
              </span>
            </Button>
          ) : null}
          <FileUpload
            label={intl.formatMessage(drm.uploadChoice)}
            hint={intl.formatMessage(drm.uploadHint)}
            purpose="memo.document"
            owner={view.id}
            accept={DOCX}
            maxBytes={MAX_BYTES}
            onUploaded={onUploaded}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mm.documentNone)}</p>
      )}
      {phone && upload ? (
        <p className="text-xs text-muted-foreground">{intl.formatMessage(drm.phoneReadOnly)}</p>
      ) : null}
      {comparing && document ? (
        <CompareVersions
          memoId={view.id}
          fileId={document.fileId}
          versions={document.number}
          onClose={() => {
            setComparing(false)
          }}
        />
      ) : null}
    </DraftSection>
  )
}
