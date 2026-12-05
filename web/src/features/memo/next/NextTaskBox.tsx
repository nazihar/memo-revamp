import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { nm, nmv } from './next-messages'
import type { NextTaskOffer } from './useNextTask'

/**
 * "Open my next task after this" in a decision dialog that leaves the task (design §7, §8; the `Memo` board), with the
 * line under it: "Next: {subject} ({n} of {m} in My tasks)", or "This is your last task in My tasks.", or nothing while
 * the queue is still loading. Ticking it is remembered at once (`useNextTaskChoice`).
 */
export function NextTaskBox({ offer }: { offer: NextTaskOffer }) {
  const intl = useIntl()
  const hintId = useId()
  const { target } = offer
  let hint: string | undefined
  if (target === null) hint = intl.formatMessage(nm.last)
  else if (target?.position !== undefined && target.total !== undefined) {
    hint = intl.formatMessage(nmv.hint, { subject: target.subject, position: target.position, total: target.total })
  } else if (target) hint = intl.formatMessage(nmv.hintNoPlace, { subject: target.subject })
  return (
    <div className="flex flex-col gap-0.5">
      <Label className="items-start">
        <Checkbox
          checked={offer.on}
          onCheckedChange={(checked) => {
            offer.onChange(checked)
          }}
          {...(hint ? { 'aria-describedby': hintId } : {})}
          className="mt-0.5"
        />
        <span>{intl.formatMessage(nm.box)}</span>
      </Label>
      {hint ? (
        <p id={hintId} className="ps-6 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
