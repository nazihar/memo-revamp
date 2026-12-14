import type { Page } from '@playwright/test'
import { actionButton } from './draft'
import { expect } from './fixtures'

/** The right column's state cards that hold the reader's actions (redesign E05 T11, design §6). */
const STATE_CARDS = /^(Your decision|Your opinion|Your answer|Back with you)$/

/** The decisions in the Your decision card's "More decisions" menu, each named with its hint. */
const MORE_DECISIONS = new Set([
  'Send back',
  'Ask a question',
  'Ask for opinions',
  'Forward',
  'Delegate',
  'Declare an interest',
])

/** Card buttons whose words differ from their dialog's button. */
const CARD_WORDS: Partial<Record<string, string>> = { Recall: 'Recall to change it' }

/**
 * Opens the dialog of the memo action [button] (the dialog's own button words) on the open memo page: on a draft from
 * the readiness checklist's "Submit for approval" or the page's Actions toolbar (T18's `actionButton`); on the
 * initiator's page in review (the `Sent` board) Recall from the status line; Withdraw from the ⋯ menu; otherwise from
 * the state's card in the right column (Your decision, Back with you…), or from its "More decisions" menu for the
 * hand-ons and Declare an interest (redesign E05 T11).
 */
export async function openMemoAction(page: Page, button: string): Promise<void> {
  if (button === 'Submit') {
    // Pressed before the draft's route has loaded, Submit opens the step it takes for unfinished instead of its dialog:
    // press again until the dialog opens.
    await expect(async () => {
      await actionButton(page, button).click()
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 30_000 })
    return
  }
  if (MORE_DECISIONS.has(button)) {
    await page.getByRole('region', { name: 'Your decision' }).getByRole('button', { name: 'More decisions' }).click()
    // Each item is named with its hint after it ("Send back To an earlier approver…").
    await page.getByRole('menuitem', { name: button }).click()
    return
  }
  // Withdraw is in the ⋯ menu wherever the author can withdraw (the `Sent` and `Returned` boards).
  if (button === 'Withdraw') {
    await page.getByRole('button', { name: /^More options for / }).click()
    await page.getByRole('menuitem', { name: /^Withdraw/ }).click()
    return
  }
  const card = page.getByRole('region', { name: STATE_CARDS })
  const draft = page.getByRole('toolbar', { name: 'Actions' })
  const where = page.getByRole('region', { name: 'Where it is now' })
  await card.or(draft).or(where).first().waitFor()
  if (button === 'Recall' && (await where.isVisible())) {
    await where.getByRole('button', { name: CARD_WORDS[button], exact: true }).click()
    return
  }
  await card
    .getByRole('button', { name: CARD_WORDS[button] ?? button, exact: true })
    .or(draft.getByRole('button', { name: button, exact: true }))
    .click()
}
