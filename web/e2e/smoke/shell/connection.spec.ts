import { expect, test } from '../../fixtures'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks each have a spec file of their own in this folder.
 */

/**
 * Connection lost and signed out (redesign E03 T6, design §7). The offline bar runs on the gallery without a backend;
 * the signed-out notice needs a real session that ends, so it runs against the stack as `user@`.
 */
test.describe('connection lost', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the offline bar shows while the browser is offline and goes when it is back @local-stack', async ({
    app,
    page,
    context,
  }) => {
    await app.visit('/patterns')
    const bar = page.getByRole('status').filter({ hasText: 'You are offline.' })
    await expect(bar).toHaveCount(0)
    await context.setOffline(true)
    await expect(bar).toBeVisible()
    await expect(bar).toContainText('this page checks again by itself.')
    await app.checkA11y()
    await context.setOffline(false)
    await expect(bar).toHaveCount(0)
  })
})

test.describe('signed out mid-task', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('a session that ended says so once over the page, and sign-in comes back to it', async ({
    app,
    page,
    context,
  }) => {
    await app.visit('/me/notifications')
    await expect(page.getByRole('heading', { level: 1, name: 'Notification settings' })).toBeVisible()
    // The session ends elsewhere: the browser still sends a session cookie, but no session stands behind it (any value
    // gets the same answer, so this is the test's own made-up one; the role's stored session stays valid).
    const session = (await context.cookies()).find((c) => c.name === 'MEMO_SESSION')
    expect(session, 'the signed-in session cookie').toBeTruthy()
    if (session)
      await context.addCookies([{ ...session, value: Buffer.from(`ended-${String(Date.now())}`).toString('base64') }])

    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Inbox' }).click()
    const dialog = page.getByRole('alertdialog', { name: 'You were signed out' })
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('alertdialog')).toHaveCount(1)
    await expect(dialog).toContainText('Your session ended. Sign in again to carry on; you come back to this page.')
    // The cover is opaque: the page behind is not left readable.
    await expect(page.locator('[data-slot="signed-out-cover"]')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await app.checkA11y()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Sign in again' }).click()
    // Back to the page asked for (the Inbox), or the one it was on if the Inbox's first read already failed.
    await expect(page).toHaveURL(/\/login\?next=%2F(inbox|me%2Fnotifications)$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(dialog).toHaveCount(0)
  })
})
