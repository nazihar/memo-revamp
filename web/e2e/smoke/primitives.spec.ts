import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * The Base UI spike (redesign E01 T1, ADR-0071): the patterns gallery's Primitives section opens every Base UI surface
 * from the shadcn CLI in turn. The CSP fixture fails the test on any violation (no injected <style>, no inline style
 * attribute) and axe runs with each surface open, including `aria-hidden-focus` on the page behind a modal: the two
 * reasons for ADR-0021. Light and dark, English and Arabic. No backend is needed: the gallery uses synthetic data.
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

/** A modal surface: Tab never leaves it, Escape closes it and focus goes back to its trigger. */
async function expectModal(page: Page, trigger: Locator, surface: Locator) {
  // The page behind a modal is hidden from assistive technology while it is open: Base UI puts aria-hidden on the
  // shell's container (axe then reports aria-hidden-focus as "needs review", not as a violation, as a modal is open).
  const hidden = (el: Element) => el.closest('[aria-hidden="true"]') !== null
  expect(await trigger.evaluate(hidden)).toBe(true)
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key)
    // Base UI's focus guards send focus back inside on the next animation frame, so wait for it before the next key:
    // two presses within one frame (which only automation does) can pass a guard.
    await expect
      .poll(() => surface.evaluate((el) => el.contains(document.activeElement)), { message: `${key} stays inside` })
      .toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(surface).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(await trigger.evaluate(hidden)).toBe(false)
}

for (const variant of variants) {
  test(`every Base UI surface opens under the CSP with no axe violations — ${variant.name}`, async ({ app, page }) => {
    // Thirteen surfaces, each with its own axe run.
    test.setTimeout(120_000)
    const t = (id: string) => {
      const text = catalogues[variant.locale][id]
      if (text === undefined) throw new Error(`no message ${id}`)
      return text
    }
    await page.addInitScript(
      ({ theme, locale }) => {
        localStorage.setItem('memo.theme', theme)
        localStorage.setItem('memo.locale', locale)
      },
      { theme: variant.theme, locale: variant.locale },
    )
    await app.visit('/patterns')
    // includeHidden: the triggers stay addressable while a modal hides the page behind it.
    const section = page.getByRole('region', { name: t('patterns.primitives'), includeHidden: true })
    await expect(section).toBeVisible()
    const button = (id: string) => section.getByRole('button', { name: t(id), exact: true, includeHidden: true })

    // Dialog.
    let trigger = button('patterns.primitives.dialog.open')
    await trigger.click()
    let surface = page.getByRole('dialog', { name: t('patterns.primitives.dialog.title') })
    await expect(surface).toBeVisible()
    await expect(surface).toContainText(t('patterns.primitives.dialog.description'))
    await app.checkA11y()
    await expectModal(page, trigger, surface)

    // Alert dialog: a destructive confirmation does not start on its action.
    trigger = button('patterns.primitives.confirm.open')
    await trigger.click()
    surface = page.getByRole('alertdialog', { name: t('patterns.primitives.confirm.title') })
    await expect(surface).toBeVisible()
    await expect(surface.getByRole('button', { name: t('patterns.primitives.confirm.delete') })).not.toBeFocused()
    await app.checkA11y()
    await expectModal(page, trigger, surface)

    // Sheet.
    trigger = button('patterns.primitives.sheet.open')
    await trigger.click()
    surface = page.getByRole('dialog', { name: t('patterns.primitives.sheet.title') })
    await expect(surface).toBeVisible()
    await app.checkA11y()
    await expectModal(page, trigger, surface)

    // Drawer (the phone bottom sheet).
    trigger = button('patterns.primitives.drawer.open')
    await trigger.click()
    surface = page.getByRole('dialog', { name: t('patterns.primitives.drawer.title') })
    await expect(surface).toBeVisible()
    await app.checkA11y()
    await expectModal(page, trigger, surface)

    // Popover (non-modal).
    trigger = button('patterns.primitives.popover.open')
    await trigger.click()
    surface = page.getByRole('dialog', { name: t('patterns.primitives.popover.title') })
    await expect(surface).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(surface).toBeHidden()
    await expect(trigger).toBeFocused()

    // Dropdown menu.
    trigger = button('patterns.primitives.menu.open')
    await trigger.click()
    surface = page.getByRole('menu')
    await expect(surface.getByRole('menuitem', { name: t('patterns.primitives.menu.claim') })).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(surface).toBeHidden()
    await expect(trigger).toBeFocused()

    // Tooltip, on keyboard focus (Tab from the menu's trigger, where focus went back).
    trigger = button('patterns.primitives.tooltip.trigger')
    await page.keyboard.press('Tab')
    await expect(trigger).toBeFocused()
    // Base UI's tooltip is visual only: no role="tooltip" and no aria-describedby on the trigger (see research R1).
    surface = page.locator('[data-slot="tooltip-content"]')
    await expect(surface).toHaveText(t('patterns.primitives.tooltip.content'))
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(surface).toBeHidden()

    // Toast: shown in the polite live region.
    await button('patterns.primitives.toast.open').click()
    const region = page.getByRole('region', { name: t('toast.region') })
    await expect(region).toHaveAttribute('aria-live', 'polite')
    await expect(region.getByRole('dialog', { name: t('patterns.primitives.toast.title') })).toBeVisible()
    await app.checkA11y()

    // Calendar (the date picker's popover).
    trigger = button('patterns.primitives.calendar.open')
    await trigger.click()
    surface = page.getByRole('grid')
    await expect(surface).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(surface).toBeHidden()

    // Select: arrows move, Enter chooses.
    const select = section.getByRole('combobox', { name: t('patterns.primitives.select.label') })
    // The trigger's text also holds Base UI's hidden ▼ (inside the aria-hidden chevron).
    await expect(select).toContainText(t('patterns.primitives.select.normal'))
    await select.click()
    const listbox = page.getByRole('listbox')
    await expect(listbox).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(listbox).toBeHidden()
    await expect(select).toContainText(t('patterns.primitives.select.high'))

    // Combobox (the search field in the popup): typing filters, arrows move, Enter chooses, focus goes back.
    // Named by its label and its value ("Unit Credit Risk"), so found by its slot.
    const combo = section.locator('[data-slot="combobox-trigger"]')
    await expect(combo).toHaveAccessibleName(`${t('patterns.primitives.combobox.label')} Credit Risk`)
    await expect(combo).toContainText('Credit Risk')
    await combo.click()
    const search = page.getByRole('combobox', { name: t('patterns.primitives.combobox.label'), exact: true })
    await expect(search).toBeFocused()
    await search.fill('Tre')
    await expect(page.getByRole('option', { name: 'Treasury' })).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(search).toBeHidden()
    await expect(combo).toContainText('Treasury')
    await expect(combo).toBeFocused()

    // OTP field (Base UI's; shadcn's Input OTP injects a <style> element): typing fills one character per input.
    const otp = section.getByRole('group', { name: t('patterns.primitives.otp.label') })
    const characters = otp.getByRole('textbox')
    await expect(characters).toHaveCount(6)
    await characters.first().click()
    await page.keyboard.type('123456')
    await expect(characters.first()).toHaveValue('1')
    await expect(characters.last()).toHaveValue('6')
    await app.checkA11y()

    // Scroll area: the viewport scrolls and can be reached by keyboard.
    const viewport = section.locator('[data-slot="scroll-area-viewport"]')
    await viewport.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(section.getByText(t('patterns.primitives.scroll.entry').replace('{n}', '30'))).toBeInViewport()
    await app.checkA11y()
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the bottom sheet (Drawer) opens from the bottom under the CSP with no axe violations', async ({
    app,
    page,
  }) => {
    const t = (id: string) => catalogues.en[id] ?? id
    await app.visit('/patterns')
    const section = page.getByRole('region', { name: t('patterns.primitives'), includeHidden: true })
    const trigger = section.getByRole('button', { name: t('patterns.primitives.drawer.open'), includeHidden: true })
    await trigger.click()
    const surface = page.getByRole('dialog', { name: t('patterns.primitives.drawer.title') })
    await expect(surface).toBeVisible()
    await expect(surface).toBeInViewport()
    // Its bottom edge meets the bottom of the screen once it has slid in.
    await expect
      .poll(async () => {
        const box = await surface.boundingBox()
        return box ? Math.round(box.y + box.height) : 0
      })
      .toBe(844)
    await app.checkA11y()
    await expectModal(page, trigger, surface)
  })
})

/**
 * The kit's base (redesign E02 T1): the gallery's Kit section with the CSP fixture and axe, in light and dark, English
 * and Arabic. Checkbox, Switch and RadioGroup are Base UI's (a span with the role beside a hidden input); Tabs are Base
 * UI's in three looks.
 */
for (const variant of variants) {
  test(`the kit's base works under the CSP with no axe violations — ${variant.name}`, async ({ app, page }) => {
    const t = (id: string) => {
      const text = catalogues[variant.locale][id]
      if (text === undefined) throw new Error(`no message ${id}`)
      return text
    }
    await page.addInitScript(
      ({ theme, locale }) => {
        localStorage.setItem('memo.theme', theme)
        localStorage.setItem('memo.locale', locale)
      },
      { theme: variant.theme, locale: variant.locale },
    )
    await app.visit('/patterns')
    const kit = page.getByRole('region', { name: t('patterns.kit') })
    await kit.scrollIntoViewIfNeeded()
    await expect(kit).toBeVisible()
    await app.checkA11y()

    // Buttons: the variants are buttons; the link-styled one stays a link.
    for (const id of ['approve', 'return', 'showMore', 'reject']) {
      await expect(kit.getByRole('button', { name: t(`patterns.kit.button.${id}`), exact: true })).toBeVisible()
    }
    await expect(kit.getByRole('link', { name: t('patterns.kit.button.back') })).toHaveAttribute(
      'href',
      '#patterns-kit',
    )

    // Fields: label, hint and error wired.
    const amount = kit.getByRole('textbox', { name: t('patterns.kit.field.amount') })
    await expect(amount).toHaveAttribute('aria-invalid', 'true')
    await expect(amount).toHaveAccessibleDescription(t('patterns.kit.field.required'))

    // Checkbox: named by its label; click and Space toggle it, and so does a click on the label's words.
    const watch = kit.getByRole('checkbox', { name: t('patterns.kit.checkbox.watch') })
    await expect(watch).toBeChecked()
    await watch.click()
    await expect(watch).not.toBeChecked()
    await page.keyboard.press('Space')
    await expect(watch).toBeChecked()
    await kit.getByText(t('patterns.kit.checkbox.substitute')).click()
    await expect(kit.getByRole('checkbox', { name: t('patterns.kit.checkbox.substitute') })).toBeChecked()

    // Switch.
    const email = kit.getByRole('switch', { name: t('patterns.kit.switch.email') })
    await expect(email).not.toBeChecked()
    await email.click()
    await expect(email).toBeChecked()

    // Radio group: arrow keys move and choose.
    const group = kit.getByRole('radiogroup', { name: t('patterns.kit.radio.label') })
    const inPerson = group.getByRole('radio', { name: t('patterns.kit.radio.inPerson') })
    await expect(inPerson).toBeChecked()
    await inPerson.focus()
    await page.keyboard.press('ArrowDown')
    const online = group.getByRole('radio', { name: t('patterns.kit.radio.online') })
    await expect(online).toBeFocused()
    await expect(online).toBeChecked()
    await expect(inPerson).not.toBeChecked()

    // Badges and pills say their status in words.
    await expect(kit.getByText(t('patterns.kit.badge.overdue'))).toHaveAttribute('data-tone', 'overdue')
    await expect(kit.getByText(t('patterns.kit.pill.toVerify'))).toHaveAttribute('data-pill', 'blue')

    // The refusal alert and the table.
    await expect(kit.getByRole('alert')).toContainText(t('patterns.kit.alert.refusal.title'))
    await expect(kit.getByRole('table', { name: t('patterns.kit.table') }).getByRole('row')).toHaveCount(4)

    // Tabs, each look: the arrow pointing forward in the reading direction moves and chooses.
    const forward = variant.locale === 'ar' ? 'ArrowLeft' : 'ArrowRight'
    for (const [look, first, second] of [
      ['underline', 'overview', 'noteSheet'],
      ['segmented', 'active', 'invited'],
      ['pills', 'myTasks', 'watching'],
    ] as const) {
      const tablist = kit.getByRole('tablist', { name: t(`patterns.kit.tabs.${look}`) })
      await expect(tablist).toHaveAttribute('data-look', look)
      const tab = tablist.getByRole('tab', { name: t(`patterns.kit.tab.${first}`) })
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await tab.focus()
      await page.keyboard.press(forward)
      const next = tablist.getByRole('tab', { name: t(`patterns.kit.tab.${second}`) })
      await expect(next).toBeFocused()
      await expect(next).toHaveAttribute('aria-selected', 'true')
    }
    await app.checkA11y()
  })
}
