import { getMinutesDocument, getMinutesRecord, previewMinutesCopy } from '@/api/generated/sdk.gen'
import { DocViewer, type Opening } from '@/components/doc-viewer/DocViewer'
import { reasonOf } from './words'

/** Which copy to show: the viewer's own at the current stage, an officer's preview "as" a reader, or a record version. */
export type CopySource = { kind: 'own' } | { kind: 'preview'; userId: string } | { kind: 'record'; version: number }

function pathOf(meetingId: string, source: CopySource): string {
  const base = `/api/v1/meetings/${encodeURIComponent(meetingId)}/minutes`
  if (source.kind === 'preview') return `${base}/preview?as=${encodeURIComponent(source.userId)}`
  if (source.kind === 'record') return `${base}/record?version=${String(source.version)}`
  return `${base}/document`
}

/**
 * Asks for the first byte of the copy: 200/206 when it is there, 202 while it is made, 409 `RECORD_PENDING` while the
 * record is made, 409 `RECORD_FAILED` when the record or the reader's copy could not be made; then where the viewer
 * reads it. The first byte opens it for the server (one audit entry per open, however many ranges the viewer reads).
 */
async function probe(meetingId: string, source: CopySource): Promise<Opening> {
  const options = { path: { meetingId }, headers: { Range: 'bytes=0-0' }, parseAs: 'blob' as const }
  const result =
    source.kind === 'preview'
      ? await previewMinutesCopy({ ...options, query: { as: source.userId } })
      : source.kind === 'record'
        ? await getMinutesRecord({ ...options, query: { version: source.version } })
        : await getMinutesDocument(options)
  const response = result.response
  const status = response?.status
  if (status === 200 || status === 206) return { state: 'ready', url: pathOf(meetingId, source) }
  if (status === 409 && reasonOf(result.error) === 'RECORD_FAILED') return { state: 'failed', reason: 'recordFailed' }
  if (response && (status === 202 || status === 409)) {
    return { state: 'making', seconds: Number(response.headers.get('Retry-After')), record: status === 409 }
  }
  if (status === 403 || status === 404) return { state: 'notAvailable' }
  return { state: 'failed' }
}

/**
 * A copy of the minutes in the document viewer (flow AF2; redesign E09 T3), with "Back to the minutes" always in view:
 * the reader's own copy (with "DRAFT" on every page until approved), an officer's preview of a reader's copy (flow AD4),
 * or a version of the approved record. While the copy is being made (202 with `Retry-After`, or 409 `RECORD_PENDING`
 * just after the approval) it says so and asks again by itself. When it could not be made (409 `RECORD_FAILED`) it
 * says so, and that the secretary has been told, and asks no more.
 */
export function CopyViewer({
  meetingId,
  source,
  title,
  onClose,
}: {
  meetingId: string
  source: CopySource
  title: string
  onClose: () => void
}) {
  return (
    <DocViewer
      key={JSON.stringify([meetingId, source])}
      use={source.kind === 'record' ? 'record' : 'copy'}
      title={title}
      open={() => probe(meetingId, source)}
      onClose={onClose}
    />
  )
}
