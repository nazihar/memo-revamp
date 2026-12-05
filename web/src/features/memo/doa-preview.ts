import { useQuery } from '@tanstack/react-query'
import { previewMemoDoa } from '@/api/generated/sdk.gen'
import type { DoaMemberView, DoaPreviewView } from '@/api/generated/types.gen'
import { namesPosition, type RouteItem } from './route-entry'

/**
 * The initiator's DoA preview (`POST /memos/{id}/doa-preview`), read once per version of the memo: saving the route or
 * the details moves the version, so the preview is read again (design §10.1). Only the initiator may ask ([enabled]).
 */
export function useDoaPreview(memoId: string, version: number | undefined, enabled = true) {
  return useQuery({
    queryKey: ['memo-doa-preview', memoId, version],
    queryFn: async () => (await previewMemoDoa({ path: { id: memoId }, throwOnError: true })).data,
    enabled,
    staleTime: 60_000,
  })
}

/** A position the DoA still needs and the route does not name (X6), with the rule that asks for it. */
export interface DoaShortfall {
  rule: string
  member: DoaMemberView
}

/**
 * What "Add {position}" offers (X6, the T6 builder's note): the first position with `onRoute` false in a group whose
 * `covered` is below `needed`, unless the route being edited ([entries]) names it already. Only when submitting checks
 * the route against the DoA (`enforced`): otherwise the preview only informs.
 */
export function doaShortfall(preview: DoaPreviewView | undefined, entries: readonly RouteItem[]): DoaShortfall | null {
  if (!preview?.enforced) return null
  for (const group of preview.groups) {
    if (group.covered >= group.needed) continue
    const member = group.members.find((m) => m.kind === 'POSITION' && !m.onRoute && !namesPosition(entries, m.id))
    if (member) return { rule: preview.ruleName ?? '', member }
  }
  return null
}

/** Whether the saved route leaves a group of an enforced DoA short. */
export function doaShort(preview: DoaPreviewView | undefined): boolean {
  return preview?.enforced === true && preview.groups.some((g) => g.covered < g.needed)
}
