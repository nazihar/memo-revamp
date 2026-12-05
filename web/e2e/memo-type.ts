import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from './auth'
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

/** The memo type editor's version picker (redesign E07 T5): its text is "Version 1 · Draft". */
export function memoTypeVersion(page: Page) {
  return page.getByRole('combobox', { name: 'Version', exact: true })
}

/**
 * Publishes the memo type version open on [reviewer]'s page (redesign E07 T5): Approve and publish in the version bar,
 * then in its dialog, through a step-up if one is asked for.
 */
export async function publishMemoType(reviewer: Page, version = 1) {
  await reviewer.getByRole('button', { name: 'Approve and publish' }).click()
  await reviewer
    .getByRole('dialog', { name: `Publish version ${String(version)}?` })
    .getByRole('button', { name: 'Approve and publish' })
    .click()
  const published = `Version ${String(version)} · Published`
  await confirmIfAsked(
    reviewer,
    demoSecret('MEMO_DEMO_TOTP_SECRET'),
    memoTypeVersion(reviewer).filter({ hasText: published }),
  )
  await expect(memoTypeVersion(reviewer)).toContainText(published)
}
