import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoActionsOptions, getMemoActionsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { giveMemoAction } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { RagBadge } from '../RagBadge'
import { ownerWords } from '../words'
import { om } from './messages'
import { whereFrom } from './where-from'

const GiveActionDialog = lazy(() =>
  import('./GiveActionDialog').then((module) => ({ default: module.GiveActionDialog })),
)

/**
 * The memo page's Actions card (board `memo-meeting/actions` 2): the actions given from the memo, and those a meeting gave
 * while discussing it, each only to readers who may open it (the server leaves the others out and says nothing of them).
 * Add an action is the author's, a co-author's or an approver's once the memo was submitted. Without actions the card is
 * one line with the button; for a reader with neither, nothing.
 */
export function MemoActions({ memo }: { memo: Pick<MemoView, 'id' | 'reference' | 'subject'> }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const path = { memoId: memo.id }
  const found = useQuery(getMemoActionsOptions({ path })).data
  if (!found || (found.actions.length === 0 && !found.mayGive)) return null
  const rows = found.actions
  return (
    <CardFrame
      id="memo-actions"
      title={
        rows.length ? intl.formatMessage(om.cardTitleCount, { count: rows.length }) : intl.formatMessage(om.cardTitle)
      }
      end={
        found.mayGive ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAdding(true)
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(om.add)}
          </Button>
        ) : undefined
      }
    >
      {rows.length ? (
        <ul className="flex flex-col divide-y">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-col items-start gap-1 py-2.5 first:pt-0 last:pb-0">
              <Link
                to="/actions/$actionId"
                params={{ actionId: a.id }}
                className="text-sm font-medium break-words underline-offset-4 hover:underline"
              >
                {a.title}
              </Link>
              <span className="text-meta text-muted-foreground">
                {intl.formatMessage(a.sourceKind === 'MEMO' ? om.cardLine : om.cardLineFrom, {
                  owner: ownerWords(intl, a.owner) ?? '',
                  date: a.dueDate
                    ? intl.formatDate(`${a.dueDate}T12:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })
                    : '',
                  from: whereFrom(intl, a).name,
                })}
              </span>
              <RagBadge rag={a.rag} />
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <Suspense fallback={null}>
          <GiveActionDialog
            from={intl.formatMessage(om.fromMemo, {
              memo: memo.reference ? `${memo.reference}, ${memo.subject}` : memo.subject,
            })}
            notYet={intl.formatMessage(om.refusedDraft)}
            give={async (headers, body) => (await giveMemoAction({ path, headers, body, throwOnError: true })).data}
            onClose={() => {
              setAdding(false)
            }}
            onGiven={(_, said) => {
              setAdding(false)
              void queryClient.invalidateQueries({ queryKey: getMemoActionsQueryKey({ path }) })
              toast.show(said, 'success')
            }}
          />
        </Suspense>
      ) : null}
    </CardFrame>
  )
}
