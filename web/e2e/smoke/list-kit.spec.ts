import { readFileSync } from 'node:fs'
import { expect, test } from '../fixtures'
import { pageWidth } from '../focus'

/**
 * The list kit (redesign E04 T4): the gallery's Lists section, with the CSP fixture and axe on every surface it opens
 * (the filter popovers, the sort menu, the bulk bar), in light and dark, English and Arabic; and Select mode on a
 * phone. No backend is needed: the gallery uses synthetic data.
 */
const variants = [
  { name: 'light, English', theme: 'light', locale: 'en' },
  { name: 'dark, English', theme: 'dark', locale: 'en' },
  { name: 'light, Arabic', theme: 'light', locale: 'ar' },
  { name: 'dark, Arabic', theme: 'dark', locale: 'ar' },
] as const

type Catalogue = Record<string, string>
const catalogues: Record<'en' | 'ar', Catalogue> = {
  en: JSON.parse(readFileSync(new URL('../../src/i18n/messages/en.json', import.meta.url), 'utf8')) as Catalogue,
  ar: JSON.parse(readFileSync(new URL('../../src/i18n/messages/ar.json', import.meta.url), 'utf8')) as Catalogue,
}

for (const variant of variants) {
  test(`the list kit works under the CSP with no axe violations — ${variant.name} @local-stack`, async ({
    app,
    page,
  }) => {
    test.setTimeout(90_000)
    const t = (id: string, values: Record<string, string> = {}) => {
      const text = catalogues[variant.locale][id]
      if (text === undefined) throw new Error(`no message ${id}`)
      return Object.entries(values).reduce((s, [key, value]) => s.replace(`{${key}}`, value), text)
    }
    await page.addInitScript(
      ({ theme, locale }) => {
        localStorage.setItem('memo.theme', theme)
        localStorage.setItem('memo.locale', locale)
      },
      { theme: variant.theme, locale: variant.locale },
    )
    await app.visit('/patterns')
    const section = page.getByRole('region', { name: t('patterns.lists') })
    await section.scrollIntoViewIfNeeded()
    const table = section.getByRole('table', { name: t('patterns.lists.caption') })
    await expect(table.locator('tbody tr')).toHaveCount(5)
    await app.checkA11y()

    // A filter: a dashed button opening a popover with the picker; once chosen it shows the value, with Clear.
    const due = section.getByRole('button', { name: t('patterns.lists.due'), exact: true })
    await due.click()
    const popover = page.getByRole('dialog', { name: t('patterns.lists.due') })
    await expect(popover).toBeVisible()
    await app.checkA11y()
    await popover.getByRole('radio', { name: t('patterns.lists.due.later') }).click()
    await expect(popover).toBeHidden()
    const chosen = section.getByRole('button', {
      name: t('listKit.filter.chosen', { label: t('patterns.lists.due'), values: t('patterns.lists.due.later') }),
    })
    await expect(chosen).toBeFocused()
    await expect(table.locator('tbody tr')).toHaveCount(2)
    await chosen.click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: t('listKit.filter.clear') })
      .click()
    await expect(table.locator('tbody tr')).toHaveCount(5)

    // Escape closes the memo type's popover and focus goes back to its button.
    const type = section.getByRole('button', { name: t('patterns.lists.memoType'), exact: true })
    await type.click()
    await expect(page.getByRole('dialog', { name: t('patterns.lists.memoType') })).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(type).toBeFocused()

    // The sort: radio items in a menu.
    const sort = section.getByRole('button', { name: t('listKit.sort', { order: t('patterns.lists.sort.due') }) })
    await sort.click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await app.checkA11y()
    await menu.getByRole('menuitemradio', { name: t('patterns.lists.sort.newest') }).click()
    await expect(menu).toBeHidden()
    await expect(
      section.getByRole('button', { name: t('listKit.sort', { order: t('patterns.lists.sort.newest') }) }),
    ).toBeFocused()

    // Selection: the dark bulk bar, and the footer's count of the total.
    await table.getByRole('checkbox').nth(1).check()
    const bar = page.getByRole('toolbar', { name: t('listKit.bulk.label') })
    await expect(bar).toBeVisible()
    await app.checkA11y()
    await bar.getByRole('button', { name: t('listKit.bulk.clear') }).click()
    await expect(bar).toBeHidden()
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('Select shows the checkboxes; a chosen row shows the bar at the bottom of the screen; Done clears @local-stack', async ({
    app,
    page,
  }) => {
    await app.visit('/patterns')
    const section = page.getByRole('region', { name: 'Lists' })
    await section.scrollIntoViewIfNeeded()
    const list = section.getByRole('list', { name: 'Tasks' })
    await expect(list.getByRole('listitem')).toHaveCount(5)
    await expect(list.getByRole('checkbox')).toHaveCount(0)
    const select = section.getByRole('button', { name: 'Select', exact: true })
    await expect(select).toHaveAttribute('aria-pressed', 'false')
    await select.click()
    await expect(section.getByRole('button', { name: 'Done' })).toHaveAttribute('aria-pressed', 'true')
    await list.getByRole('checkbox', { name: /^Select CR\/2026\/0142/ }).check()
    const bar = page.getByRole('toolbar', { name: 'Bulk actions' })
    await expect(bar).toContainText('1 selected')
    // Full width, on the bottom of the screen.
    await expect
      .poll(async () => {
        const box = await bar.boundingBox()
        return box ? [Math.round(box.x), Math.round(box.width), Math.round(box.y + box.height)] : []
      })
      .toEqual([0, await pageWidth(page), 844])
    await app.checkA11y()
    await section.getByRole('button', { name: 'Done' }).click()
    await expect(bar).toBeHidden()
    await expect(list.getByRole('checkbox')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
