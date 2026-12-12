import { expect, test } from '../fixtures'

/**
 * E01 app frame and page templates on the patterns gallery (development and e2e builds only). Every visit runs axe and
 * the CSP-violation fixture, so opening each modal here proves ADR-0021 (no inline styles, no aria-hidden on the root).
 */
test('gallery renders every template accessibly in light and dark @local-stack', async ({ app, page }) => {
  await app.visit('/patterns')
  await expect(page.getByRole('heading', { level: 1, name: 'Patterns' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Users' })).toBeVisible()
  await expect(page.getByRole('tree', { name: 'Units' })).toBeVisible()

  await page.getByRole('button', { name: /Change theme/ }).click()
  await page.getByRole('menuitemradio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await app.checkA11y()
})

test('list template: sorting, selection and Show more @local-stack', async ({ app, page }) => {
  await app.visit('/patterns')
  const section = page.locator('section[aria-labelledby="patterns-list"]')
  const table = section.getByRole('table', { name: 'Users' })
  const nameHeader = table.getByRole('columnheader', { name: /Name/ })
  await nameHeader.getByRole('button', { name: 'Sort by Name' }).click()
  await expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')

  // Show more appends the next batch (never page numbers, Previous or Next) and focuses its first row.
  await expect(section.getByRole('button', { name: /^(Previous|Next)$/ })).toHaveCount(0)
  await expect(table.locator('tbody tr')).toHaveCount(8)
  await expect(section.getByText('8 shown')).toBeVisible()
  await section.getByRole('button', { name: 'Show more' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(16)
  await expect(table.locator('tbody tr').nth(8)).toBeFocused()
  await expect(section.getByText('16 shown')).toBeVisible()
  await section.getByRole('button', { name: 'Show more' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(23)
  await expect(section.getByRole('button', { name: 'Show more' })).toHaveCount(0)
  await app.checkA11y()

  await table.getByRole('checkbox', { name: 'Select all rows' }).check()
  await expect(table.getByRole('checkbox', { name: /^Select row / }).first()).toBeChecked()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('list template: a list of cards, not a table, with Show more @local-stack', async ({ app, page }) => {
    await app.visit('/patterns')
    const section = page.locator('section[aria-labelledby="patterns-list"]')
    await expect(section.getByRole('table')).toHaveCount(0)
    const list = section.getByRole('list', { name: 'Users' })
    await expect(list.getByRole('listitem')).toHaveCount(8)
    await section.getByRole('button', { name: 'Show more' }).click()
    await expect(list.getByRole('listitem')).toHaveCount(16)
    await expect(list.getByRole('listitem').nth(8)).toBeFocused()
    await list
      .getByRole('checkbox', { name: /^Select row / })
      .first()
      .check()
    await expect(list.getByRole('checkbox', { name: /^Select row / }).first()).toBeChecked()
    // The page never scrolls sideways (WCAG 1.4.10).
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await app.checkA11y()
  })
})

test('modal dialog and confirmation: focus, Escape and no CSP violations @local-stack', async ({ app, page }) => {
  await app.visit('/patterns')
  const opener = page.getByRole('button', { name: 'Open dialog' })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Rename unit' })
  await expect(dialog).toBeVisible()
  await app.checkA11y()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()

  await page.getByRole('button', { name: 'Deactivate user' }).click()
  const confirm = page.getByRole('alertdialog', { name: 'Deactivate this user?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await app.checkA11y()
  await confirm.getByRole('button', { name: 'Deactivate' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible()
})

test('form template: server field error focuses the field; unsaved changes ask before leaving @local-stack', async ({
  app,
  page,
}) => {
  await app.visit('/patterns')
  const code = page.getByRole('textbox', { name: 'Code', exact: true })
  await code.fill('TAKEN')
  await expect(page.getByText('You have unsaved changes.')).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('This code is already used by another unit.')).toBeVisible()
  await expect(code).toBeFocused()
  await expect(code).toHaveAttribute('aria-invalid', 'true')

  await page.getByRole('link', { name: 'Status' }).first().click()
  const guard = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await expect(guard).toBeVisible()
  await guard.getByRole('button', { name: 'Stay on this page' }).click()
  await expect(page).toHaveURL(/\/patterns/)
})

test('form page: missing fields say "Required." and focus the first; a refusal of the whole form is "Not done" @local-stack', async ({
  app,
  page,
}) => {
  await app.visit('/patterns')
  const form = page.getByRole('region', { name: 'Form page' })
  const name = form.getByRole('textbox', { name: 'Name', exact: true })
  const code = form.getByRole('textbox', { name: 'Code', exact: true })
  await name.fill('')
  await code.fill('')
  const save = form.getByRole('button', { name: 'Save changes' })
  await save.click()
  await expect(form.getByText('Required.')).toHaveCount(2)
  await expect(name).toBeFocused()
  await expect(save).toBeEnabled()
  await app.checkA11y()

  await name.fill('Credit Risk')
  await expect(form.getByText('Required.')).toHaveCount(1)
  await code.fill('LOCKED')
  await save.click()
  const alert = form.getByRole('alert')
  await expect(alert).toContainText('Not done')
  await expect(alert).toContainText('The unit is locked while its review is open.')
  await expect(code).toHaveValue('LOCKED')
  await app.checkA11y()
})

test('form dialog: "Required." under each missing field, a field refusal under its field, the rest "Not done" @local-stack', async ({
  app,
  page,
}) => {
  await app.visit('/patterns')
  const opener = page.getByRole('button', { name: 'Open dialog' })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Rename unit' })
  const name = dialog.getByRole('textbox', { name: 'Name' })
  const code = dialog.getByRole('textbox', { name: 'Code' })
  const rename = dialog.getByRole('button', { name: 'Rename' })
  await name.fill('')
  await rename.click()
  await expect(dialog.getByText('Required.')).toHaveCount(2)
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(code).toHaveAttribute('aria-invalid', 'true')
  await expect(rename).toBeEnabled()
  await app.checkA11y()

  await name.fill('Credit Risk')
  await code.fill('TAKEN')
  await code.press('Enter')
  await expect(dialog.getByText('This code is already used by another unit.')).toBeVisible()
  await expect(code).toBeFocused()
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  await code.fill('LOCKED')
  await rename.click()
  await expect(dialog.getByRole('alert')).toContainText('The unit is locked while its review is open.')
  await expect(name).toHaveValue('Credit Risk')
  await expect(code).toHaveValue('LOCKED')
  await app.checkA11y()

  await code.fill('CRD')
  await rename.click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible()
  await expect(opener).toBeFocused()
})

test('tree template is keyboard operable @local-stack', async ({ app, page }) => {
  await app.visit('/patterns')
  const tree = page.getByRole('tree', { name: 'Units' })
  await tree.getByRole('treeitem', { name: 'Credit Risk' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tree.getByRole('treeitem', { name: 'Credit Risk' })).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(tree.getByRole('treeitem', { name: 'Retail Credit' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Selected: Retail Credit')).toBeVisible()
})

test.describe('small screens', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('navigation opens in a sheet from the menu button @local-stack', async ({ app, page }) => {
    await app.visit('/patterns')
    await page.getByRole('button', { name: 'Open navigation' }).click()
    const sheet = page.getByRole('dialog', { name: 'Main navigation' })
    await expect(sheet).toBeVisible()
    await app.checkA11y()
    await sheet.getByRole('link', { name: 'Patterns' }).click()
    await expect(sheet).toBeHidden()
    await expect(page).toHaveURL(/\/patterns$/)
  })
})

test('admin kit: the list filters to "No … matches." and back; sending a version back needs a remark (E07 T1) @local-stack', async ({
  app,
  page,
}) => {
  await app.visit('/patterns')
  const section = page.locator('section[aria-labelledby="patterns-admin-kit"]')
  await expect(
    section.getByRole('navigation', { name: 'People and access' }).getByRole('link', { name: 'Users' }),
  ).toHaveAttribute('aria-current', 'page')
  const filter = section.getByRole('searchbox', { name: 'Filter by name or code' })
  await filter.fill('zzz')
  await expect(section.getByText('No memo type matches.')).toBeVisible()
  await section.getByRole('button', { name: 'Clear the filter' }).click()
  await expect(section.getByRole('table', { name: 'Memo types' })).toBeVisible()
  await section.getByRole('tab', { name: /^Switched off/ }).click()
  await expect(section.getByRole('table', { name: 'Memo types' }).getByRole('row')).toHaveCount(3)
  await section.getByRole('button', { name: 'Actions for Staff loan' }).click()
  await expect(page.getByRole('menuitem').last()).toContainText('Switch off')
  await page.keyboard.press('Escape')

  // In review: read-only; Send back refuses an empty remark inside the dialog.
  await section.getByRole('tablist', { name: 'Version shown' }).getByRole('tab', { name: 'In review' }).click()
  await expect(section.getByRole('textbox', { name: 'Name' })).toBeDisabled()
  await section.getByRole('button', { name: 'Send back' }).click()
  const dialog = page.getByRole('dialog', { name: 'Send version 5 back?' })
  await dialog.getByRole('button', { name: 'Send back' }).click()
  await expect(dialog.getByText('Say what needs to change.')).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: /Remark/ })).toBeFocused()
  await app.checkA11y()
  await dialog.getByRole('textbox', { name: /Remark/ }).fill('Add two decimals.')
  await dialog.getByRole('button', { name: 'Send back' }).click()
  await expect(dialog).toBeHidden()
  await expect(section.getByRole('textbox', { name: 'Name' })).toBeEnabled()
  await app.checkA11y()
})
