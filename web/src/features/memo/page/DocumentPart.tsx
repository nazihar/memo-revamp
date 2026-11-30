import { Link } from '@tanstack/react-router'
import { Download, FilePenLine, FileText, GitCompare } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { fillMemoDocumentFromTemplate } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Button } from '@/components/ui/button'
import { CompareVersions } from '../CompareVersions'
import { mm, mmv } from '../memo-messages'
import { Section } from './MemoAside'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
const MAX_BYTES = 25 * 1024 * 1024

/**
 * The memo's document as the page has shown it since Phase 3, in the Overview until T12's document card (and T18's
 * draft section): download, edit or open in the browser, compare versions, fill from the template, upload.
 */
export function DocumentPart({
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
  const [filling, setFilling] = useState(false)
  const [comparing, setComparing] = useState(false)
  const allowed = new Set(view.allowedActions)
  const document = view.document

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
    <Section title={intl.formatMessage(mm.document)}>
      {document ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">
            {intl.formatMessage(mmv.documentVersion, { number: document.number, name: document.name })}
          </span>
          <Button
            variant="outline"
            render={<a href={`/api/v1/files/${document.fileId}/versions/${document.versionId}/content`} download />}
          >
            <Download aria-hidden="true" />
            {intl.formatMessage(mm.download)}
          </Button>
          {/* Phones read only (design E02): the editor's mobile editing is out of scope. */}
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
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mm.documentNone)}</p>
      )}
      {allowed.has('FILL_FROM_TEMPLATE') ? (
        <div className="mt-3 flex flex-col items-start gap-1">
          <Button variant="outline" disabled={filling} onClick={() => void fill()}>
            {intl.formatMessage(mm.fillFromTemplate)}
          </Button>
          <p className="text-xs text-muted-foreground">{intl.formatMessage(mm.fillFromTemplateHint)}</p>
        </div>
      ) : null}
      {allowed.has('UPLOAD_DOCUMENT') ? (
        <div className="mt-3">
          <FileUpload
            label={intl.formatMessage(document ? mm.documentNewVersion : mm.documentUpload)}
            hint={intl.formatMessage(mm.documentHint)}
            purpose="memo.document"
            owner={view.id}
            accept={DOCX}
            maxBytes={MAX_BYTES}
            version={document ? { fileId: document.fileId, fileVersion: document.fileVersion } : undefined}
            onUploaded={onUploaded}
          />
        </div>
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
    </Section>
  )
}
