import { useQuery } from '@tanstack/react-query'
import { Check, CircleCheck, CircleX, Clock3, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getMeetingAgendaOptions,
  getMeetingAttendanceOptions,
  getMeetingQuorumChangesOptions,
  getMeetingQuorumOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { LiveQuorumResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { Button } from '@/components/ui/button'
import { StateBanner } from '@/components/page/StateBanner'
import { STATE_EDGE } from '@/components/page/state-tones'
import { useLiveInterval } from '@/lib/live/live'
import { cn } from '@/lib/utils'
import { sm } from '../page/messages'
import { ItemQuorumDialog } from './ItemQuorumDialog'
import { am, amv } from './messages'
import { useQuorumPolicy } from './policy'
import { agendaItems, clock, itemStart, itemWords, LIVE_REFRESH_MS, unmetWords } from './words'

/**
 * The live quorum (flow Y1) for the officers of a meeting in progress, above the agenda and the register: the meeting's
 * quorum and the item in progress's in words ("Quorate — meeting: 5 of 7 present, 4 needed."), why an item is not
 * quorate, and since when the meeting is not; refreshed as soon as it changes while the live channel is live (E07 T4),
 * every 15 seconds otherwise. A change between quorate and not is announced politely ("Quorum lost …", "Quorum
 * restored …"); the state is always in words, with an icon, never in colour alone. "Quorum by item" opens the per-item view (Y2). Said in the page's banner (the `Meeting` boards, 2026-12-16): the
 * meeting's line as its title, the conditions not met and the item's line under it; red when quorum is lost.
 */
export function QuorumBanner({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const path = { path: { meetingId: m.id } }
  const refetchInterval = useLiveInterval(LIVE_REFRESH_MS, m.id)
  const register = useQuery({ ...getMeetingAttendanceOptions(path), refetchInterval })
  const itemId = register.data?.itemInProgress?.itemId
  const item = useQuery({
    ...getMeetingQuorumOptions({ ...path, query: { itemId: itemId ?? '' } }),
    enabled: itemId != null,
    refetchInterval,
  })
  const changes = useQuery({ ...getMeetingQuorumChangesOptions(path), refetchInterval })
  const agenda = useQuery(getMeetingAgendaOptions(path))
  const { labels, rule } = useQuorumPolicy(m)
  const [opened, setOpened] = useState(false)
  // The polite announcement of a change, set only when the state changes after the banner first showed it.
  const [seen, setSeen] = useState<boolean>()
  const [announcement, setAnnouncement] = useState('')

  const quorum = register.data?.quorum
  if (quorum && quorum.quorate !== seen) {
    if (seen !== undefined) {
      const numbers = { present: quorum.present, basis: quorum.basis, needed: quorum.needed }
      setAnnouncement(intl.formatMessage(quorum.quorate ? amv.announceRestored : amv.announceLost, numbers))
    }
    setSeen(quorum.quorate)
  }

  const items = agendaItems(agenda.data)
  const lost = quorum && !quorum.quorate ? changes.data?.findLast((c) => c.level === 'MEETING') : undefined
  const since = lost?.kind === 'LOST' ? lost : undefined
  const itemName = itemId ? itemStart(intl, items, itemId) : undefined

  const numbers = quorum ? { present: quorum.present, basis: quorum.basis, needed: quorum.needed } : undefined
  const title = register.isPending
    ? intl.formatMessage(am.quorumLoading)
    : !quorum || !numbers
      ? intl.formatMessage(am.quorumUnavailable)
      : since?.itemId
        ? intl.formatMessage(amv.lostSinceDuring, {
            ...numbers,
            at: clock(intl, since.at, m.timeZone),
            item: itemWords(intl, items, since.itemId),
          })
        : since
          ? intl.formatMessage(amv.lostSince, { ...numbers, at: clock(intl, since.at, m.timeZone) })
          : intl.formatMessage(quorum.quorate ? amv.meetingQuorate : amv.meetingWaiting, numbers)
  const tone = !quorum ? 'info' : quorum.quorate ? 'ok' : 'danger'

  return (
    <StateBanner
      label={intl.formatMessage(sm.whereItStands)}
      tone={tone}
      icon={!quorum ? Clock3 : quorum.quorate ? CircleCheck : CircleX}
      title={title}
      lines={quorum && !quorum.quorate ? [intl.formatMessage(am.noDecision)] : []}
      className="print:hidden"
      action={
        <Button
          variant="outline"
          onClick={() => {
            setOpened(true)
          }}
        >
          {intl.formatMessage(am.byItemOpen)}
        </Button>
      }
    >
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {quorum && !quorum.quorate ? <Unmet quorum={quorum} labels={labels} /> : null}
      {quorum && itemName && item.data ? (
        <ItemLine
          quorum={item.data}
          name={itemName}
          recusedCount={rule?.recusedCount ?? false}
          edge={STATE_EDGE[tone]}
        />
      ) : null}
      {opened ? (
        <ItemQuorumDialog
          meeting={m}
          {...(itemId ? { itemId } : {})}
          onClose={() => {
            setOpened(false)
          }}
        />
      ) : null}
    </StateBanner>
  )
}

/** The conditions of the rule not met, one line each. */
function Unmet({ quorum, labels }: { quorum: LiveQuorumResponse; labels: Record<string, string> }) {
  const intl = useIntl()
  const lines = quorum.unmet.filter((u) => u.kind !== 'COUNT')
  if (!lines.length) return null
  return (
    <ul className="flex list-disc flex-col gap-1 ps-5 text-sm sm:ms-[50px]">
      {lines.map((u, i) => (
        <li key={`${u.kind ?? ''}-${String(i)}`}>{unmetWords(intl, u, labels)}</li>
      ))}
    </ul>
  )
}

/**
 * The item in progress: "Item 5: 3 of 7 counted, 4 needed — not quorate", and why ("2 members have declared an interest
 * and do not count for it"); the counts only for an officer recused from the item (no seats).
 */
function ItemLine({
  quorum,
  name,
  recusedCount,
  edge,
}: {
  quorum: LiveQuorumResponse
  name: string
  recusedCount: boolean
  edge: string
}) {
  const intl = useIntl()
  const numbers = { item: name, present: quorum.present, basis: quorum.basis, needed: quorum.needed }
  // Members in the room who declared an interest, not counted for the item (with the rule's `recusedCount` off).
  const declared = recusedCount ? 0 : (quorum.seats ?? []).filter((s) => s.recused && s.filledBy != null).length
  return (
    <div className={cn('flex flex-col gap-1 border-t pt-2 text-sm', edge)}>
      <p className="flex items-start gap-2">
        {quorum.quorate ? (
          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
        ) : (
          <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-danger-fg" />
        )}
        <span>{intl.formatMessage(quorum.quorate ? amv.itemQuorate : amv.itemNotQuorate, numbers)}</span>
      </p>
      {!quorum.quorate && declared > 0 ? (
        <p>{intl.formatMessage(amv.itemDeclared, { item: name, count: declared })}</p>
      ) : null}
    </div>
  )
}
