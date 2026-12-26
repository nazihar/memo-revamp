import { assertNoA11yViolations, expect, test } from '../fixtures'

/**
 * Notifications (E06 test plan T7). The flows that create notifications are covered by backend tests (a role grant here
 * would race the access spec on the same demo user); these journeys check the screens, their wiring and accessibility.
 */
test.describe('as a user', () => {
  test.use({ role: 'user' })

  test('the bell opens the five latest, and leads to all of them and to their settings', async ({ app, page }) => {
    await app.visit('/')
    const bell = page.getByRole('banner').getByRole('button', { name: /^Notifications/ })
    await bell.click()
    const panel = page.getByRole('dialog', { name: 'Notifications' })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Mark all as read' })).toBeVisible()
    await expect(panel.getByRole('link', { name: 'Notification settings' })).toHaveAttribute(
      'href',
      '/me/notifications',
    )
    // The five latest, or the empty sentence when the demo user has none yet.
    await expect(
      panel
        .getByRole('listitem')
        .first()
        .or(panel.getByText(/^Nothing new\./)),
    ).toBeVisible()
    expect(await panel.getByRole('listitem').count()).toBeLessThanOrEqual(5)
    // The page was checked by the visit. The panel now covers part of it, and axe measures only what is left uncovered of
    // a button the panel's edge crosses (target-size on master, run 51564283599): what is under it depends on the lists.
    await assertNoA11yViolations(page, ['main'])

    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(bell).toBeFocused()

    await bell.click()
    await panel.getByRole('link', { name: 'See all notifications' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    await expect(panel).toBeHidden()
  })

  test('on a phone the bell is a link to the Notifications page', async ({ app, page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/')
    await page
      .getByRole('banner')
      .getByRole('link', { name: /^Notifications/ })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    await app.checkA11y()
  })

  test('security notices cannot be turned off', async ({ app, page }) => {
    await app.visit('/me/notifications')
    await expect(page.getByRole('heading', { level: 1, name: 'Notification settings' })).toBeVisible()
    // Switches since redesign E06 T4; Security is locked on and says why.
    const securityEmail = page.getByRole('switch', { name: 'Security: Email' })
    await expect(securityEmail).toBeDisabled()
    await expect(securityEmail).toHaveAccessibleDescription('Always on, to protect your account')
    const adminEmail = page.getByRole('switch', { name: 'Access and administration: Email' })
    const before = await adminEmail.isChecked()
    await adminEmail.click()
    await expect(page.getByText('Notification settings saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Access and administration: Email' })).toBeChecked({
      checked: !before,
    })
    await page.getByRole('switch', { name: 'Access and administration: Email' }).click()
    await app.checkA11y()
  })
})

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('the email page shows the mail server, its Change dialog and the delivery log', async ({ app, page }) => {
    await app.visit('/admin/email')
    await expect(page.getByRole('heading', { level: 1, name: 'Email' })).toBeVisible()
    // The log's tabs (redesign E07 T10); the demo tenant may have sent nothing yet.
    await expect(page.getByRole('tab', { name: /^Failed/ })).toBeVisible()
    await expect(
      page.getByRole('table', { name: 'Delivery of recent emails, newest first' }).or(page.getByText('No emails yet.')),
    ).toBeVisible()
    // The server's settings are in a dialog: Change for an own server, Use your own mail server otherwise.
    await page.getByRole('button', { name: /^(Change|Use your own mail server)$/ }).click()
    const dialog = page.getByRole('dialog', { name: /mail server$/ })
    await expect(dialog.getByLabel('Mail server')).toBeVisible()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  })
})
