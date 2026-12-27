import { Link } from '@tanstack/react-router'
import { Ban, Clock3 } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { ItemMemoResponse, MeetingResponse, PersonResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { statusLabels } from '@/features/memo/memo-messages'
import { statusIcon, statusTone } from '@/features/memo/memo-status'
import { MemoNews } from './ItemMemo'
import { im, imv } from './messages'
import { Notice } from './Notice'
import { useItemMemo } from './use-item-memo'

const known = (status: string): status is keyof typeof statusLabels => status in statusLabels

/**
 * The memo on an item as its organiser follows it (boards 3 and 4), before the meeting and while it runs: its number,
 * where it stands and for whom it waits, then who cannot read it yet, and whether it changed or was withdrawn.
 */
export function MemoCard({
  meeting: m,
  item,
  memo,
}: {
  meeting: Pick<MeetingResponse, 'id' | 'status'>
  item: { id: string; title: string }
  memo: ItemMemoResponse
}) {
  const intl = useIntl()
  const status = memo.status && known(memo.status) ? memo.status : undefined
  return (
    <>
      <div className="flex flex-col gap-1.5 rounded-lg border p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <span className="font-mono text-xs leading-[22px] text-muted-foreground">{memo.reference}</span>
          {status ? (
            <Badge tone={statusTone[status]} icon={statusIcon[status]}>
              {intl.formatMessage(statusLabels[status])}
            </Badge>
          ) : null}
        </div>
        <p dir="auto" className="font-semibold">
          {memo.subject ?? item.title}
        </p>
        {memo.waitingFor.length ? (
          <p className="text-muted-foreground">
            {intl.formatMessage(imv.waitingFor, { names: intl.formatList(memo.waitingFor.map((p) => p.name)) })}
          </p>
        ) : null}
        {memo.memoId ? (
          <Button
            variant="outline"
            className="mt-1 self-start"
            render={<Link to="/memos/$memoId" params={{ memoId: memo.memoId }} />}
          >
            {intl.formatMessage(im.open)}
          </Button>
        ) : null}
      </div>
      {memo.state === 'WITHDRAWN' ? null : <Readers meeting={m} itemId={item.id} memo={memo} />}
      <MemoNews meetingId={m.id} item={item} memo={memo} />
    </>
  )
}

/** Who of the meeting cannot read it: asked for, with a reminder once a day; answered no; or below its level. */
function Readers({
  meeting: m,
  itemId,
  memo,
}: {
  meeting: Pick<MeetingResponse, 'id' | 'status'>
  itemId: string
  memo: ItemMemoResponse
}) {
  const intl = useIntl()
  const act = useItemMemo(m.id, itemId)
  const o = memo.organiser
  if (!o) return null
  const named = (people: PersonResponse[]) => ({
    names: intl.formatList(
      people.map((p) => p.name),
      { type: 'conjunction' },
    ),
    count: people.length,
  })
  return (
    <>
      {o.waiting.length ? (
        <>
          <Notice look="warn" icon={Clock3}>
            {[
              intl.formatMessage(imv.cannotRead, named(o.waiting)),
              o.author ? intl.formatMessage(imv.asked, { name: o.author.name }) : intl.formatMessage(im.askedSomeone),
              m.status === 'DRAFT' ? intl.formatMessage(im.onceSent) : '',
            ]
              .filter(Boolean)
              .join(' ')}
          </Notice>
          <FormRefusal sentences={act.refusal ? [act.refusal] : []} />
          {o.canRemind ? (
            <Button variant="outline" className="self-start" disabled={act.busy} onClick={() => void act.remind()}>
              {o.author ? intl.formatMessage(imv.remind, { name: o.author.name }) : intl.formatMessage(im.remindThem)}
            </Button>
          ) : o.remindedAt ? (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(im.remindedToday)}</p>
          ) : null}
        </>
      ) : null}
      {o.refused.length ? (
        <Notice look="closed" icon={Ban}>
          {intl.formatMessage(imv.noAnswer, named(o.refused))}
        </Notice>
      ) : null}
      {o.uncleared.length ? (
        <Notice look="closed" icon={Ban}>
          {intl.formatMessage(imv.uncleared, named(o.uncleared))}
        </Notice>
      ) : null}
    </>
  )
}
