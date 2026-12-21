import type { AnnotatedCopyResponse, AnnotationRecipientsResponse } from '@/api/generated/types.gen'
import type { FramePoint } from './frame'
import { inkBounds } from './tools'
import type { Audience, SharedMark } from './use-annotations'

/**
 * The rules behind sharing and the download with notes (Phase 5 E04 T6): where a shared note's author is shown, whom
 * an audience names, and what the band under the viewer's bar says.
 */

/** Where a shared mark's author is shown: a note's point, a highlight's first line, a drawing's corner. */
export function sharedPlace(mark: SharedMark): FramePoint {
  if (mark.point) return mark.point
  const first = mark.rects?.[0]
  if (first) return [first[0], first[1]]
  const box = mark.strokes ? inkBounds(mark.strokes) : undefined
  return box ? [box[0], box[1]] : [0, 0]
}

/** The people a note can be shared with, as the dialog has them: loading, could not be read, or the list. */
export type Recipients =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; members: { userId: string; name: string }[]; secretary: boolean }

/** The recipients' answer, in the dialog's terms. */
export function recipientsOf(data: AnnotationRecipientsResponse | undefined, failed: boolean): Recipients {
  if (failed) return { state: 'failed' }
  if (!data) return { state: 'loading' }
  return {
    state: 'ready',
    members: (data.members ?? []).flatMap((m) => (m.userId ? [{ userId: m.userId, name: m.name ?? '' }] : [])),
    secretary: Boolean(data.secretary),
  }
}

/** Whom [audience] names, in words ("Ana Silva, Ben Okafor and the secretary"), from the readers' names known. */
export function audienceWords(
  audience: Audience,
  recipients: Recipients,
  formatList: (items: string[]) => string,
  secretary: string,
): string | undefined {
  if (recipients.state !== 'ready') return undefined
  const names = audience.members.flatMap((id) => {
    const found = recipients.members.find((m) => m.userId === id)
    return found ? [found.name] : []
  })
  if (audience.secretary) names.push(secretary)
  return names.length ? formatList(names) : undefined
}

/** While a copy with notes is being prepared, its state is read this often. */
export const EXPORT_POLL_MS = 3000

/** The prepared file's address (an attachment, served once; E04 T4). */
export function annotatedUrl(meetingId: string, copyId: string): string {
  return `/api/v1/meetings/${encodeURIComponent(meetingId)}/book/copies/${encodeURIComponent(copyId)}/annotated`
}

/** What the band under the viewer's bar says about the copy with notes, if anything. */
export type Band = 'preparing' | 'ready' | 'expired' | 'failed' | undefined

/**
 * The band's state from the server's: preparing and ready always; failed and deleted after an hour only once this page
 * has seen it under way (a file prepared and left long ago is not brought up again); nothing once downloaded.
 */
export function bandOf(state: AnnotatedCopyResponse | undefined, followed: boolean): Band {
  switch (state?.state) {
    case 'PREPARING':
      return 'preparing'
    case 'READY':
      return 'ready'
    case 'FAILED':
      return followed ? 'failed' : undefined
    case 'DELETED':
      return followed && state.deletedBecause === 'EXPIRED' ? 'expired' : undefined
    default:
      return undefined
  }
}
