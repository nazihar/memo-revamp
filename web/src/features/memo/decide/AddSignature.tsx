import { lazy, Suspense, useId } from 'react'
import { useIntl } from 'react-intl'
import { LoadingState } from '@/components/page/States'
import { ag } from '@/features/autograph/messages'
import type { Ink } from '@/features/autograph/saved'

// Only someone who has no signature yet needs somewhere to draw one.
const SignaturePad = lazy(() => import('@/features/autograph/SignaturePad').then((m) => ({ default: m.SignaturePad })))

/** "Add your signature to approve": in the approve dialog, when the memo type needs one and the person has none. */
export function AddSignature({ error, onInk }: { error: string | undefined; onInk: (ink: Ink | undefined) => void }) {
  const intl = useIntl()
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div>
        <h3 id={id} className="text-sm font-medium">
          {intl.formatMessage(ag.addToApprove)}
        </h3>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ag.needed)}</p>
      </div>
      <Suspense fallback={<LoadingState rows={2} />}>
        <SignaturePad error={error} onInk={onInk} />
      </Suspense>
    </section>
  )
}
