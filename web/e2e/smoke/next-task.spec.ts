import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { expect, test } from '../fixtures'
import { chooseMemoType } from '../memo-type'
import { pageAs } from '../roles'

/**
 * Next task (redesign E05 T13, design §8): Demo User sends three General memos to the head of credit, who filters My
 * tasks to them and opens the first. The header says "1 of 3 waiting for you"; K does nothing on the first, J opens the
 * second and K comes back. Approve with "Open my next task after this" ticked opens the next task with its toast, twice,
 * and the last one says nothing else waits and opens the Inbox. The queue (the filter's words included) travels in
 * history state: no address ever holds the words. Every page carries the CSP fixture, and axe runs on the header and
 * the dialog.
 */

/** A General memo with its document, routed to the head of credit alone and submitted, as [page] (Demo User). */
async function sendForApproval(page: Page, subject: string) {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'General memo')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await uploadDocument(page, subject)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
}

/** The memo's own heading. */
const heading = (page: Page, subject: string) => page.getByRole('heading', { level: 1, name: subject })

/** Approve on the open memo, with the box as it is, through a step-up if one is asked; [then] shows when it is done. */
async function approve(page: Page, then: () => Promise<boolean>) {
  await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /^Approve / })
  await expect(dialog.getByRole('checkbox', { name: 'Open my next task after this' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), then)
}

test.describe('as the approver', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 800 } })

  test('three tasks decided in a row with the box ticked, then the last task', async ({ app, page, browser }) => {
    test.setTimeout(360_000)
    const words = `E2E next ${String(Date.now())}`
    const sender = await pageAs(browser, 'user')
    for (const n of [1, 2, 3]) await sendForApproval(sender, `${words} ${String(n)}`)
    await sender.context().close()

    // Waiting for you shows only these three; their order is the list's (due first).
    await app.visit('/inbox')
    await page.getByRole('searchbox', { name: 'Search what waits for you' }).fill(words)
    const table = page.getByRole('table', { name: 'Waiting for you' })
    await expect(table.getByRole('row')).toHaveCount(4)
    const order = (await table.getByRole('link', { name: words }).allTextContents()).map((s) => s.trim())
    expect(order).toHaveLength(3)
    const [first, second, third] = order as [string, string, string]

    await table.getByRole('link', { name: first }).click()
    await expect(heading(page, first)).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Your tasks' })
    await expect(nav).toContainText('1 of 3 waiting for you')
    await expect(nav.getByRole('button', { name: 'No previous task: this is the first' })).toBeDisabled()
    await expect(nav.getByRole('link', { name: `Next task: ${second}` })).toBeVisible()
    expect(page.url()).not.toContain('E2E')
    await app.checkA11y()

    // K does nothing on the first task; J opens the second, K comes back.
    await page.keyboard.press('k')
    await expect(heading(page, first)).toBeVisible()
    await page.keyboard.press('j')
    await expect(heading(page, second)).toBeVisible()
    await expect(nav).toContainText('2 of 3 waiting for you')
    expect(page.url()).not.toContain('E2E')
    await page.keyboard.press('k')
    await expect(heading(page, first)).toBeVisible()

    // Approve with the box ticked: the next task opens, saying so.
    await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /^Approve / })
    await expect(dialog.getByRole('checkbox', { name: 'Open my next task after this' })).toBeChecked()
    await expect(dialog.getByText(`Next: ${second} (2 of 3 waiting for you)`)).toBeVisible()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), () => heading(page, second).isVisible())
    await expect(heading(page, second)).toBeVisible()
    await expect(page.getByText(`Opening your next task: ${second}.`)).toBeVisible()
    await expect(nav).toContainText('1 of 2 waiting for you')
    expect(page.url()).not.toContain('E2E')

    await approve(page, () => heading(page, third).isVisible())
    await expect(heading(page, third)).toBeVisible()
    await expect(page.getByText(`Opening your next task: ${third}.`)).toBeVisible()
    await expect(nav).toContainText('1 of 1 waiting for you')

    // The last one: nothing else waits, and the Inbox opens.
    await approve(page, () => Promise.resolve(page.url().includes('/inbox')))
    await expect(page.getByText('That was the last one: nothing else waits for you.')).toBeVisible()
    await expect(page).toHaveURL(/\/inbox$/)
    await expect(page.getByRole('tab', { name: 'Waiting for you', selected: true })).toBeVisible()
  })
})
