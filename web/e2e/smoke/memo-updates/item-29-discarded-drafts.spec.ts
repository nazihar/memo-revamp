import { expect, test } from '../../fixtures'
import type { Page } from '@playwright/test'
import { newDraft } from '../../memo-updates'

/** Discarded drafts (item 29): Undo right after discarding, the list behind the Drafts tab, and Restore from both. */
async function discard(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Discard draft', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Discard this draft?' })
  await expect(dialog).toContainText('It moves to Discarded drafts, on your Drafts tab.')
  await dialog.getByRole('button', { name: 'Discard draft' }).click()
  await expect(dialog).toBeHidden()
}

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a discarded draft comes back with Undo, from the list, and from its own page', async ({ app, page }) => {
    test.setTimeout(120_000)
    const subject = `E2E discarded ${String(Date.now())}`
    const memoUrl = await newDraft(page, subject)
    const submit = page.getByRole('button', { name: 'Submit for approval' })

    await discard(page)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.goto(memoUrl)
    await expect(submit).toBeVisible()

    // From the list behind the Drafts tab.
    await discard(page)
    await page.goto('/inbox?tab=drafts')
    await page.getByRole('link', { name: /^Discarded drafts \(\d+\)$/ }).click()
    await expect(page.getByText(/^Drafts that were discarded, by you/)).toBeVisible()
    await expect(page.getByRole('link', { name: subject })).toBeVisible()
    await app.checkA11y()
    await page.setViewportSize({ width: 390, height: 844 })
    await app.checkA11y()
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.getByRole('button', { name: `Restore ${subject}`, exact: true }).click()
    await expect(page.getByText('Restored. It is in your drafts again.')).toBeVisible()
    await expect(page.getByRole('link', { name: subject })).toHaveCount(0)
    await page.getByRole('link', { name: 'Back to Drafts' }).click()
    await expect(page.getByRole('link', { name: subject })).toBeVisible()

    // From the draft's own page.
    await page.goto(memoUrl)
    await discard(page)
    await page.goto(memoUrl)
    await app.checkA11y()
    await page.getByRole('button', { name: 'Restore the draft', exact: true }).click()
    await expect(submit).toBeVisible()
  })
})
