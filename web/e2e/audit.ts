import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const english = JSON.parse(readFileSync(new URL('../src/i18n/messages/en.json', import.meta.url), 'utf8')) as Partial<
  Record<string, string>
>

/**
 * What the Audit page calls the recorded action [code] ("Board book made" for `book.compiled`; feature updates, item
 * 20). The message ids are the codes in camel case (`features/admin/audit-actions.ts`).
 */
export function auditWords(code: string): string {
  const id = `auditActions.${code.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())}`
  const words = english[id]
  if (!words) throw new Error(`the Audit page has no words for ${code} (${id})`)
  return words
}

/** Narrows the Audit page to the recorded action called [words]: the filter button on a wide screen, the sheet on a phone. */
export async function filterByAction(page: Page, words: string, phone = false): Promise<void> {
  const filters = page.getByRole('search', { name: 'Filter the entries' })
  await filters.getByRole('button', phone ? { name: /^Filters/ } : { name: /^Recorded action/ }).click()
  const popup = page.getByRole('dialog', { name: phone ? 'Filters' : 'Recorded action' })
  await popup.getByRole('searchbox', { name: 'Find a recorded action' }).fill(words)
  await popup.getByRole('radio', { name: words, exact: true }).click()
  if (phone) await popup.getByRole('button', { name: 'Show entries' }).click()
  else await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
}
