import { expect, test } from '../fixtures'

/**
 * Density (redesign E01 T4, ADR-0072, Rules §4): compact controls on desktop, 44 px touch targets on phones. The patterns
 * gallery needs no backend; this spec takes no screenshots.
 */

/** Visible buttons, links and tabs smaller than [min] px either way, as "name (w×h)". */
async function smallTargets(page: import('@playwright/test').Page, min: number): Promise<string[]> {
  return page.evaluate((min) => {
    const found: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], [role="tab"]')) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue
      const box = el.getBoundingClientRect()
      // Visually hidden (sr-only, such as the skip link until it is focused).
      if (box.width <= 1 || box.height <= 1) continue
      // A link inside running text: WCAG 2.5.8 exempts inline targets, whose size the line of text sets.
      if (el instanceof HTMLAnchorElement && getComputedStyle(el).display === 'inline') continue
      if (box.width < min || box.height < min) {
        const name = el.getAttribute('aria-label') ?? el.textContent.trim()
        found.push(`${name.slice(0, 40)} (${String(Math.round(box.width))}×${String(Math.round(box.height))})`)
      }
    }
    return found
  }, min)
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('every button and link in the gallery is a 44 × 44 px target', async ({ app, page }) => {
    await app.visit('/patterns')
    expect(await smallTargets(page, 44)).toEqual([])
    // The navigation sheet too.
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await smallTargets(page, 44)).toEqual([])
  })

  test('inputs are 40 px with 16 px text', async ({ app, page }) => {
    await app.visit('/patterns')
    const filter = page.getByRole('searchbox', { name: 'Filter' })
    expect((await filter.boundingBox())?.height).toBe(40)
    await expect(filter).toHaveCSS('font-size', '16px')
  })
})

test('desktop controls are compact: buttons and inputs 32 px, tabs 36 px, dialog buttons 36 px', async ({
  app,
  page,
}) => {
  await app.visit('/patterns')
  const height = async (locator: import('@playwright/test').Locator) => (await locator.boundingBox())?.height
  expect(await height(page.getByRole('button', { name: 'Invite user' }))).toBe(32)
  expect(await height(page.getByRole('button', { name: 'Export' }))).toBe(32)
  expect(await height(page.getByRole('searchbox', { name: 'Filter' }))).toBe(32)
  expect(await height(page.getByRole('tab', { name: 'Details' }))).toBe(36)
  await page.getByRole('button', { name: 'Open dialog' }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename unit' })
  expect(await height(dialog.getByRole('button', { name: 'Rename' }))).toBe(36)
  expect(await height(dialog.getByRole('button', { name: 'Cancel' }))).toBe(36)
  // Nothing anywhere is under the 24 px minimum (WCAG 2.5.8; axe's target-size rule also runs on every visit).
  await page.keyboard.press('Escape')
  expect(await smallTargets(page, 24)).toEqual([])
})
