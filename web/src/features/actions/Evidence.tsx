import { Paperclip, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { EvidenceFile } from '@/api/generated/types.gen'
import { FilesUpload } from '@/components/page/FilesUpload'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { am } from './messages'

/** What evidence an action takes (ADR-0029, design §1.6): the types `action.evidence` allows, 25 MiB each, 10 at most. */
export const EVIDENCE_PURPOSE = 'action.evidence'
export const EVIDENCE_MAX_FILES = 10
export const EVIDENCE_MAX_BYTES = 25 * 1024 * 1024
const EVIDENCE_TYPES = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.docx',
  '.xlsx',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
].join(',')

export interface Attached {
  fileId: string
  name: string
}

/**
 * Files attached to an update or to "Mark as done": several at a time, each uploaded at once (scanned and checked by the server), listed with
 * a 44 px "Remove", and announced as it is added or removed. The form's problem with the files ([error]) shows in the
 * upload's status line, red and `aria-invalid` (owner feedback 2026-12-19); with no upload left (10 files), under the list.
 */
export function EvidenceFiles({
  actionId,
  files,
  onChange,
  onBusy,
  label,
  error,
}: {
  actionId: string
  files: Attached[]
  /** Changes the newest list: several files may be added at about the same time. */
  onChange: (change: (files: Attached[]) => Attached[]) => void
  /** Files are on their way: the form waits for them. */
  onBusy: (busy: boolean) => void
  label: string
  error?: string
}) {
  const intl = useIntl()
  const [said, setSaid] = useState('')
  return (
    <div className="flex flex-col gap-2">
      {files.length ? (
        <ul aria-label={intl.formatMessage(am.attached)} className="flex flex-col gap-1">
          {files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-2 text-sm">
              <Paperclip aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(am.removeFile, { name: f.name })}
                onClick={() => {
                  onChange((now) => now.filter((x) => x.fileId !== f.fileId))
                  setSaid(intl.formatMessage(am.fileRemoved, { name: f.name }))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < EVIDENCE_MAX_FILES ? (
        <FilesUpload
          label={label}
          hint={intl.formatMessage(am.attachHint)}
          purpose={EVIDENCE_PURPOSE}
          owner={actionId}
          accept={EVIDENCE_TYPES}
          maxBytes={EVIDENCE_MAX_BYTES}
          error={error}
          room={EVIDENCE_MAX_FILES - files.length}
          onUploaded={(u) => {
            const name = u.name ?? ''
            onChange((now) => [...now, { fileId: u.fileId, name }])
            setSaid(intl.formatMessage(am.fileAdded, { name }))
            return undefined
          }}
          onBusy={onBusy}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.tooManyFiles)}</p>
      )}
      {files.length >= EVIDENCE_MAX_FILES ? <FieldError>{error}</FieldError> : null}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  )
}

/** Evidence on the timeline: each file opens through the backend (the one rule reads it; every open is audited). */
export function EvidenceLinks({ files }: { files: EvidenceFile[] }) {
  if (!files.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          <Button
            variant="outline"
            size="sm"
            className="underline-offset-4 hover:underline"
            render={<a href={`/api/v1/files/${f.id}/content`} target="_blank" rel="noopener" />}
          >
            <Paperclip aria-hidden="true" className="shrink-0" />
            {f.name}
          </Button>
        </li>
      ))}
    </ul>
  )
}
