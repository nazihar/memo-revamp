import { as, at, isPhone, WIDTHS } from '../../finding-account'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T8: Organisation and Position (design §4.7), as the organisation administrator and a branch administrator.
for (const width of WIDTHS) {
  test.describe(`organisation and position at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.orgAdmin })

    test('opens the first top unit, the unit’s ⋯, a sub-unit and a position with its facts', async ({ app, page }) => {
      await app.visit('/org')
      // No unit in the address: the first top unit, and the address names it (decision 12).
      await expect(page).toHaveURL(/\/org\?unit=/)
      await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible()
      if (isPhone(width)) await expect(page.getByRole('tree')).toHaveCount(0)
      else await expect(page.getByRole('tree', { name: 'Units' })).toBeVisible()

      await page.getByRole('searchbox', { name: 'Find a unit' }).fill('Credit Division')
      await page.getByRole('button', { name: 'Credit Division (CRD)' }).click()
      const unit = page.getByRole('article')
      await expect(unit.getByRole('heading', { level: 2, name: 'Credit Division' })).toBeVisible()
      await expect(unit.getByText(/^Positions: \d+$/)).toBeVisible()

      await unit.getByRole('button', { name: 'More for this unit' }).click()
      const actions = isPhone(width) ? page.getByRole('dialog', { name: 'More for this unit' }) : page.getByRole('menu')
      await expect(actions.getByText('Move')).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(actions).toBeHidden()

      // Sub-units to drill into.
      const subUnits = unit.getByRole('heading', { level: 3, name: 'Sub-units' }).locator('..')
      await subUnits.getByRole('button', { name: /Retail Credit/ }).click()
      await expect(page).toHaveURL(/unit=/)
      await expect(page.getByRole('heading', { level: 2, name: 'Retail Credit' })).toBeVisible()
      await expect(
        page.getByRole('navigation', { name: 'Unit path' }).getByRole('link', { name: 'Credit Division' }),
      ).toBeVisible()

      await page.getByRole('link', { name: 'Head of Retail Credit' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Head of Retail Credit' })).toBeVisible({
        timeout: 15_000,
      })
      await expect(page.getByRole('link', { name: 'Back to Retail Credit' })).toBeVisible()
      const facts = page.locator('dl').first()
      await expect(facts.getByText('Held by')).toBeVisible()
      await expect(facts.getByText('Reports to', { exact: true })).toBeVisible()
      await expect(facts.getByText(/Credit Division › Retail Credit/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Change history' })).toBeVisible()
      await app.checkA11y()
      if (isPhone(width)) {
        await page.getByRole('button', { name: 'More for this position' }).click()
        await expect(page.getByRole('dialog', { name: 'More for this position' })).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
      }
    })
  })
}

test.describe('organisation as a branch administrator', () => {
  test.use({ role: as.branchAdmin })

  test('has the unit actions on their branch only', async ({ app, page }) => {
    await app.visit('/org')
    const find = page.getByRole('searchbox', { name: 'Find a unit' })
    await find.fill('Gulshan')
    await page.getByRole('button', { name: 'Gulshan Branch (BR-GUL)' }).click()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toBeVisible()
    await find.fill('Treasury')
    await page.getByRole('button', { name: 'Treasury (FIN-TRS)' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Treasury' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add position' })).toHaveCount(0)
  })
})
