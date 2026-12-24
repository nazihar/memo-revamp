import { filterByAction } from '../../audit'
import { chooseOption } from '../../choose'
import { expect, test } from '../../fixtures'

/**
 * The Administration group of the feature updates (docs/plan/feature-updates/administration, test plan), at desktop and
 * phone widths. One file per task.
 */

// T6 (item 20): words instead of codes.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test.describe(`plain words at ${String(width)} px`, () => {
    test.use({ role: 'tenantAdmin', viewport: { width, height } })

    test('the audit says what happened, and finds it by those words', async ({ app, page }) => {
      await app.visit('/admin/audit')
      await filterByAction(page, 'Two-step sign-in passed', width < 640)
      const main = page.getByRole('main')
      await expect(main.getByText('Two-step sign-in passed').first()).toBeVisible()
      await expect(main.getByText('Signed in', { exact: true })).toHaveCount(0)
      await expect(main.getByText(/identity\./)).toHaveCount(0)
      // The code stays, for whoever needs it, in the entry's panel.
      await main.getByRole('button', { name: 'Details', exact: true }).first().click()
      await expect(page.getByRole('dialog').getByText('identity.session.factor_added')).toBeVisible()
    })

    test('the calendar tries a deadline of an amount and a unit', async ({ app, page }) => {
      await app.visit('/admin/workflow/calendar')
      const card = page.getByRole('region', { name: 'When is it due?' })
      await card.getByLabel('Amount', { exact: true }).fill('4')
      await chooseOption(card.getByRole('combobox'), 'hours')
      await card.getByRole('button', { name: 'Calculate' }).click()
      await expect(card.getByText(/^Due .*\d/)).toBeVisible()
      // From the top of the page: a week row's button partly under the sticky top bar reads as too small a target.
      await page.evaluate(() => {
        window.scrollTo(0, 0)
      })
      await app.checkA11y()
    })

    test('a rule of the authority reads as a sentence, and is tried with a level by its name', async ({
      app,
      page,
    }) => {
      await app.visit('/admin/workflow/doa')
      await expect(page.getByText('Amount is at least 5,000,000')).toBeVisible()
      await expect(page.getByText(/item\./)).toHaveCount(0)
      const trial = page.getByRole('region', { name: 'Who approves this?' })
      await chooseOption(trial.getByRole('combobox', { name: 'Classification', exact: true }), 'Confidential')
      await app.checkA11y()
    })

    test('a queue is added by its name; the same name is refused under the field', async ({ app, page }) => {
      const name = `E2E desk ${String(width)} ${String(Date.now())}`
      await app.visit('/admin/workflow/queues')
      const dialog = page.getByRole('dialog', { name: 'Add queue' })
      const add = async () => {
        await page.getByRole('button', { name: 'Add queue' }).first().click()
        await expect(dialog.getByLabel('Key')).toHaveCount(0)
        await dialog.getByLabel('Name', { exact: true }).fill(name)
        await dialog.getByRole('button', { name: 'Save' }).click()
      }
      await add()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByText(name).first()).toBeVisible()
      await add()
      await expect(dialog.getByLabel('Name', { exact: true })).toHaveAttribute('aria-invalid', 'true')
      await app.checkA11y()
    })
  })
}
