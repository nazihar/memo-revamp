import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import type { MemoSignaturesView } from '@/api/generated/types.gen'
import type { PageView } from '@/components/doc-viewer/page-views'
import { PageSignature } from './PageSignature'
import { smv } from './signature-messages'

/** The signatures that have a place, each drawn on its page ([views]: the pages a viewer has drawn now). */
export function SignatureLayer({
  memoId,
  signatures,
  views,
}: {
  memoId: string
  signatures: MemoSignaturesView
  views: ReadonlyMap<number, PageView>
}): ReactNode {
  return signatures.signatures.map((s) => {
    const view = s.spot ? views.get(s.spot.page + 1) : undefined
    return s.spot && view
      ? createPortal(<PageSignature memoId={memoId} signature={s} at={s.spot} />, view.marks, s.slot)
      : null
  })
}

/** What goes on the page after the last one: the signatures without a place; null when every one has a place. */
export function AddedSignatures({
  memoId,
  signatures,
  reference,
}: {
  memoId: string
  signatures: MemoSignaturesView
  reference: string
}) {
  const intl = useIntl()
  const added = signatures.signatures.filter((s) => !s.spot)
  if (!added.length) return null
  return (
    <>
      <h2 className="mb-6 font-serif text-lg font-bold text-neutral-950">
        {intl.formatMessage(smv.addedPage, { reference })}
      </h2>
      <ul className="flex flex-wrap gap-x-10 gap-y-8">
        {added.map((s) => (
          <li key={s.slot}>
            <PageSignature memoId={memoId} signature={s} />
          </li>
        ))}
      </ul>
    </>
  )
}
