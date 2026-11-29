import type { Page } from '@playwright/test'
import { expect } from './fixtures'

/**
 * Chooses the memo type on `/memos/new` (Phase 3 E01 T7): a few types are radio choices, many a list labelled
 * "Memo type"; how many there are depends on what the tenant has built.
 */
export async function chooseMemoType(page: Page, name: string) {
  const list = page.getByRole('combobox', { name: 'Memo type' })
  const choices = page.getByRole('group', { name: /^Memo type/ })
  // Wait for the loaded types: a list, or at least one choice (an empty group means they are still loading).
  await expect(list.or(choices.getByRole('radio').first())).toBeVisible()
  if (await list.isVisible()) {
    // A Combobox (redesign E02 T6a): open it, then choose the type.
    await list.click()
    await page.getByRole('option', { name, exact: true }).click()
  } else {
    await choices
      .locator('label')
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole('radio')
      .check()
  }
}
