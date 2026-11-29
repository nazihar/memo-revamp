import { expect, test } from '../fixtures'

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
    await app.checkA11y()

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
    await expect(page.getByRole('checkbox', { name: 'Security: Email' })).toBeDisabled()
    const adminEmail = page.getByRole('checkbox', { name: 'Access and administration: Email' })
    const before = await adminEmail.isChecked()
    await adminEmail.click()
    await expect(page.getByText('Notification settings saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('checkbox', { name: 'Access and administration: Email' })).toBeChecked({
      checked: !before,
    })
    await page.getByRole('checkbox', { name: 'Access and administration: Email' }).click()
    await app.checkA11y()
  })
})

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('the email page shows the relay form and the delivery log', async ({ app, page }) => {
    await app.visit('/admin/email')
    await expect(page.getByRole('heading', { level: 1, name: 'Email delivery' })).toBeVisible()
    await expect(page.getByLabel('Mail server')).toBeVisible()
    await expect(page.getByRole('table', { name: 'Delivery of recent emails, newest first' })).toBeVisible()
    await app.checkA11y()
  })
})
