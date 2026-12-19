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
      // An invisible ::after target (the picker fields’ button on touch screens) counts as the target’s size.
      const after = getComputedStyle(el, '::after')
      const inset = (v: string) => (after.position === 'absolute' && v !== 'auto' ? parseFloat(v) : 0)
      const width = box.width - inset(after.left) - inset(after.right)
      const height = box.height - inset(after.top) - inset(after.bottom)
      // Visually hidden (sr-only, such as the skip link until it is focused).
      if (box.width <= 1 || box.height <= 1) continue
      // A link inside running text: WCAG 2.5.8 exempts inline targets, whose size the line of text sets.
      if (el instanceof HTMLAnchorElement && getComputedStyle(el).display === 'inline') continue
      if (width < min || height < min) {
        const name = el.getAttribute('aria-label') ?? el.textContent.trim()
        found.push(`${name.slice(0, 40)} (${String(Math.round(width))}×${String(Math.round(height))})`)
      }
    }
    return found
  }, min)
}

/** The size of a control's invisible ::after target (the kit's checkbox, switch and radio, redesign E02 T1). */
async function target(control: import('@playwright/test').Locator): Promise<{ width: number; height: number }> {
  return control.evaluate((el) => {
    const after = getComputedStyle(el, '::after')
    const box = el.getBoundingClientRect()
    const inset = (v: string) => (v === 'auto' ? 0 : parseFloat(v))
    return {
      width: Math.round(box.width - inset(after.left) - inset(after.right)),
      height: Math.round(box.height - inset(after.top) - inset(after.bottom)),
    }
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('every button and link in the gallery is a 44 × 44 px target', async ({ app, page }) => {
    await app.visit('/patterns')
    expect(await smallTargets(page, 44)).toEqual([])
    // The navigation sheet too.
    await page.getByRole('button', { name: 'Open navigation' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    // Measured once it has slid in: mid-slide, fractional offsets make a 44 px button read 43.99.
    await expect.poll(async () => Math.round((await sheet.boundingBox())?.x ?? -1)).toBe(0)
    expect(await smallTargets(page, 44)).toEqual([])
  })

  test('the bottom sheets (redesign E02 T2): every button in them is a 44 × 44 px target', async ({ app, page }) => {
    await app.visit('/patterns')
    const overlays = page.getByRole('region', { name: 'Overlays', includeHidden: true })
    for (const [open, title] of [
      ['Rename the unit', 'Rename unit'],
      ['New action', 'New action'],
    ] as const) {
      await overlays.getByRole('button', { name: open, exact: true, includeHidden: true }).click()
      const sheet = page.getByRole('dialog', { name: title })
      await expect(sheet).toBeVisible()
      // Polled: a sheet still sliding up has fractional offsets, so a 44 px button can read 43.99.
      await expect.poll(() => smallTargets(page, 44)).toEqual([])
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    }
    await overlays.getByRole('button', { name: 'Actions for Managing Director', includeHidden: true }).click()
    const actions = page.getByRole('dialog', { name: 'Actions for Managing Director' })
    await expect(actions).toBeVisible()
    await expect.poll(() => smallTargets(page, 44)).toEqual([])
  })

  test('inputs are 40 px with 16 px text', async ({ app, page }) => {
    await app.visit('/patterns')
    const filter = page.getByRole('searchbox', { name: 'Search users', exact: true })
    expect((await filter.boundingBox())?.height).toBe(40)
    await expect(filter).toHaveCSS('font-size', '16px')
    // The kit's Input (redesign E02 T1).
    const subject = page.getByRole('textbox', { name: 'Subject' })
    expect((await subject.boundingBox())?.height).toBe(40)
    await expect(subject).toHaveCSS('font-size', '16px')
  })

  test('the kit: tabs are 44 px; the checkbox, switch and radio keep their size with 44 px targets', async ({
    app,
    page,
  }) => {
    await app.visit('/patterns')
    for (const name of ['Overview', 'Active', 'Waiting for you']) {
      const box = await page.getByRole('tab', { name, exact: true }).boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      expect(box?.width).toBeGreaterThanOrEqual(44)
    }
    const checkbox = page.getByRole('checkbox', { name: 'Watch this memo' })
    expect((await checkbox.boundingBox())?.height).toBe(16)
    expect(await target(checkbox)).toEqual({ width: 44, height: 44 })
    expect(await target(page.getByRole('switch', { name: 'Email me when a task arrives' }))).toEqual({
      width: 44,
      height: 44,
    })
    expect(await target(page.getByRole('radio', { name: 'Online' }))).toEqual({ width: 44, height: 44 })
  })

  test('choosing: triggers and code boxes 44 px, the date field 40 px with 16 px text, calendar days 44 px', async ({
    app,
    page,
  }) => {
    await app.visit('/patterns')
    const choosing = page.getByRole('region', { name: 'Choosing' })
    expect((await choosing.getByRole('combobox', { name: 'Priority' }).boundingBox())?.height).toBe(44)
    expect((await choosing.getByRole('combobox', { name: 'Unit', exact: true }).boundingBox())?.height).toBe(44)
    expect((await choosing.getByLabel('Verification code').boundingBox())?.height).toBe(44)
    const due = choosing.getByRole('textbox', { name: 'Due date' })
    expect((await due.boundingBox())?.height).toBe(40)
    await expect(due).toHaveCSS('font-size', '16px')
    await choosing.getByRole('button', { name: 'Choose a date' }).click()
    const day = page.getByRole('grid').locator('button[data-day]').first()
    expect(await day.boundingBox()).toMatchObject({ width: 44, height: 44 })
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
  expect(await height(page.getByRole('searchbox', { name: 'Search users', exact: true }))).toBe(32)
  expect(await height(page.getByRole('tab', { name: 'Details' }))).toBe(36)
  await page.getByRole('button', { name: 'Open dialog' }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename unit' })
  // Measured once the dialog has finished zooming in (Base UI, redesign E02 T2).
  await expect.poll(() => height(dialog.getByRole('button', { name: 'Rename' }))).toBe(36)
  expect(await height(dialog.getByRole('button', { name: 'Cancel' }))).toBe(36)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  // The overlays (redesign E02 T2): dialog buttons 36 px, a row's ⋯ menu 28 px with 32 px items.
  const overlays = page.getByRole('region', { name: 'Overlays' })
  await overlays.getByRole('button', { name: 'Rename the unit' }).click()
  const rename = page.getByRole('dialog', { name: 'Rename unit' })
  await expect.poll(() => height(rename.getByRole('button', { name: 'Rename' }))).toBe(36)
  await page.keyboard.press('Escape')
  await expect(rename).toBeHidden()
  const rowMenu = overlays.getByRole('button', { name: 'Actions for Managing Director' })
  expect(await height(rowMenu)).toBe(28)
  await rowMenu.click()
  await expect.poll(() => height(page.getByRole('menuitem', { name: 'Change role' }))).toBe(32)
  await page.keyboard.press('Escape')
  // The kit (redesign E02 T1): buttons 28, 32, 36 and 44 px; icon squares 32 and 28; the Input 32; tabs 36 (the
  // segmented track too) and pills 32; the checkbox a 16 px box with a 24 px target, the switch and radio 24 px high.
  const kit = page.getByRole('region', { name: 'Kit' })
  const width = async (locator: import('@playwright/test').Locator) => (await locator.boundingBox())?.width
  expect(await height(kit.getByRole('button', { name: 'Small', exact: true }))).toBe(28)
  expect(await height(kit.getByRole('button', { name: 'Default', exact: true }))).toBe(32)
  expect(await height(kit.getByRole('button', { name: 'Large', exact: true }))).toBe(36)
  expect(await height(kit.getByRole('button', { name: 'In the room', exact: true }))).toBe(44)
  expect(await width(kit.getByRole('button', { name: 'Row actions' }))).toBe(32)
  expect(await width(kit.getByRole('button', { name: 'Dismiss' }))).toBe(28)
  expect(await height(kit.getByRole('textbox', { name: 'Subject' }))).toBe(32)
  expect(await height(kit.getByRole('tab', { name: 'Overview' }))).toBe(36)
  expect(await height(kit.getByRole('tablist', { name: 'User status' }))).toBe(36)
  expect(await height(kit.getByRole('tab', { name: 'Waiting for you' }))).toBe(32)
  const checkbox = kit.getByRole('checkbox', { name: 'Watch this memo' })
  expect(await height(checkbox)).toBe(16)
  expect(await target(checkbox)).toEqual({ width: 24, height: 24 })
  expect((await target(kit.getByRole('switch', { name: 'Email me when a task arrives' }))).height).toBe(24)
  expect(await target(kit.getByRole('radio', { name: 'Online' }))).toEqual({ width: 24, height: 24 })
  // Choosing (redesign E02 T3): the Select and Combobox triggers 32 px like a field, the code boxes 36 × 40, the date
  // field 32 and the calendar button inside it 32 × 32.
  const choosing = page.getByRole('region', { name: 'Choosing' })
  expect(await height(choosing.getByRole('combobox', { name: 'Priority' }))).toBe(32)
  expect(await height(choosing.getByRole('combobox', { name: 'Unit', exact: true }))).toBe(32)
  expect(await choosing.getByLabel('Verification code').boundingBox()).toMatchObject({ width: 36, height: 40 })
  expect(await height(choosing.getByRole('textbox', { name: 'Due date' }))).toBe(32)
  expect(await choosing.getByRole('button', { name: 'Choose a date' }).boundingBox()).toMatchObject({
    width: 32,
    height: 32,
  })
  // Nothing anywhere is under the 24 px minimum (WCAG 2.5.8; axe's target-size rule also runs on every visit).
  expect(await smallTargets(page, 24)).toEqual([])
})
