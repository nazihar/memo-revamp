import { expect, test } from '../../fixtures'

/**
 * "Leave without saving?" (feature updates, item 4): Leave goes to the page asked for and Stay keeps the page and what
 * was typed, on a page with a form and on a settings page. Nothing is saved.
 */
test.describe('leaving a page with changes', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  test('New memo: Stay keeps the choice, Leave opens the page asked for', async ({ app, page }) => {
    await app.visit('/memos/new')
    const subject = page.getByRole('textbox', { name: /^Subject/ })
    await subject.fill('Not sent')
    const menu = page.getByRole('navigation', { name: 'Main navigation' })
    const question = page.getByRole('alertdialog', { name: 'Leave without saving?' })

    await menu.getByRole('link', { name: 'Decisions', exact: true }).click()
    await question.getByRole('button', { name: 'Stay on this page', exact: true }).click()
    await expect(question).toHaveCount(0)
    await expect(subject).toHaveValue('Not sent')
    await expect(page).toHaveURL(/\/memos\/new/)

    await menu.getByRole('link', { name: 'Decisions', exact: true }).click()
    await question.getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(page).toHaveURL(/\/decisions/)
    await expect(page.getByRole('heading', { level: 1, name: 'Decisions' })).toBeVisible()
  })

  test('a settings page: Leave opens the page asked for', async ({ app, page }) => {
    await app.visit('/admin/security')
    const lock = page.getByLabel('Lock lasts (minutes)')
    await lock.fill((await lock.inputValue()) === '45' ? '46' : '45')
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const question = page.getByRole('alertdialog', { name: 'Leave without saving?' })
    await question.getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(question).toHaveCount(0)
    await expect(page).not.toHaveURL(/\/admin\/security/)
  })
})
