import type { IntlShape } from 'react-intl'
import type { ActionResponse, ActionSummary } from '@/api/generated/types.gen'
import { om } from './messages'

/** The place an action comes from, and a quieter second line. */
export interface WhereFrom {
  name: string
  detail?: string | undefined
}

/**
 * Where an action comes from, in words: its committee, with the meeting and item under it; the memo by its number, with
 * its subject under it; or the meeting. The server names a memo or a meeting only to those who may open it, so for
 * everyone else this is "A memo" or "A meeting".
 */
export function whereFrom(
  intl: IntlShape,
  a: Pick<ActionSummary, 'committee' | 'sourceKind' | 'sourceLabel' | 'sourceTitle' | 'memoId' | 'meetingId'>,
): WhereFrom {
  if (a.committee) {
    const own = a.sourceKind === 'DIRECT' || a.sourceLabel === a.committee
    return { name: a.committee, detail: own ? undefined : a.sourceLabel }
  }
  if (a.sourceKind === 'MEMO') {
    return a.memoId
      ? { name: intl.formatMessage(om.memoNamed, { reference: a.sourceLabel }), detail: a.sourceTitle ?? undefined }
      : { name: intl.formatMessage(om.aMemo) }
  }
  // A meeting's number is its title: the server gives it only with the meeting.
  return { name: a.meetingId ? a.sourceLabel : intl.formatMessage(om.aMeeting) }
}

/** [whereFrom] of the action page's action. */
export function whereFromPage(intl: IntlShape, a: ActionResponse): WhereFrom {
  return whereFrom(intl, {
    committee: a.committee ?? null,
    sourceKind: a.source.kind,
    sourceLabel: a.source.label,
    sourceTitle: a.source.itemTitle ?? null,
    memoId: a.source.memoId ?? null,
    meetingId: a.source.meetingId ?? null,
  })
}

/** Whoever gave the action owns it, or holds the owner's task: nobody else verifies it. */
export function givenToOneself(a: Pick<ActionResponse, 'organiser' | 'owner'>): boolean {
  const giver = a.organiser?.id
  return giver !== undefined && (giver === a.owner?.holder?.id || giver === a.owner?.person?.id)
}
