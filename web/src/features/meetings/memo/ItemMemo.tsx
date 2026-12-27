import { useNavigate } from '@tanstack/react-router'
import { Lock, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { ItemMemoResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { FormRefusal } from '@/components/ui/form'
import { shortDay } from '../open/words'
import { MemoChangesDialog } from './MemoChanges'
import { im, imv } from './messages'
import { Notice } from './Notice'
import { useItemMemo } from './use-item-memo'

/** What the reader of an agenda is told of the memo on [item] (boards 3 and 5): closed to them, changed, or withdrawn. */
export function ItemMemo({ meetingId, item }: { meetingId: string; item: MemberItemResponse }) {
  const intl = useIntl()
  const memo = item.memo
  if (!memo) return null
  if (item.access === 'HIDDEN') {
    const words = memo.state === 'WITHDRAWN' ? im.closedWithdrawn : memo.state === 'REFUSED' ? im.refused : im.waiting
    return (
      <Notice look="closed" icon={Lock}>
        {intl.formatMessage(words)}
      </Notice>
    )
  }
  return memo.organiser ? (
    <OrganiserMemo meetingId={meetingId} item={item} memo={memo} />
  ) : (
    <ReaderMemo meetingId={meetingId} itemId={item.id} memo={memo} />
  )
}

function ReaderMemo({ meetingId, itemId, memo }: { meetingId: string; itemId: string; memo: ItemMemoResponse }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  if (memo.state === 'WITHDRAWN') {
    return (
      <Notice look="closed" icon={Lock}>
        {memo.withdrawnAt
          ? intl.formatMessage(imv.withdrawnOn, { date: shortDay(intl, memo.withdrawnAt) })
          : intl.formatMessage(im.closedWithdrawn)}
      </Notice>
    )
  }
  if (!memo.changedAt) return null
  return (
    <>
      <Notice look="warn" icon={TriangleAlert}>
        <span className="me-1">{intl.formatMessage(imv.changedOn, { date: shortDay(intl, memo.changedAt) })}</span>
        <span className="me-1 max-sm:hidden">{intl.formatMessage(im.papersBelow)}</span>
        {memo.changedRevision != null ? (
          <button
            type="button"
            className="inline-flex min-h-6 cursor-pointer items-center underline underline-offset-4 touch:min-h-11 print:hidden"
            onClick={() => {
              setOpen(true)
            }}
          >
            {intl.formatMessage(im.seeChanges)}
          </button>
        ) : null}
      </Notice>
      {open && memo.changedRevision != null ? (
        <MemoChangesDialog
          meetingId={meetingId}
          itemId={itemId}
          revision={memo.changedRevision}
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

/** The organiser's on the meeting's page: parting with a withdrawn memo goes on in the agenda, where it is sent out. */
function OrganiserMemo({
  meetingId,
  item,
  memo,
}: {
  meetingId: string
  item: MemberItemResponse
  memo: ItemMemoResponse
}) {
  const navigate = useNavigate()
  const toAgenda = () => void navigate({ to: '/meetings/$meetingId/agenda', params: { meetingId } })
  return (
    <MemoNews
      meetingId={meetingId}
      item={{ id: item.id, title: item.title ?? '' }}
      memo={memo}
      removable
      onParted={toAgenda}
    />
  )
}

/**
 * What the organiser is told of the memo on an item, with what to do about it: "Tell them" once after a change, and for
 * a withdrawn one "Keep as a plain item" or, where the page has no Remove of its own ([removable]), "Remove the item".
 */
export function MemoNews({
  meetingId,
  item,
  memo,
  removable = false,
  onParted,
}: {
  meetingId: string
  item: { id: string; title: string }
  memo: ItemMemoResponse
  removable?: boolean
  onParted?: (() => void) | undefined
}) {
  const intl = useIntl()
  const act = useItemMemo(meetingId, item.id)
  const [dialog, setDialog] = useState<'changes' | 'remove'>()
  const organiser = memo.organiser
  const day = (at: string) => shortDay(intl, at)
  const refusal = <FormRefusal sentences={act.refusal ? [act.refusal] : []} />
  if (memo.state === 'WITHDRAWN') {
    return (
      <div className="flex flex-col gap-3 print:hidden">
        <Notice look="warn" icon={TriangleAlert}>
          {memo.withdrawnAt
            ? intl.formatMessage(imv.withdrawnTold, { date: day(memo.withdrawnAt) })
            : intl.formatMessage(im.closedWithdrawn)}
        </Notice>
        {refusal}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={act.busy}
            onClick={() => {
              void act.keep().then((done) => {
                if (done) onParted?.()
              })
            }}
          >
            {intl.formatMessage(im.keep)}
          </Button>
          {removable ? (
            <Button
              variant="reject"
              disabled={act.busy}
              onClick={() => {
                setDialog('remove')
              }}
            >
              {intl.formatMessage(im.remove)}
            </Button>
          ) : null}
        </div>
        {dialog === 'remove' ? (
          <AlertDialog
            open
            onOpenChange={(open) => {
              if (!open) setDialog(undefined)
            }}
            title={intl.formatMessage(imv.removeTitle, { title: item.title })}
            description={intl.formatMessage(im.removeText)}
            confirmLabel={intl.formatMessage(im.remove)}
            cancelLabel={intl.formatMessage(im.cancel)}
            destructive
            onConfirm={() => {
              void act.remove().then((done) => {
                if (done) onParted?.()
              })
            }}
          />
        ) : null}
      </div>
    )
  }
  if (!memo.changedAt || !organiser) return null
  const count = organiser.toTell
  const date = day(memo.changedAt)
  return (
    <div className="flex flex-col gap-3 print:hidden">
      <Notice look="warn" icon={TriangleAlert}>
        {organiser.changedBy
          ? intl.formatMessage(imv.changedBy, { name: organiser.changedBy.name, date, count })
          : intl.formatMessage(imv.changedOld, { date, count })}
        {organiser.toldAt ? (
          <span className="ms-1">{intl.formatMessage(imv.toldOn, { date: day(organiser.toldAt) })}</span>
        ) : null}
      </Notice>
      {refusal}
      <div className="flex flex-wrap gap-2">
        {organiser.toldAt || !count ? null : (
          <Button disabled={act.busy} onClick={() => void act.tell()}>
            {intl.formatMessage(im.tell)}
          </Button>
        )}
        {memo.changedRevision != null ? (
          <Button
            variant="outline"
            onClick={() => {
              setDialog('changes')
            }}
          >
            {intl.formatMessage(im.seeChanges)}
          </Button>
        ) : null}
      </div>
      {dialog === 'changes' && memo.changedRevision != null ? (
        <MemoChangesDialog
          meetingId={meetingId}
          itemId={item.id}
          revision={memo.changedRevision}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
    </div>
  )
}
