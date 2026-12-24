import { useId } from 'react'
import { useIntl } from 'react-intl'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { ag } from './messages'
import { myPicture } from './saved'
import { SignatureBlock } from './SignatureBlock'

/** What the signed-in person's approval will print. */
export interface Placing {
  signatureId?: string | null
  name: string
  position?: string | null
  actingFor?: string | null
}

/**
 * "What goes on the memo" (the minutes, the extract, the resolution): exactly what the person's approval places, shown
 * before they approve. Without a saved signature it is their printed name.
 */
export function PlacedSignature({
  title,
  time,
  placing,
  failed = false,
  onRetry,
}: {
  title: string
  /** "The date and time are added when you approve". */
  time: string
  /** Undefined while it is read. */
  placing: Placing | undefined
  failed?: boolean
  onRetry: () => void
}) {
  const intl = useIntl()
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-medium">
        {title}
      </h3>
      {placing ? (
        <>
          <div className="rounded-lg border bg-white p-4">
            <SignatureBlock
              name={placing.name}
              position={placing.actingFor ? undefined : placing.position}
              actingFor={placing.actingFor}
              picture={placing.signatureId ? myPicture(placing.signatureId) : undefined}
              time={time}
            />
          </div>
          {placing.signatureId ? null : (
            <p className="text-xs text-muted-foreground">{intl.formatMessage(ag.printed)}</p>
          )}
        </>
      ) : failed ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border p-4 text-sm">
          {intl.formatMessage(ag.notRead)}
          <Button type="button" variant="outline" onClick={onRetry}>
            {intl.formatMessage(ag.tryAgain)}
          </Button>
        </div>
      ) : (
        <LoadingState rows={2} />
      )}
    </section>
  )
}
