import type { Page } from '@playwright/test'
import { actionButton } from './draft'

/** The right column's state cards that hold the reader's actions (redesign E05 T11, design §6). */
const STATE_CARDS = /^(Your decision|Your opinion|Your answer|Waiting for approval|Back with you)$/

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
 * the readiness checklist's "Submit for approval" or the page's Actions toolbar (T18's `actionButton`); otherwise from the state's card in the right column (Your decision, Waiting for approval,
 * Back with you…), or from its "More decisions" menu for the hand-ons and Declare an interest (redesign E05 T11).
 */
export async function openMemoAction(page: Page, button: string): Promise<void> {
  if (button === 'Submit') {
    await actionButton(page, button).click()
    return
  }
  if (MORE_DECISIONS.has(button)) {
    await page.getByRole('region', { name: 'Your decision' }).getByRole('button', { name: 'More decisions' }).click()
    // Each item is named with its hint after it ("Send back To an earlier approver…").
    await page.getByRole('menuitem', { name: button }).click()
    return
  }
  const card = page.getByRole('region', { name: STATE_CARDS })
  const draft = page.getByRole('toolbar', { name: 'Actions' })
  await card
    .getByRole('button', { name: CARD_WORDS[button] ?? button, exact: true })
    .or(draft.getByRole('button', { name: button, exact: true }))
    .click()
}
