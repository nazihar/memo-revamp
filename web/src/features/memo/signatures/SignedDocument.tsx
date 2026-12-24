import type { MemoSignaturesView } from '@/api/generated/types.gen'
import MemoPages from './MemoPages'
import { AddedSignatures, SignatureLayer } from './SignatureLayer'

/**
 * The memo's document as its signatures stand (ADR-0084), read only: each on its place, and those without one on a page
 * after the last, as the final PDF has them. The document itself is never changed.
 */
export default function SignedDocument({
  memoId,
  document,
  signatures,
  reference,
}: {
  memoId: string
  document: { fileId: string; versionId: string }
  signatures: MemoSignaturesView
  reference: string
}) {
  return (
    <MemoPages
      fileId={document.fileId}
      versionId={document.versionId}
      over={(views) => <SignatureLayer memoId={memoId} signatures={signatures} views={views} />}
      after={
        signatures.signatures.some((s) => !s.spot) ? (
          <AddedSignatures memoId={memoId} signatures={signatures} reference={reference} />
        ) : null
      }
    />
  )
}
