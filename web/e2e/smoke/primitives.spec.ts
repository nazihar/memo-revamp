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
    // Nine surfaces, each with its own axe run (the Select, Combobox, code field and calendar are in the Choosing test).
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

/**
 * Choosing (redesign E02 T3): the gallery's Choosing section with the CSP fixture and axe, in light and dark, English
 * and Arabic. Select and Combobox are Base UI's (the Combobox with its search field in the popup), the code boxes Base
 * UI's OTP field, the date picker a Popover with react-day-picker's calendar.
 */
for (const variant of variants) {
  test(`choosing works under the CSP with no axe violations — ${variant.name}`, async ({ app, page }) => {
    test.setTimeout(90_000)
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
    const section = page.getByRole('region', { name: t('patterns.choosing') })
    await section.scrollIntoViewIfNeeded()
    await expect(section).toBeVisible()
    await app.checkA11y()

    // Select: the label names it; arrows move, Enter chooses, focus stays on the trigger.
    const select = section.getByRole('combobox', { name: t('patterns.choosing.priority') })
    await expect(select).toContainText(t('patterns.choosing.priority.normal'))
    await select.click()
    const listbox = page.getByRole('listbox')
    await expect(listbox).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(listbox).toBeHidden()
    await expect(select).toContainText(t('patterns.choosing.priority.high'))
    await expect(select).toBeFocused()

    // Combobox: the search field is in the popup; typing filters, arrows move, Enter chooses, focus goes back.
    const unit = section.getByRole('combobox', { name: t('patterns.choosing.unit'), exact: true })
    await expect(unit).toContainText('Credit Risk')
    await unit.click()
    const search = page.getByRole('combobox', { name: t('patterns.choosing.unit.search') })
    await expect(search).toBeFocused()
    await search.fill('Tre')
    // In the popup's list (the page's own native selects have options too).
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Treasury'])
    await app.checkA11y()
    // No Base UI "Dismiss" button (English only) and nothing hidden from assistive technology behind the popup.
    await expect(page.locator('span[aria-label="Dismiss"]')).toHaveCount(0)
    expect(await select.evaluate((el) => el.closest('[aria-hidden="true"]') === null)).toBe(true)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(search).toBeHidden()
    await expect(unit).toContainText('Treasury')
    await expect(unit).toBeFocused()
    await unit.click()
    await page.getByRole('combobox', { name: t('patterns.choosing.unit.search') }).fill('zzz')
    await expect(page.getByText(t('patterns.choosing.unit.none'))).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(unit).toContainText('Treasury')

    // The directory search: a status while typing, then the answer; the chosen person shows on the trigger.
    const person = section.getByRole('combobox', { name: t('patterns.choosing.person'), exact: true })
    await person.click()
    const people = page.getByRole('combobox', { name: t('patterns.choosing.person.search') })
    await expect(people).toBeFocused()
    await expect(page.getByText(t('patterns.choosing.person.typeMore'))).toBeVisible()
    await people.fill('Fa')
    await expect(page.getByRole('option', { name: /Farah Begum/ })).toBeVisible()
    await app.checkA11y()
    await page.getByRole('option', { name: /Farah Begum/ }).click()
    await expect(person).toContainText('Farah Begum')

    // Code boxes: six boxes in two groups; the first takes the whole code (autofill, as the e2e sign-ins fill it),
    // a paste fills them all, and the boxes stay left to right in Arabic.
    const code = section.getByLabel(t('patterns.choosing.code'))
    const slots = section.locator('[data-slot="input-otp-slot"]')
    await expect(code).toHaveAttribute('autocomplete', 'one-time-code')
    await expect(slots).toHaveCount(6)
    await code.fill('123456')
    await expect(slots.last()).toHaveValue('6')
    const lefts = await slots.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left))
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b))
    await code.focus()
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.setData('text/plain', '654 321')
      document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    })
    await expect(code).toHaveValue('6')
    await expect(slots.last()).toHaveValue('1')
    await app.checkA11y()

    // Date picker: an ISO value shown day first; a typed date is taken; the calendar chooses with the keyboard.
    const due = section.getByRole('textbox', { name: t('patterns.choosing.due') })
    const value = section.getByTestId('choosing-due-value')
    await expect(value).toContainText('2026-11-28')
    await due.fill('3/12/2026')
    await due.press('Tab')
    await expect(value).toContainText('2026-12-03')
    const open = section.getByRole('button', { name: t('datePicker.open') })
    await open.click()
    const grid = page.getByRole('grid')
    await expect(grid).toBeVisible()
    await expect(grid.locator('button[data-day][tabindex="0"]')).toBeFocused()
    await app.checkA11y()
    await page.keyboard.press(variant.locale === 'ar' ? 'ArrowLeft' : 'ArrowRight')
    await page.keyboard.press('Enter')
    await expect(grid).toBeHidden()
    await expect(value).toContainText('2026-12-04')
    await expect(open).toBeFocused()
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the Combobox opens as a bottom sheet under the CSP with no axe violations', async ({ app, page }) => {
    const t = (id: string) => catalogues.en[id] ?? id
    await app.visit('/patterns')
    const section = page.getByRole('region', { name: t('patterns.choosing') })
    const unit = section.getByRole('combobox', { name: t('patterns.choosing.unit'), exact: true })
    // To the end of the gallery (Choosing is last), so no control of the page behind sits half under the top bar,
    // which axe's target-size rule would count while the non-modal sheet is open.
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight)
    })
    await unit.click()
    const sheet = page.locator('[data-slot="combobox-content"]')
    await expect(page.getByRole('combobox', { name: t('patterns.choosing.unit.search') })).toBeFocused()
    // Full width, its bottom edge on the bottom of the screen.
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox()
        return box ? [Math.round(box.x), Math.round(box.width), Math.round(box.y + box.height)] : []
      })
      .toEqual([0, 390, 844])
    // axe after filtering: with the whole list, the row cut by the bottom of the scrolling list is a part-visible
    // target, which axe's target-size rule counts as too small.
    await page.getByRole('combobox', { name: t('patterns.choosing.unit.search') }).fill('Le')
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Legal'])
    await app.checkA11y()
    await page.getByRole('option', { name: 'Legal' }).click()
    await expect(sheet).toBeHidden()
    await expect(unit).toContainText('Legal')
  })
})
