import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getMemoOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoSignaturesView, MemoView } from '@/api/generated/types.gen'
import { EditorBar, EditorFrame } from '@/components/page/EditorFrame'
import { ErrorState, LoadingState } from '@/components/page/States'
import { lazy, Suspense, type ReactNode } from 'react'
import { sm, smv } from './signature-messages'
import { useSignatures } from './use-signatures'

const PlacesEditor = lazy(() => import('./PlacesEditor'))

/**
 * `/memos/$memoId/signatures`: where each approver signs (the "Where each signature goes" board), for the memo's initiator
 * while they hold it. The document's pages fill the window, with who signs beside them.
 */
export function PlacesPage({ memoId }: { memoId: string }) {
  const intl = useIntl()
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const found = useSignatures(memo.data)
  const view = memo.data
  if (!view || (view.document && (!found.data || found.isPlaceholderData))) {
    const failed = memo.isError ? memo : found.isError ? found : undefined
    return (
      <Frame memoId={memoId} memo={view}>
        <div className="p-6">
          {failed ? <ErrorState error={failed.error} onRetry={() => void failed.refetch()} /> : <LoadingState />}
        </div>
      </Frame>
    )
  }
  const may = view.allowedActions.some((a) => a === 'SUBMIT' || a === 'RESUBMIT')
  const signatures: MemoSignaturesView = found.data ?? { ready: true, signatures: [] }
  const said = !may
    ? sm.locked
    : !view.document || !signatures.signatures.length
      ? sm.noApprovers
      : !signatures.ready
        ? sm.preparing
        : undefined
  if (said) {
    return (
      <Frame memoId={memoId} memo={view}>
        <p role="status" className="mx-auto max-w-prose p-8 text-base">
          {intl.formatMessage(said)}
        </p>
      </Frame>
    )
  }
  return (
    <Suspense
      fallback={
        <Frame memoId={memoId} memo={view}>
          <LoadingState />
        </Frame>
      }
    >
      {/* Another version of the document, or other approvers: the places from the start. */}
      <PlacesEditor
        key={`${signatures.documentVersionId ?? ''}-${String(view.version)}`}
        memo={view}
        signatures={signatures}
      />
    </Suspense>
  )
}

function Frame({ memoId, memo, children }: { memoId: string; memo: MemoView | undefined; children: ReactNode }) {
  const intl = useIntl()
  return (
    <EditorFrame labelledBy="places-title">
      <EditorBar
        back={{
          to: `/memos/${memoId}`,
          label: intl.formatMessage(memo?.status === 'DRAFT' ? sm.backToDraft : sm.back),
        }}
        titleId="places-title"
        title={memo ? intl.formatMessage(smv.title, { subject: memo.subject }) : intl.formatMessage(sm.whoSigns)}
      />
      {children}
    </EditorFrame>
  )
}
