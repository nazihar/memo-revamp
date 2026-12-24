import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import type { MemoSignaturesView } from '@/api/generated/types.gen'
import type { PageView, PageViews } from '@/components/doc-viewer/page-views'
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

/** A submitted memo's signatures as they stand on its document (ADR-0084): on the [pages] drawn now, and on one after the last. */
export function DocumentSignatures({
  memoId,
  signatures,
  reference,
  scale,
  pages,
}: {
  memoId: string
  signatures: MemoSignaturesView
  reference: string
  scale: number
  pages: PageViews
}) {
  const views = useSyncExternalStore(pages.subscribe, pages.snapshot)
  return (
    <>
      <AddedSignatures memoId={memoId} signatures={signatures} reference={reference} scale={scale} />
      <SignatureLayer memoId={memoId} signatures={signatures} views={views} />
    </>
  )
}

/** The page after the last one: the signatures without a place; null when every one has a place. */
function AddedSignatures({
  memoId,
  signatures,
  reference,
  scale,
}: {
  memoId: string
  signatures: MemoSignaturesView
  reference: string
  /** The zoom of the pages before it. */
  scale: number
}) {
  const intl = useIntl()
  const added = signatures.signatures.filter((s) => !s.spot)
  if (!added.length) return null
  return (
    <div
      className="mx-auto mt-4 bg-white shadow-sm"
      style={
        {
          width: `${String(Math.floor(595 * scale))}px`,
          minHeight: `${String(Math.floor(420 * scale))}px`,
          padding: `${String(Math.floor(48 * scale))}px`,
          '--scale-factor': String(scale),
        } as CSSProperties
      }
    >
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
    </div>
  )
}
