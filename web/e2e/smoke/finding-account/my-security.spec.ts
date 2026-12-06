import { confirmIfAsked, demoSecret } from '../../auth'
import { as, at, isPhone, WIDTHS } from '../../finding-account'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T7: My security (design §4.5): Change password in a dialog, Set up a new authenticator behind step-up and in a
// dialog, the devices with relative times, cards on a phone. Nothing is changed for the demo account: the password
// dialog is sent empty, and the new authenticator is closed before its code (the old one keeps working, MfaService).
for (const width of WIDTHS) {
  test.describe(`My security at ${String(width)} px`, () => {
    test.use({ role: as.approver, ...at(width) })

    test('the devices show their last activity; Change password says what is missing', async ({ app, page }) => {
      await app.visit('/me/security')
      await expect(page.getByRole('heading', { level: 1, name: 'My security' })).toBeVisible()
      if (isPhone(width)) {
        const cards = page.getByRole('list', { name: 'Signed-in devices' })
        await expect(cards.getByRole('listitem').filter({ hasText: 'This device' })).toContainText(/Last active .+/)
        await expect(page.getByRole('table', { name: 'Signed-in devices' })).toHaveCount(0)
      } else {
        const table = page.getByRole('table', { name: 'Signed-in devices' })
        await expect(table.getByRole('columnheader', { name: 'Last active' })).toBeVisible()
        await expect(table.getByRole('row').filter({ hasText: 'This device' })).toContainText(/Now|ago/)
      }

      await page.getByRole('button', { name: 'Change password' }).click()
      const change = page.getByRole('dialog', { name: 'Change password' })
      await expect(change.getByText(/^At least \d+ characters\./)).toBeVisible()
      await change.getByRole('button', { name: 'Change password' }).click()
      await expect(change.getByLabel('Current password')).toHaveAccessibleDescription('Enter your current password.')
      await expect(change.getByLabel('Current password')).toBeFocused()
      await expect(change.getByLabel('New password')).toHaveAccessibleDescription(/Enter a password\./)
      await app.checkA11y()
      await change.getByRole('button', { name: 'Cancel' }).click()
      await expect(change).toHaveCount(0)
    })

    test('Set up a new authenticator confirms it is you, then shows the key; closed, nothing changes', async ({
      app,
      page,
    }) => {
      await app.visit('/me/security')
      await page.getByRole('button', { name: 'Set up a new authenticator' }).click()
      const dialog = page.getByRole('dialog', { name: 'Set up a new authenticator' })
      await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), dialog)
      await expect(dialog.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
      await expect(dialog.getByText(/Your current app and recovery codes keep working until then/)).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Copy the key' })).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(page.getByText(/^On: you confirm each sign-in/)).toBeVisible()
    })
  })
}
