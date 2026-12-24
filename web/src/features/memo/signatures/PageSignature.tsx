import type { CSSProperties } from 'react'
import { useIntl } from 'react-intl'
import type { MemoSignatureView } from '@/api/generated/types.gen'
import { agv } from '@/features/autograph/messages'
import { cn } from '@/lib/utils'
import { sm, smv } from './signature-messages'
import './signature-layer.css'

/**
 * One signature on a page of the memo (the "From first approval to final copy" board): signed, with its picture or the
 * printed name; waiting; or given on an earlier version, without a picture. [at] puts it on the page, as shares of it.
 */
export function PageSignature({
  memoId,
  signature: s,
  at,
}: {
  memoId: string
  signature: MemoSignatureView
  at?: { x: number; y: number }
}) {
  const intl = useIntl()
  const style: CSSProperties | undefined = at
    ? { left: `${String(at.x * 100)}%`, top: `${String(at.y * 100)}%` }
    : undefined
  const className = cn('memo-sign', !at && 'static')
  if (s.state === 'PLANNED' || s.state === 'WAITING') {
    return (
      <div className={className} style={style} dir="auto">
        <div className="memo-sign-box">
          {s.state === 'WAITING' ? intl.formatMessage(sm.waiting) : intl.formatMessage(smv.step, { n: s.order })}
        </div>
        <strong className="memo-sign-name">{s.holderPosition ?? s.title}</strong>
      </div>
    )
  }
  const name = s.name ?? ''
  return (
    <div className={className} style={style} dir="auto">
      {s.state === 'EARLIER' ? (
        <div className="memo-sign-box" data-look="earlier">
          {intl.formatMessage(sm.earlier)}
        </div>
      ) : (
        <div className="memo-sign-top">
          {s.hasPicture && s.approvalId ? (
            <img
              src={`/api/v1/memos/${memoId}/signatures/${s.approvalId}/picture`}
              alt={intl.formatMessage(agv.pictureOf, { name })}
            />
          ) : (
            <span aria-hidden="true" className="memo-sign-printed">
              {name}
            </span>
          )}
        </div>
      )}
      <strong className="memo-sign-name">{name}</strong>
      {s.actingFor || s.position ? (
        <span className="memo-sign-line">
          {s.actingFor ? intl.formatMessage(agv.actingFor, { whom: s.actingFor }) : s.position}
        </span>
      ) : null}
      {s.signedAt ? (
        <span className="memo-sign-line memo-sign-time">
          {intl.formatDate(s.signedAt, { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
      ) : null}
    </div>
  )
}
