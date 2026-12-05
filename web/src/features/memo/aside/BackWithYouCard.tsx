import { useQuery } from '@tanstack/react-query'
import { Check, Send } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getMemoHistoryOptions, listMemoAttachmentsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import type { DecisionKind } from '../decide/decision-kinds'
import { actionButtons } from '../memo-messages'
import { cm, cmv } from './aside-messages'
import { CardFrame } from './state-card'
import { sinceReturn } from './steps'

/**
 * **Back with you** (redesign E05 design §6, the `Returned` board): first in the right column of the initiator or a
 * co-author of a returned memo. "Changed since it was returned" ticks the document, the attachments and the details
 * and approvers, each said in words for screen readers; then **Resubmit** ("Starts round {r} with {first holder}.") and
 * **Withdraw**, from `allowedActions`.
 */
export function BackWithYouCard({ view, onAction }: { view: MemoView; onAction: (kind: DecisionKind) => void }) {
  const intl = useIntl()
  const history = useQuery(getMemoHistoryOptions({ path: { id: view.id } }))
  const attachments = useQuery(listMemoAttachmentsOptions({ path: { id: view.id } }))
  const since = sinceReturn(view, history.data, attachments.data)
  const resubmit = view.allowedActions.includes('RESUBMIT')
  const withdraw = view.allowedActions.includes('WITHDRAW')
  const first = view.progress[0]
  const firstName = first ? (first.who[0]?.name ?? first.title) : undefined

  const lines = since
    ? [
        {
          key: 'document',
          ok: since.document.changed,
          title: intl.formatMessage(cm.document),
          text: since.document.changed
            ? intl.formatMessage(cmv.versionUploaded, { number: since.document.now ?? 0 })
            : intl.formatMessage(cmv.stillVersion, { number: since.document.returned ?? since.document.now ?? 0 }),
        },
        {
          key: 'attachments',
          ok: since.attachments > 0,
          title: intl.formatMessage(cm.attachments),
          text:
            since.attachments > 0
              ? intl.formatMessage(cmv.attachmentsAdded, { count: since.attachments })
              : intl.formatMessage(cm.noNewFiles),
        },
        {
          key: 'details',
          ok: since.details,
          title: intl.formatMessage(cm.detailsAndRoute),
          text: intl.formatMessage(since.details ? cm.changed : cm.unchanged),
        },
      ]
    : []
  const nothing = since !== undefined && lines.every((line) => !line.ok)

  return (
    <CardFrame
      id="memo-back"
      title={intl.formatMessage(cm.backWithYou)}
      sub={intl.formatMessage(cm.backWithYouLead)}
      strong
    >
      {lines.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <h3 id="memo-back-changed" className="text-xs font-medium text-muted-foreground">
            {intl.formatMessage(cm.changedSince)}
          </h3>
          <ul aria-labelledby="memo-back-changed" className="flex flex-col gap-1.5">
            {lines.map((line) => (
              <li key={line.key} className="flex items-start gap-2.5">
                {line.ok ? (
                  <span
                    aria-hidden="true"
                    className="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-px size-[18px] shrink-0 rounded-full border-[1.5px] border-dashed border-border-strong"
                  />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">
                    {line.title}
                    <span className="sr-only"> {intl.formatMessage(line.ok ? cm.srChanged : cm.srNotChanged)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{line.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {nothing ? (
        <p role="note" className="rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
          {intl.formatMessage(cm.nothingChanged)}
        </p>
      ) : null}
      {resubmit ? (
        <div className="flex flex-col gap-1.5">
          <Button
            size="lg"
            onClick={() => {
              onAction('resubmit')
            }}
          >
            <Send aria-hidden="true" />
            {intl.formatMessage(actionButtons.resubmit)}
          </Button>
          {firstName ? (
            <p className="text-center text-xs text-muted-foreground">
              {intl.formatMessage(cmv.startsRound, { round: view.round + 1, name: firstName })}
            </p>
          ) : null}
        </div>
      ) : null}
      {withdraw ? (
        <div className="border-t pt-2">
          <Button
            variant="ghost"
            className="-ms-2 text-status-danger-fg hover:text-status-danger-fg"
            onClick={() => {
              onAction('withdraw')
            }}
          >
            {intl.formatMessage(actionButtons.withdraw)}
          </Button>
        </div>
      ) : null}
    </CardFrame>
  )
}
