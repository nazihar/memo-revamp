import { Link } from '@tanstack/react-router'
import { Download, Plus, RotateCcw } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { StartFollowUp } from '../create/StartFollowUp'
import { referenceOf } from '../memo-fields'
import { om } from '../overview/overview-messages'
import { rsm } from '../page/restore-messages'
import { useRestoreMemo } from '../page/use-restore'
import { pm } from '../page/page-messages'
import { edm } from './ended-messages'
import { useRecordUrl } from './record-url'

/** A card in the right column that says what can be done now, with its one action under it. */
function NextCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5 text-card-foreground"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-meta leading-[19px] text-muted-foreground">{text}</p>
      </div>
      {children}
    </section>
  )
}

/**
 * **What next** (the ended boards): first in the right column. An approved memo's initiator closes it once the work is
 * done (CLOSE); a rejected, withdrawn or cancelled memo's authors can start a follow-up memo ("Trying again", "If the
 * request still stands"); a discarded draft's author can restore it, or start a new memo. Approvers and other readers have nothing to
 * do here. Phones put the action in the bottom bar instead ([EndedBar]).
 */
export function WhatNext({ view, author, onClose }: { view: MemoView; author: boolean; onClose: () => void }) {
  const intl = useIntl()
  const reference = referenceOf(intl, view.reference)
  switch (view.status) {
    case 'APPROVED':
      return view.allowedActions.includes('CLOSE') ? (
        <NextCard title={intl.formatMessage(edm.workDone)} text={intl.formatMessage(edm.workDoneText)}>
          <Button variant="outline" className="w-full" onClick={onClose}>
            {intl.formatMessage(pm.closeMemo)}
          </Button>
        </NextCard>
      ) : null
    case 'REJECTED':
    case 'WITHDRAWN':
    case 'CANCELLED':
      if (!author) return null
      return (
        <NextCard
          title={intl.formatMessage(view.status === 'CANCELLED' ? om.stillStands : om.tryAgain)}
          text={intl.formatMessage(
            view.status === 'REJECTED'
              ? om.tryAgainRejected
              : view.status === 'WITHDRAWN'
                ? om.tryAgainWithdrawn
                : om.stillStandsCancelled,
            { reference },
          )}
        >
          <StartFollowUp memoId={view.id} variant="default" className="w-full" />
        </NextCard>
      )
    case 'DISCARDED':
      if (!view.allowedActions.includes('RESTORE')) return null
      return (
        <NextCard title={intl.formatMessage(om.ifStillNeeded)} text={intl.formatMessage(om.ifStillNeededText)}>
          <Restore view={view} className="w-full" />
        </NextCard>
      )
    default:
      return null
  }
}

/** Restore a discarded draft (owner's update 29): it is a draft again, and this page with it. */
function Restore({ view, className }: { view: MemoView; className?: string }) {
  const intl = useIntl()
  const { restore, busy } = useRestoreMemo()
  return (
    <Button className={className} disabled={busy} onClick={() => void restore(view.id)}>
      <RotateCcw aria-hidden="true" />
      {intl.formatMessage(rsm.restore)}
    </Button>
  )
}

function NewMemo({ className }: { className?: string }) {
  const intl = useIntl()
  return (
    <Button className={className} render={<Link to="/memos/new" />}>
      <Plus aria-hidden="true" />
      {intl.formatMessage(om.newMemo)}
    </Button>
  )
}

/**
 * The phone's bottom bar on the ended boards: the one thing to do next. Approved: Close memo (its initiator) and
 * Download the final record; closed: Download final record; rejected, withdrawn and cancelled: Start a follow-up memo
 * (its authors); discarded: Restore the draft (its author), New memo for others. Nothing when there is nothing to do.
 */
export function EndedBar({ view, author, onClose }: { view: MemoView; author: boolean; onClose: () => void }) {
  const intl = useIntl()
  const url = useRecordUrl(view)
  const close = view.status === 'APPROVED' && view.allowedActions.includes('CLOSE')
  let content: ReactNode = null
  switch (view.status) {
    case 'APPROVED':
    case 'CLOSED':
      content =
        close || url ? (
          <>
            {close ? (
              <Button size="lg" variant="outline" className="flex-1" onClick={onClose}>
                {intl.formatMessage(pm.closeMemo)}
              </Button>
            ) : null}
            {url ? (
              <Button size="lg" className="flex-1" render={<a href={url} download />}>
                <Download aria-hidden="true" />
                {intl.formatMessage(close ? edm.downloadRecord : edm.downloadFinalRecord)}
              </Button>
            ) : null}
          </>
        ) : null
      break
    case 'REJECTED':
    case 'WITHDRAWN':
    case 'CANCELLED':
      content = author ? <StartFollowUp memoId={view.id} variant="default" className="h-11 flex-1" /> : null
      break
    case 'DISCARDED':
      content = view.allowedActions.includes('RESTORE') ? (
        <Restore view={view} className="h-11 flex-1" />
      ) : (
        <NewMemo className="h-11 flex-1" />
      )
      break
  }
  if (!content) return null
  return (
    <div
      // Fixed to the bottom as the decision bar is; index.css keeps what the browser scrolls to above it (WCAG 2.4.11).
      data-slot="decision-bar"
      className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      {content}
    </div>
  )
}
