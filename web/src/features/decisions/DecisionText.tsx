import { Link } from '@tanstack/react-router'
import { CircleCheck, Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { DecisionResponse } from '@/api/generated/types.gen'
import { cn } from '@/lib/utils'
import { dm, dmv } from './messages'
import { outcomeLine } from './shared'

/**
 * One decision in words (flow AB1): "✓ APPROVED WITH CONDITIONS — Resolution BRC/2026/014", the resolution, the
 * conditions, how long it is valid, where a deferred item went, and for those who see it in full the vote, who asked
 * that their dissent be recorded, who abstained and who took no part. A reader recused from the item (ADR-0062) is told
 * so first and gets no vote or names: the server leaves them out. A numbered decision links to its resolution.
 */
export function DecisionText({
  decision: d,
  timeZone,
  conditionAction,
  small = false,
  circulation,
}: {
  decision: DecisionResponse
  timeZone: string
  /** The circulation's label when the decision was made by one ("Decided by circulation (MCC C3/2026)"). */
  circulation?: string | undefined
  /** Beside each condition (E07 T10, flow AJ1): "Make this an action" for the secretaries. */
  conditionAction?: (index: number) => ReactNode
  /** On the agenda (the `Meeting` boards, 2026-12-17): at the item's 14 px, the outcome in the green box's colour. */
  small?: boolean
}) {
  const intl = useIntl()
  const day = (date: string) => intl.formatDate(`${date}T12:00:00Z`, { dateStyle: 'long', timeZone: 'UTC' })
  const vote = d.vote && d.vote.mode !== 'CONSENSUS' ? d.vote : undefined
  const abstentions = d.abstentions ?? []
  // A decision an electronic vote wrote (Phase 5 E05 T8, board B6): its counts and names are the vote's, in a locked
  // block for those who see the decision in full, one line on the members' agenda.
  const electronic = vote?.mode === 'ELECTRONIC' ? vote : undefined
  const how = circulation ? 'circulation' : electronic?.secretBallot ? 'secret' : 'open'
  const counts = electronic
    ? {
        for: electronic.votesFor ?? 0,
        against: electronic.votesAgainst ?? 0,
        abstain: electronic.votesAbstain ?? 0,
        casting: electronic.casting ?? 'none',
      }
    : undefined
  const names = (
    <>
      {(d.dissent ?? []).map((x) => (
        <p key={x.person.id}>
          {x.reason
            ? intl.formatMessage(dmv.dissentReason, { name: x.person.name, reason: x.reason })
            : intl.formatMessage(dmv.dissent, { name: x.person.name })}
        </p>
      ))}
      {abstentions.length ? (
        <p>
          {intl.formatMessage(dmv.abstained, {
            names: intl.formatList(abstentions.map((a) => a.name)),
            count: abstentions.length,
          })}
        </p>
      ) : null}
      {d.tookNoPart?.length ? (
        <p>{intl.formatMessage(dmv.tookNoPart, { names: intl.formatList(d.tookNoPart.map((p) => p.name)) })}</p>
      ) : null}
    </>
  )
  return (
    <div className={cn('flex flex-col', small ? 'gap-1 text-sm leading-[21px]' : 'gap-1.5 text-base')}>
      {d.viewerRecused ? <p className="font-medium">{intl.formatMessage(dm.recusedLine)}</p> : null}
      <p className={cn('flex items-start gap-2 font-semibold', small && 'text-status-ok-fg')}>
        <CircleCheck
          aria-hidden="true"
          className={cn('shrink-0 text-status-ok-fg', small ? 'mt-0.5 size-4' : 'mt-1 size-5')}
        />
        <span>{outcomeLine(intl, d)}</span>
      </p>
      {d.text ? <p className="whitespace-pre-line">{d.text}</p> : null}
      {d.conditions.length ? (
        <ol className="list-decimal ps-8">
          {d.conditions.map((c, i) => (
            <li key={i}>
              {c}
              {conditionAction?.(i)}
            </li>
          ))}
        </ol>
      ) : null}
      {d.validUntil ? <p>{intl.formatMessage(dmv.validUntilLine, { date: day(d.validUntil) })}</p> : null}
      {d.outcome === 'DEFERRED' && d.deferTo ? (
        <p>
          {d.deferTo.date
            ? intl.formatMessage(dmv.deferredTo, { target: day(d.deferTo.date) })
            : intl.formatMessage(dmv.deferredNext, {})}
        </p>
      ) : null}
      {d.referReason && d.outcome === 'REFERRED' ? <p className="text-muted-foreground">{d.referReason}</p> : null}
      {counts && small ? (
        <p className="text-meta text-text-2">
          {intl.formatMessage(dmv.voteMemberLine, { how, label: circulation ?? '', ...counts })}
        </p>
      ) : counts ? (
        <div className="flex flex-col gap-1.5 rounded-lg border bg-sidebar px-3.5 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <Lock aria-hidden="true" className="size-3.5 shrink-0 text-text-2" />
            {intl.formatMessage(dmv.voteMethod, { how, label: circulation ?? '' })}
          </p>
          <p>
            {intl.formatMessage(dmv.voteCounts, {
              carried: d.outcome === 'REJECTED' ? 'no' : 'yes',
              ...counts,
            })}
          </p>
          {electronic?.casting ? <p>{intl.formatMessage(dmv.castingLine, { choice: electronic.casting })}</p> : null}
          {names}
          {electronic?.secretBallot ? (
            <p className="text-meta text-text-2">{intl.formatMessage(dm.secretNamesNobody)}</p>
          ) : null}
          <p className="text-meta text-muted-foreground">{intl.formatMessage(dm.fromVote)}</p>
        </div>
      ) : vote ? (
        <p>
          {intl.formatMessage(dmv.vote, {
            for: vote.votesFor ?? 0,
            against: vote.votesAgainst ?? 0,
            abstain: vote.votesAbstain ?? 0,
          })}
        </p>
      ) : null}
      {counts && !small ? null : names}
      {d.toBeRatified ? <p className="font-medium">{intl.formatMessage(dm.toBeRatifiedLine)}</p> : null}
      {d.recordedAt && d.recordedBy ? (
        <p className={cn('text-muted-foreground', small ? 'text-meta' : 'text-sm')}>
          {intl.formatMessage(dmv.historyRecorded, {
            time: intl.formatDate(d.recordedAt, { dateStyle: 'medium', timeStyle: 'short', timeZone }),
            name: d.recordedBy.name,
          })}
        </p>
      ) : null}
      {d.resolutionId ? (
        <Link
          to="/resolutions/$resolutionId"
          params={{ resolutionId: d.resolutionId }}
          className={cn(
            'inline-flex min-h-8 w-fit items-center underline touch:min-h-11 underline-offset-4 print:hidden',
            small ? 'text-sm' : 'text-sm',
          )}
        >
          {intl.formatMessage(dm.openResolution)}
        </Link>
      ) : null}
    </div>
  )
}
