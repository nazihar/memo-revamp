import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listMemoApprovalsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, StampView } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { SectionError } from '@/components/page/States'
import { actionLabels } from '../memo-messages'
import { cm, cmv } from './aside-messages'
import { CardFrame } from './state-card'
import { stepTime } from './steps'

/** The decisions an approval round is made of; a return or a rejection ends a round instead. */
const APPROVING = new Set(['APPROVE', 'RECOMMEND'])

/**
 * **Approvals** (redesign E05 design §6, the `Approved` board): first in the right column of an approved or closed
 * memo. The last round's stamps (ADR-0051), each with the person and time, the position and decision, how they signed in
 * and whom they acted for, under "Round {n} · on document v{n}", then the footnote on what a stamp holds. The note sheet
 * keeps the full stamps with Check.
 */
export function ApprovalsCard({ view }: { view: MemoView }) {
  const intl = useIntl()
  const stamps = useQuery(listMemoApprovalsOptions({ path: { id: view.id } }))
  if (stamps.isError) {
    return <SectionError title={intl.formatMessage(cm.approvalsFailed)} onRetry={() => void stamps.refetch()} />
  }
  const round = stamps.data?.filter((s) => s.round === view.round && APPROVING.has(s.decision)) ?? []
  const number = round.find((s) => s.documentNumber != null)?.documentNumber ?? view.document?.number
  return (
    <CardFrame
      id="memo-approvals"
      title={intl.formatMessage(cm.approvals)}
      end={
        <span className="text-xs text-muted-foreground">
          {number != null
            ? intl.formatMessage(cmv.approvalsRound, { round: view.round, number })
            : intl.formatMessage(cmv.approvalsRoundOnly, { round: view.round })}
        </span>
      }
    >
      {round.length > 0 ? (
        <ol className="flex flex-col">
          {round.map((stamp) => (
            <Stamp key={stamp.id} stamp={stamp} />
          ))}
        </ol>
      ) : null}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(cm.approvalsFootnote)}</p>
    </CardFrame>
  )
}

function Stamp({ stamp }: { stamp: StampView }) {
  const intl = useIntl()
  const decision = intl.formatMessage(actionLabels[stamp.decision as keyof typeof actionLabels])
  const factors = stamp.factors.includes('TOTP')
    ? cm.factorsTotp
    : stamp.factors.includes('RECOVERY_CODE')
      ? cm.factorsRecovery
      : cm.factorsPassword
  return (
    <li className="flex gap-2.5 border-t border-border py-2 first:border-t-0">
      <span
        aria-hidden="true"
        className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="flex justify-between gap-2 text-sm">
          <span className="font-medium">{stamp.person.name}</span>
          <time dateTime={stamp.decidedAt} className="whitespace-nowrap text-muted-foreground tabular-nums">
            {stepTime(intl, stamp.decidedAt)}
          </time>
        </span>
        <span className="text-xs text-muted-foreground">
          {stamp.position ? intl.formatMessage(cmv.positionDecision, { position: stamp.position, decision }) : decision}
        </span>
        <span className="mt-1 flex flex-wrap gap-1">
          <Badge tone="neutral" icon={null} className="min-h-[18px] px-1.5 text-[11px] font-normal">
            {intl.formatMessage(factors)}
          </Badge>
          {stamp.actingFor ? (
            <Badge tone="neutral" icon={null} className="min-h-[18px] px-1.5 text-[11px] font-normal">
              {intl.formatMessage(cmv.actingFor, { name: stamp.actingFor.name })}
            </Badge>
          ) : null}
        </span>
      </div>
    </li>
  )
}
