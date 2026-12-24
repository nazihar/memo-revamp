import { Link } from '@tanstack/react-router'
import { Download, FilePenLine, FileText, GitCompare, LayoutTemplate, Upload } from 'lucide-react'
import { forwardRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { fillMemoDocumentFromTemplate } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { CompareVersions } from '../CompareVersions'
import { mm } from '../memo-messages'
import { drm, drmv } from './draft-messages'
import { DraftStep } from './DraftStep'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
const MAX_BYTES = 25 * 1024 * 1024

/**
 * The draft's document step (the `Draft` board, 2026-12-13). Without a file, closed: "Add the document"; open: two
 * choices, "Start from the template" (while the type has one, FILL_FROM_TEMPLATE; filled with the details of step 1)
 * and "Upload your own Word file". With one: its row with Edit in the browser, Upload a new version, Compare versions
 * from the second version, and Download. Phones read only: the editor needs a computer.
 */
export const DocumentStep = forwardRef<
  HTMLElement,
  {
    n: number
    view: MemoView
    /** The type has details, filled in step 1. */
    hasDetails: boolean
    open: boolean
    onToggle: () => void
    onReplace: (next: MemoView) => void
    onUploaded: () => void
    onProblem: (problem: Problem | undefined) => void
  }
>(function DocumentStep({ n, view, hasDetails, open, onToggle, onReplace, onUploaded, onProblem }, ref) {
  const intl = useIntl()
  const phone = usePhone()
  const [filling, setFilling] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [newVersion, setNewVersion] = useState(false)
  const allowed = new Set(view.allowedActions)
  const document = view.document
  const upload = allowed.has('UPLOAD_DOCUMENT')
  const choosing = !document && upload && open
  const template = allowed.has('FILL_FROM_TEMPLATE')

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
    <DraftStep
      ref={ref}
      name="document"
      n={n}
      title={intl.formatMessage(mm.document)}
      done={document != null}
      open={choosing}
      summary={intl.formatMessage(
        document
          ? drm.documentLead
          : !upload
            ? mm.documentNone
            : template
              ? choosing
                ? drm.documentChoose
                : drm.documentTodo
              : choosing
                ? drm.documentChooseUpload
                : drm.documentUploadTodo,
      )}
      action={
        !document && upload && !open ? (
          <Button variant="outline" aria-expanded={false} onClick={onToggle}>
            {intl.formatMessage(drm.addDocument)}
          </Button>
        ) : null
      }
    >
      {document ? (
        <div className="flex flex-col gap-3 sm:ps-10">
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
              {upload && !phone ? (
                <Button
                  variant="outline"
                  aria-expanded={newVersion}
                  onClick={() => {
                    setNewVersion((v) => !v)
                  }}
                >
                  <Upload aria-hidden="true" />
                  {intl.formatMessage(mm.documentNewVersion)}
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
          {newVersion && upload && !phone ? (
            <FileUpload
              label={intl.formatMessage(mm.documentNewVersion)}
              hint={intl.formatMessage(mm.documentHint)}
              purpose="memo.document"
              owner={view.id}
              accept={DOCX}
              maxBytes={MAX_BYTES}
              version={{ fileId: document.fileId, fileVersion: document.fileVersion }}
              onUploaded={() => {
                setNewVersion(false)
                onUploaded()
              }}
            />
          ) : null}
        </div>
      ) : choosing ? (
        <div className={cn('grid gap-3 sm:ps-10', template && 'sm:grid-cols-2')}>
          {allowed.has('FILL_FROM_TEMPLATE') ? (
            <Button
              variant="outline"
              disabled={filling}
              className="h-auto flex-col items-start justify-start gap-2 rounded-lg p-4 text-start whitespace-normal"
              onClick={() => void fill()}
            >
              <span
                aria-hidden="true"
                className="inline-flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary"
              >
                <LayoutTemplate className="size-4" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{intl.formatMessage(mm.fillFromTemplate)}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {intl.formatMessage(hasDetails ? drmv.templateFromDetails : drmv.templateFromSubject, {
                    type: view.type.name,
                  })}
                </span>
              </span>
            </Button>
          ) : null}
          <FileUpload
            look="card"
            label={intl.formatMessage(drm.uploadOwn)}
            hint={intl.formatMessage(drm.uploadOwnHint)}
            purpose="memo.document"
            owner={view.id}
            accept={DOCX}
            maxBytes={MAX_BYTES}
            onUploaded={onUploaded}
          />
        </div>
      ) : null}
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
    </DraftStep>
  )
})
