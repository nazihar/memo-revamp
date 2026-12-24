import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { confirmMinutes, makeMinutesDraft } from '@/api/generated/sdk.gen'
import type { MinutesCopySetResponse } from '@/api/generated/types.gen'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import type { CopySource } from './CopyViewer'
import { useMinutesWrite } from './data'
import { mn, mnv } from './messages'
import { ifMatch, refusal, type Minutes, type MinutesItem } from './words'

/** What the page has open: a step's dialog, or a copy to read. */
export type DeskOpen =
  | {
      kind:
        | 'remake'
        | 'send'
        | 'behalf'
        | 'withdraw'
        | 'end'
        | 'deadline'
        | 'ask'
        | 'copies'
        | 'none'
        | 'suggest'
        | 'approve'
    }
  | { kind: 'circulate'; noReviewer: boolean }
  | { kind: 'fill'; item: MinutesItem; restore: boolean }
  | { kind: 'copy'; copy: MinutesCopySetResponse }
  | { kind: 'read'; source: CopySource; title: string }

/**
 * The minutes page's work (the `Minutes` boards, 2026-12-17): what is open, the live region that says how a step went
 * (and, for the secretaries, that the draft is being made or checked; the page reads itself again meanwhile), a refusal
 * in words, and the steps run from the header (Make the draft, Approve the minutes). After a step the region takes the
 * focus, so a screen reader hears it and a keyboard user is back on the page.
 */
export function useMinutesDesk(page: Minutes | undefined, items: MinutesItem[]) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const [open, setOpen] = useState<DeskOpen>()
  const [said, setSaid] = useState<string>()
  const [refused, setRefused] = useState<string>()
  const [busy, setBusy] = useState(false)
  // Bumped after a step: the live region takes the focus.
  const [focus, setFocus] = useState(0)
  const statusId = useId()
  const manager = page?.viewerAccess === 'MANAGER'
  const working = manager && page.work?.state === 'PENDING'
  // The draft is being made or its current version checked: a step now would check it first and move the minutes on
  // under the page's version (412), so the steps wait for the check, which the page polls for.
  const pending = working || (manager && page.structure.pending)
  const wasPending = useRef(pending)
  useEffect(() => {
    if (wasPending.current && !pending && page?.work?.state !== 'FAILED') setSaid(intl.formatMessage(mn.madeReady))
    wasPending.current = pending
  }, [pending, page?.work?.state, intl])

  const focusStatus = () => {
    setFocus((n) => n + 1)
  }
  const done = (text: string) => {
    setOpen(undefined)
    setRefused(undefined)
    setSaid(text)
    focusStatus()
  }
  /** A job was asked for: the live region follows the job (it says when the draft is ready), not a result of ours. */
  const requested = () => {
    setOpen(undefined)
    setRefused(undefined)
    setSaid(undefined)
    focusStatus()
  }
  const run = async (step: () => Promise<void>) => {
    setBusy(true)
    setRefused(undefined)
    try {
      await step()
    } catch (problem) {
      setRefused(refusal(intl, problem))
    } finally {
      setBusy(false)
    }
  }
  const makeDraft = (p: Minutes) =>
    run(async () => {
      await write(['make'], (key) =>
        makeMinutesDraft({
          path: { meetingId: p.meetingId },
          headers: { 'Idempotency-Key': key },
          body: {},
          throwOnError: true,
        }),
      )
      requested()
    })
  /** The dialog says why when it is refused; [signatureId] is the signature the chair was shown (null: none). */
  const approve = async (p: Minutes, signatureId: string | null) => {
    const headers = ifMatch(p)
    const body = { signatureId }
    await write({ headers, body }, (key) =>
      withStepUp(() =>
        confirmMinutes({
          path: { meetingId: p.meetingId },
          headers: { 'Idempotency-Key': key, ...headers },
          body,
          throwOnError: true,
        }),
      ),
    )
    setOpen(undefined)
    toast.show(intl.formatMessage(mn.approvedNow), 'success')
  }

  const byId = new Map(items.map((i) => [i.itemId, i]))
  // What the live region says: the job's progress first, then the last step's result.
  const progress = working
    ? page.work?.kind === 'ITEM' && page.work.itemId
      ? intl.formatMessage(mnv.filling, { number: byId.get(page.work.itemId)?.number ?? '?' })
      : intl.formatMessage(mn.making)
    : manager && page.structure.pending
      ? intl.formatMessage(mn.checking)
      : said
  return {
    open,
    show: setOpen,
    close: () => {
      setOpen(undefined)
    },
    done,
    requested,
    refused,
    busy,
    pending,
    working,
    makeDraft,
    approve,
    status: { id: statusId, text: progress, focus },
  }
}

export type Desk = ReturnType<typeof useMinutesDesk>
