import { CircleCheck, Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { openSignatureRequest } from '@/api/generated/sdk.gen'
import type { SignatureRequestView, SignatureSlotView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { SectionError } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { cn } from '@/lib/utils'
import {
  applying,
  refusalWords,
  useRefreshSignatures,
  useSignatureRequests,
  useSignatureWrite,
  useSigningStatus,
  type SubjectKind,
} from './data'
import { CancelDialog, DetailsSheet, FailureLine, NameDialog, SignDialog, SignedViewer, SlotState } from './dialogs'
import { roleWords } from './words'
import { sg, sgv } from './messages'

type Open =
  | { kind: 'sign'; slot: SignatureSlotView }
  | { kind: 'name'; slot: SignatureSlotView }
  | { kind: 'cancel' }
  | { kind: 'details' }
  | { kind: 'read' }

/** What a page tells the signature parts about the document it shows. */
export interface Signable {
  kind: SubjectKind
  /** The record version's or the extract's id (the requests' subject); undefined while it is not known. */
  subjectId: string | undefined
  /** Made and current: signatures may be asked for by hand. */
  ready: boolean
  /** The viewer runs the committee's paperwork (a secretary not recused): Request, Cancel, Name a signer. */
  manager: boolean
  forumId: string
  /** "version 1 of the minutes record": what the sign dialog says is signed. */
  what: string
  /** The viewer's title for the document. */
  title: string
}

/**
 * A subject's signatures and what the viewer may do with them: the newest request, the dialogs, Request signatures, and
 * following a signature under way (design E06 §6). Shared by the minutes' card and an extract's line.
 */
function useSignatures(s: Signable) {
  const intl = useIntl()
  const toast = useToast()
  const status = useSigningStatus()
  const requests = useSignatureRequests(s.kind, s.subjectId, status.enabled)
  const refresh = useRefreshSignatures()
  const write = useSignatureWrite()
  const [open, setOpen] = useState<Open>()
  const [refused, setRefused] = useState<string>()
  const [requesting, setRequesting] = useState(false)
  const view = requests.current
  const again = () => (s.subjectId ? refresh(s.kind, s.subjectId) : Promise.resolve())
  const close = () => {
    setOpen(undefined)
  }
  const request = async () => {
    if (!s.subjectId) return
    setRequesting(true)
    setRefused(undefined)
    const body = { subjectKind: s.kind, subjectId: s.subjectId }
    try {
      await write(body, (key) =>
        openSignatureRequest({ headers: { 'Idempotency-Key': key }, body, throwOnError: true }),
      )
      toast.show(intl.formatMessage(sg.requested), 'success')
    } catch (problem) {
      setRefused(refusalWords(intl, problem))
    } finally {
      setRequesting(false)
      await again()
    }
  }
  const dialogs =
    view && open ? (
      <>
        {open.kind === 'sign' ? (
          <SignDialog
            view={view}
            slot={open.slot}
            what={s.what}
            test={status.test}
            onRead={() => {
              setOpen({ kind: 'read' })
            }}
            onSigned={() => {
              close()
              requests.follow()
              void again()
            }}
            onRefused={() => void again()}
            onClose={close}
          />
        ) : null}
        {open.kind === 'name' ? (
          <NameDialog
            view={view}
            slot={open.slot}
            forumId={s.forumId}
            officersOnly={s.kind === 'RESOLUTION_EXTRACT'}
            onNamed={() => {
              close()
              toast.show(intl.formatMessage(sg.named), 'success')
              void again()
            }}
            onClose={close}
          />
        ) : null}
        {open.kind === 'cancel' ? (
          <CancelDialog
            view={view}
            onCancelled={() => {
              close()
              toast.show(intl.formatMessage(sg.cancelled), 'success')
              void again()
            }}
            onRefused={() => void again()}
            onClose={close}
          />
        ) : null}
        {open.kind === 'details' ? (
          <DetailsSheet
            view={view}
            onOpen={() => {
              setOpen({ kind: 'read' })
            }}
            onChecked={(before) => {
              requests.followCheck(before)
            }}
            onClose={close}
          />
        ) : null}
        {open.kind === 'read' ? (
          <SignedViewer kind={s.kind} requestId={view.id} title={s.title} onClose={close} />
        ) : null}
      </>
    ) : null
  return { status, requests, view, setOpen, dialogs, request, requesting, refused }
}

/** The viewer's own slot when they may sign it now (waiting for them, or failed and to be tried again). */
function mySlot(view: SignatureRequestView): SignatureSlotView | undefined {
  if (!view.mine.canSign || view.state !== 'OPEN') return undefined
  return view.slots.find((x) => x.id === view.mine.slotId) ?? view.slots.find((x) => x.state === 'WAITING' && !x.signer)
}

/** Why the viewer, who holds a slot, cannot sign it now: in words, for the reasons that are theirs to act on. */
function blockedWords(view: SignatureRequestView): (typeof sg)[keyof typeof sg] | undefined {
  if (view.mine.canSign || !view.mine.slotId || view.state !== 'OPEN') return undefined
  switch (view.mine.reason) {
    case 'CANNOT_READ':
    case 'NO_CERTIFICATE':
    case 'CERTIFICATE_NOT_VALID':
      return sg[view.mine.reason]
    default:
      return undefined
  }
}

/**
 * The Signatures card under the minutes record (flows S1, S2; design E06 §6): a row per slot with the role, the signer
 * and its state ("Signed 12 Dec 2026, 14:05", "Waiting", "Signing…", "Signing failed"), the test line, Sign the minutes
 * for the viewer whose signature it waits for, and for a secretary Request signatures, Name a signer or Change signer
 * and Cancel signatures. Details opens the sheet. Absent when signing is off, and for a reader with nothing to see.
 */
export function SignaturesCard(s: Signable) {
  const intl = useIntl()
  const { status, requests, view, setOpen, dialogs, request, requesting, refused } = useSignatures(s)
  if (!status.enabled || !s.subjectId) return null
  const { query, timedOut, follow } = requests
  if (query.isPending) return null
  if (query.isError) {
    if (isProblem(query.error) && (query.error.status === 404 || query.error.status === 403)) return null
    return <SectionError title={intl.formatMessage(sg.card)} error={query.error} onRetry={() => void query.refetch()} />
  }
  const live = view && view.state !== 'SUPERSEDED' && view.state !== 'CANCELLED' ? view : undefined
  const canRequest = s.manager && s.ready && !live
  if (!view && !canRequest) return null
  const mine = live ? mySlot(live) : undefined
  const blocked = live ? blockedWords(live) : undefined
  const record = s.kind === 'MINUTES_RECORD'
  const summary: ReactNode = live
    ? live.state === 'COMPLETE'
      ? intl.formatMessage(record ? sg.fullySignedRecord : sg.fullySignedExtract)
      : timedOut
        ? intl.formatMessage(sg.stillSigning)
        : ''
    : view?.state === 'CANCELLED'
      ? intl.formatMessage(sgv.cancelledLine, {
          date: intl.formatDate(view.closedAt ?? view.openedAt, { dateStyle: 'medium' }),
          reason: view.cancelReason ?? '',
        })
      : view?.state === 'SUPERSEDED'
        ? intl.formatMessage(sg.superseded)
        : intl.formatMessage(sg.none)
  return (
    <CardFrame
      id={`signatures-${s.subjectId}`}
      title={intl.formatMessage(sg.card)}
      sub={intl.formatMessage(sg.cardLeadRecord)}
      strong={Boolean(mine)}
      end={
        live ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpen({ kind: 'details' })
            }}
          >
            {intl.formatMessage(sg.details)}
          </Button>
        ) : null
      }
    >
      {live && status.test ? (
        <p className="flex items-center gap-2 text-meta text-muted-foreground">
          <Info aria-hidden="true" className="size-3.5 shrink-0" />
          {intl.formatMessage(sg.testLine)}
        </p>
      ) : null}
      <p
        role="status"
        className={cn(
          'flex items-center gap-2 text-sm',
          !summary && 'sr-only',
          live?.state === 'COMPLETE' && 'rounded-md bg-status-ok-bg p-3 text-status-ok-fg',
        )}
      >
        {live?.state === 'COMPLETE' ? <CircleCheck aria-hidden="true" className="size-4 shrink-0" /> : null}
        {summary}
      </p>
      {timedOut ? (
        <div>
          <Button variant="outline" size="sm" onClick={follow}>
            {intl.formatMessage(sg.refresh)}
          </Button>
        </div>
      ) : null}
      {live ? (
        <ul className="flex flex-col divide-y divide-border/60">
          {live.slots
            .filter((slot) => slot.state !== 'VOID')
            .map((slot) => (
              <SlotRow
                key={slot.id}
                slot={slot}
                mine={live.mine.slotId === slot.id && Boolean(slot.signer)}
                {...(s.manager && live.state === 'OPEN' && slot.state === 'WAITING'
                  ? {
                      onName: () => {
                        setOpen({ kind: 'name', slot })
                      },
                    }
                  : {})}
              />
            ))}
        </ul>
      ) : null}
      {blocked ? <p className="text-sm text-status-warn-fg">{intl.formatMessage(blocked)}</p> : null}
      {mine || (live && s.manager && live.state === 'OPEN' && !applying(live)) || canRequest ? (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {mine ? (
            <Button
              size="room"
              onClick={() => {
                setOpen({ kind: 'sign', slot: mine })
              }}
            >
              {mine.state === 'FAILED'
                ? intl.formatMessage(sg.tryAgain)
                : intl.formatMessage(record ? sg.signRecord : sg.signExtract)}
            </Button>
          ) : null}
          {live && s.manager && live.state === 'OPEN' && !applying(live) ? (
            <Button
              variant="reject"
              size="room"
              onClick={() => {
                setOpen({ kind: 'cancel' })
              }}
            >
              {intl.formatMessage(sg.cancelRequest)}
            </Button>
          ) : null}
          {canRequest ? (
            <Button variant="outline" size="room" disabled={requesting} onClick={() => void request()}>
              {intl.formatMessage(sg.request)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {refused ? <FormRefusal sentences={[refused]} /> : null}
      {dialogs}
    </CardFrame>
  )
}

/** One signature: the role, who signs (or "No signer named yet"), the state, and a secretary's Name or Change signer. */
function SlotRow({ slot, mine, onName }: { slot: SignatureSlotView; mine: boolean; onName?: () => void }) {
  const intl = useIntl()
  const role = roleWords(intl, slot.role)
  return (
    <li className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 first:pt-0 last:pb-0">
      <span className="flex min-w-0 flex-[1_1_12rem] flex-col gap-px">
        <span className="text-sm font-medium">{role}</span>
        <span className="text-meta text-muted-foreground">
          {slot.signer ? slot.signer.name : intl.formatMessage(sg.noSigner)}
          {mine ? <span className="ms-1">{intl.formatMessage(sg.you)}</span> : null}
        </span>
        <FailureLine slot={slot} />
      </span>
      <SlotState slot={slot} />
      {onName ? (
        <Button
          variant="outline"
          size="sm"
          aria-label={
            slot.signer
              ? intl.formatMessage(sgv.signerChange, { role, name: slot.signer.name })
              : intl.formatMessage(sgv.signerName, { role })
          }
          onClick={onName}
        >
          {intl.formatMessage(slot.signer ? sg.changeSigner : sg.nameSigner)}
        </Button>
      ) : null}
    </li>
  )
}

/**
 * An extract's signatures on the resolution page (flow S4): a line with its state ("Signed by Issuing secretary",
 * "Waiting for your signature", "Waiting for 1 signature"), Sign for the viewer whose signature it waits for, Details,
 * and for a secretary Request signatures.
 */
export function ExtractSignatures(s: Signable) {
  const intl = useIntl()
  const { status, requests, view, setOpen, dialogs, request, requesting, refused } = useSignatures(s)
  if (!status.enabled || !s.subjectId || requests.query.isPending || requests.query.isError) return null
  const live = view && view.state !== 'SUPERSEDED' && view.state !== 'CANCELLED' ? view : undefined
  const canRequest = s.manager && s.ready && !live
  if (!live && !canRequest) return null
  const mine = live ? mySlot(live) : undefined
  const signed = live?.slots.filter((x) => x.state === 'SIGNED') ?? []
  const waiting = live?.slots.filter((x) => x.state !== 'SIGNED' && x.state !== 'VOID').length ?? 0
  const line = !live
    ? intl.formatMessage(sg.none)
    : live.state === 'COMPLETE'
      ? intl.formatMessage(sgv.signedBy, {
          names: intl.formatList(
            signed.map((x) => x.signer?.name ?? roleWords(intl, x.role)),
            { type: 'conjunction' },
          ),
        })
      : mine
        ? intl.formatMessage(sg.extractWaitingYou)
        : applying(live)
          ? intl.formatMessage(sg.applying)
          : intl.formatMessage(sgv.waitingFor, { count: waiting })
  return (
    <span className="flex basis-full flex-wrap items-center gap-2">
      <span role="status" className="flex items-center gap-1.5 text-meta">
        {live?.state === 'COMPLETE' ? (
          <CircleCheck aria-hidden="true" className="size-3.5 shrink-0 text-status-ok-fg" />
        ) : null}
        {line}
      </span>
      <span className="ms-auto flex flex-wrap gap-2 max-sm:w-full">
        {mine ? (
          <Button
            size="sm"
            className="max-sm:flex-1"
            onClick={() => {
              setOpen({ kind: 'sign', slot: mine })
            }}
          >
            {intl.formatMessage(mine.state === 'FAILED' ? sg.tryAgain : sg.sign)}
          </Button>
        ) : null}
        {live ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:flex-1"
            onClick={() => {
              setOpen({ kind: 'details' })
            }}
          >
            {intl.formatMessage(sg.details)}
          </Button>
        ) : null}
        {canRequest ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:flex-1"
            disabled={requesting}
            onClick={() => void request()}
          >
            {intl.formatMessage(sg.request)}
          </Button>
        ) : null}
      </span>
      {refused ? (
        <span className="basis-full">
          <FormRefusal sentences={[refused]} />
        </span>
      ) : null}
      {dialogs}
    </span>
  )
}

/** Under a redacted copy (flow S5): the full record is signed, the copy is not. */
export function RedactedCopyLine({ fullRecordSigned }: { fullRecordSigned: boolean }) {
  const intl = useIntl()
  const status = useSigningStatus()
  if (!status.enabled || !fullRecordSigned) return null
  return <p className="text-meta text-muted-foreground">{intl.formatMessage(sg.redactedLine)}</p>
}
