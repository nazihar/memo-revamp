import type { TabsLook } from '@/components/ui/tabs'
import { usePhone } from '@/lib/use-media-query'

/** The look of an admin page's tabs: segmented on desktop, pills on phones (Rules §9). */
export function useAdminTabsLook(): TabsLook {
  return usePhone() ? 'pills' : 'segmented'
}

/** The look of a versioned editor's tabs: underlined like the work pages' (feature updates, item 19), pills on phones. */
export function useEditorTabsLook(): TabsLook {
  return usePhone() ? 'pills' : 'underline'
}

/** Lower case without accents, for the filter field. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

/** Whether any of [values] contains what was typed in the filter (case and accents ignored); an empty filter passes. */
export function matchesFilter(filter: string, ...values: readonly (string | null | undefined)[]): boolean {
  const want = fold(filter.trim())
  if (!want) return true
  return values.some((value) => value != null && fold(value).includes(want))
}
