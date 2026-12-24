import type { Page } from '@playwright/test'

/**
 * The badge beside a versioned editor's title (feature updates, item 19): where the version shown stands ("Draft",
 * "In review", "Published"). With [number], only while that version is shown.
 */
export function versionState(page: Page, number?: number) {
  return page.locator(`[data-slot="version-state"]${number === undefined ? '' : `[data-version="${String(number)}"]`}`)
}
