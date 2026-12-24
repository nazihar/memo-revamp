import { Link } from '@tanstack/react-router'
import { CircleCheck, Hourglass, TriangleAlert } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { STATE_BOX } from '@/components/page/state-tones'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { sm, smv } from './signature-messages'
import { useSignatures } from './use-signatures'

/**
 * Whether every approver has a place to sign, said on the draft and on a returned memo to whoever may choose the places
 * (the "Where each signature goes" board): nothing to do when the template has them all; a warning, never a stop, when some
 * have none. Nothing until there is a document and someone to approve.
 */
export function SignatureNote({ memo }: { memo: MemoView }) {
  const intl = useIntl()
  const mine = memo.allowedActions.some((a) => a === 'SUBMIT' || a === 'RESUBMIT')
  const found = useSignatures(memo, mine)
  const all = found.data?.signatures ?? []
  if (!mine || !memo.document || !all.length || !found.data) return null
  const ready = found.data.ready
  const missing = all.filter((s) => !s.spot).length
  const tone = !ready ? 'info' : missing ? 'warn' : 'ok'
  const Icon = !ready ? Hourglass : missing ? TriangleAlert : CircleCheck
  return (
    <div
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3 text-sm', STATE_BOX[tone])}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <p role="status" className="min-w-0 flex-[1_1_16rem]">
        {!ready
          ? intl.formatMessage(sm.preparing)
          : missing
            ? intl.formatMessage(smv.missing, { count: missing })
            : all.some((s) => s.chosen)
              ? intl.formatMessage(smv.allPlaced, { count: all.length })
              : intl.formatMessage(smv.allFromTemplate, { type: memo.type.name, count: all.length })}
      </p>
      {ready ? (
        <Button variant="outline" render={<Link to="/memos/$memoId/signatures" params={{ memoId: memo.id }} />}>
          {intl.formatMessage(missing ? sm.choose : sm.check)}
        </Button>
      ) : null}
    </div>
  )
}

/** The same warning in the submit dialog, only when an approver has no place. */
export function NoPlaceLine({ memo }: { memo: MemoView }) {
  const intl = useIntl()
  const found = useSignatures(memo)
  const missing = found.data?.ready ? found.data.signatures.filter((s) => !s.spot).length : 0
  if (!missing) return null
  return (
    <p className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm', STATE_BOX.warn)}>
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {intl.formatMessage(smv.missing, { count: missing })}
    </p>
  )
}
