import { useIntl } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { fullName } from '@/features/meetings/shared'
import { useMinutesItems } from './data'
import { useMinutesStanding } from './standing'
import { ReaderCard } from './ReaderCard'

/**
 * The meeting page's "Minutes to read" card (flows AF1, AE1) for a reader of circulated minutes (read, "No comments",
 * "Suggest a correction"). The secretaries, the reviewing chair and the approver read where the minutes stand in the
 * page's banner instead (`useMinutesStanding`, the `Meeting` boards, 2026-12-16).
 */
export function MinutesCard({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const standing = useMinutesStanding(m)
  const items = useMinutesItems(standing?.page, m.id)
  if (!standing?.readerCard) return null
  return <ReaderCard page={standing.page} meetingName={fullName(intl, m)} items={items} timeZone={m.timeZone} />
}
