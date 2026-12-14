import { Link } from '@tanstack/react-router'
import { Download, FilePenLine, FileText, GitCompare } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { fillMemoDocumentFromTemplate } from '@/api/generated/sdk.gen'
import type { DocumentView, MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CompareVersions } from '../CompareVersions'
import { rtm } from '../returned/returned-messages'
import { fileSize } from '../file-size'
import { mm } from '../memo-messages'
import { OverviewCard } from './OverviewCard'
import { om } from './overview-messages'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
const MAX_BYTES = 25 * 1024 * 1024

/** Which version the card shows, in words (design §5.5): ended memos say which version it is. */
function versionLine(intl: IntlShape, view: MemoView, document: DocumentView, returnedVersion: number | undefined) {
  const version = document.number
  switch (view.status) {
    case 'RETURNED':
      return returnedVersion !== undefined && version <= returnedVersion
        ? intl.formatMessage(om.documentReturned, { version })
        : undefined
    case 'REJECTED':
      return intl.formatMessage(om.documentRejected, { version })
    case 'WITHDRAWN':
    case 'CANCELLED':
      return intl.formatMessage(om.documentInReview, { version })
    case 'APPROVED':
    case 'CLOSED':
      return intl.formatMessage(om.documentApproved, { version, round: Math.max(1, view.round) })
    case 'DISCARDED':
      return intl.formatMessage(om.documentDiscarded, { version })
    default:
      return undefined
  }
}

/**
 * The document card of the Overview (redesign E05 T12, design §5.5, the state boards): the file with its version line,
 * Open (the document page, read mode), Download and Compare versions.
 * - On a returned memo it says "Changed since return" once a newer version is uploaded, and offers Edit in the browser
 *   (not on phones), Upload a new version and "Compare with version {n}" (the version returned).
 * - In review, for anyone but its authors ([inReview], the `Memo` board), Open is the main button, and a memo resubmitted
 *   after a return says "Changed since return" and offers "Compare with version {n}".
 * - Ended memos say which version it is ("the version that was rejected", "the version every approval in round {n}
 *   was given on").
 */
export function DocumentCard({
  view,
  returnedVersion,
  mark,
  inReview = false,
  onReplace,
  onUploaded,
  onProblem,
}: {
  view: MemoView
  /** The version the memo was returned on, when it is returned. */
  returnedVersion?: number
  /**
   * The `Returned` board's Changed or Not changed yet beside the heading; with it, Upload a new version is a button
   * beside Edit in the browser (phones too), and the file's own "Changed since return" is left out.
   */
  mark?: ReactNode
  /** In review, read by someone other than its authors (the `Memo` board). */
  inReview?: boolean
  onReplace: (next: MemoView) => void
  onUploaded: () => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const [filling, setFilling] = useState(false)
  const [comparing, setComparing] = useState<{ from?: number }>()
  const allowed = new Set(view.allowedActions)
  const document = view.document
  const returned = view.status === 'RETURNED'
  const changed =
    (returned || inReview) && document && returnedVersion !== undefined && document.number > returnedVersion
  const uploadButton = mark !== undefined && allowed.has('UPLOAD_DOCUMENT')
  const upload = document ? (
    <FileUpload
      label={intl.formatMessage(om.uploadNewVersion)}
      purpose="memo.document"
      owner={view.id}
      accept={DOCX}
      maxBytes={MAX_BYTES}
      version={{ fileId: document.fileId, fileVersion: document.fileVersion }}
      look="button"
      onUploaded={onUploaded}
    />
  ) : null
  const approved = view.status === 'APPROVED' || view.status === 'CLOSED'

  /** Fill the first document from the type's template (ADR-0048), while the memo has none. */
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

  const line = document
    ? (versionLine(intl, view, document, returnedVersion) ??
      intl.formatMessage(om.documentLine, {
        version: document.number,
        size: fileSize(intl, document.sizeBytes),
        date: intl.formatDate(document.uploadedAt, { dateStyle: 'medium' }),
      }))
    : undefined

  return (
    <OverviewCard
      title={intl.formatMessage(om.document)}
      mark={mark}
      aside={allowed.has('UPLOAD_DOCUMENT') ? intl.formatMessage(om.documentHint) : undefined}
    >
      {document ? (
        <div className="flex flex-wrap items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-md bg-info-bg text-info-fg"
          >
            <FileText className="size-[18px]" />
          </span>
          <div className="flex min-w-0 flex-[1_1_14rem] flex-col">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="min-w-0 truncate text-sm font-medium">
                {approved ? intl.formatMessage(om.approvedDocument, { name: document.name }) : document.name}
              </span>
              {changed && mark === undefined ? (
                <Badge tone="muted">{intl.formatMessage(om.changedSinceReturn)}</Badge>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{line}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Phones read only (design E02): the editor's mobile editing is out of scope. */}
            {allowed.has('EDIT_DOCUMENT') ? (
              <Button
                className="max-sm:hidden"
                render={<Link to="/memos/$memoId/document" params={{ memoId: view.id }} search={{ mode: 'edit' }} />}
              >
                <FilePenLine aria-hidden="true" />
                {intl.formatMessage(om.editInBrowser)}
              </Button>
            ) : null}
            {uploadButton ? upload : null}
            {allowed.has('VIEW_DOCUMENT') ? (
              <Button
                variant={inReview ? 'default' : 'outline'}
                className={allowed.has('EDIT_DOCUMENT') ? 'sm:hidden' : undefined}
                render={<Link to="/memos/$memoId/document" params={{ memoId: view.id }} search={{ mode: 'view' }} />}
              >
                {intl.formatMessage(om.open)}
              </Button>
            ) : null}
            {changed ? (
              <Button
                variant="outline"
                onClick={() => {
                  setComparing({ from: returnedVersion })
                }}
              >
                <GitCompare aria-hidden="true" />
                {intl.formatMessage(om.compareWith, { version: returnedVersion })}
              </Button>
            ) : !returned && document.number > 1 ? (
              <Button
                variant="outline"
                onClick={() => {
                  setComparing({})
                }}
              >
                <GitCompare aria-hidden="true" />
                {intl.formatMessage(om.compareVersions)}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="icon"
              render={
                <a
                  href={`/api/v1/files/${document.fileId}/versions/${document.versionId}/content`}
                  download
                  aria-label={intl.formatMessage(om.download)}
                />
              }
            >
              <Download aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(om.noDocument)}</p>
      )}
      {allowed.has('EDIT_DOCUMENT') ? (
        <p className="text-xs text-muted-foreground sm:hidden">
          {intl.formatMessage(uploadButton ? rtm.phoneUpload : om.phoneReadOnly)}
        </p>
      ) : null}
      {allowed.has('FILL_FROM_TEMPLATE') ? (
        <div className="flex flex-col items-start gap-1">
          <Button variant="outline" disabled={filling} onClick={() => void fill()}>
            {intl.formatMessage(mm.fillFromTemplate)}
          </Button>
          <p className="text-xs text-muted-foreground">{intl.formatMessage(mm.fillFromTemplateHint)}</p>
        </div>
      ) : null}
      {allowed.has('UPLOAD_DOCUMENT') && !(uploadButton && document) ? (
        <FileUpload
          label={intl.formatMessage(document ? om.uploadNewVersion : om.uploadDocument)}
          purpose="memo.document"
          owner={view.id}
          accept={DOCX}
          maxBytes={MAX_BYTES}
          version={document ? { fileId: document.fileId, fileVersion: document.fileVersion } : undefined}
          onUploaded={onUploaded}
        />
      ) : null}
      {comparing && document ? (
        <CompareVersions
          memoId={view.id}
          fileId={document.fileId}
          versions={document.number}
          from={comparing.from}
          onClose={() => {
            setComparing(undefined)
          }}
        />
      ) : null}
    </OverviewCard>
  )
}
