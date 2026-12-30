import { confirmIfAsked, demoSecret } from '../auth'
import { expect, test } from '../fixtures'
import { Phone } from '../phone'

/**
 * Connecting a phone app on the real stack (phase 6 E01, ADR-0089): the page the app opens, a sign-in bound to the
 * phone's own key, and its removal on My security, which ends it at once.
 */
test.describe('as a user', () => {
  test.use({ role: 'user' })

  test('connect a phone, read with it, then remove it on My security', async ({ app, page, playwright, baseURL }) => {
    const origin = baseURL ?? ''
    // The phone has no cookies, only its own token and key. Explicitly empty: Playwright would otherwise give it the
    // user's session (test.use above), and a request with both is refused.
    const request = await playwright.request.newContext({ baseURL: origin, storageState: { cookies: [], origins: [] } })
    const phone = new Phone(request, origin)
    const name = `Phone ${phone.state.slice(0, 8)}`

    await app.visit(await phone.connectPath(name, 'ANDROID'))
    await expect(page.getByRole('heading', { level: 1, name: 'Connect this phone?' })).toBeVisible()
    await expect(page.getByText(name)).toBeVisible()
    await app.checkA11y()
    const allowed = page.waitForResponse((r) => r.url().endsWith('/api/v1/app/connections') && r.ok())
    await page.getByRole('button', { name: 'Connect', exact: true }).click()
    const open = page.getByRole('button', { name: 'Open the app' })
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), open)
    await expect(open).toBeVisible()

    await phone.finish(((await (await allowed).json()) as { redirectTo: string }).redirectTo)
    const me = await phone.get('/api/v1/me')
    expect(me.status(), await me.text()).toBe(200)
    expect((await me.json()) as { email: string }).toMatchObject({ email: 'user@demo.example' })
    expect((await phone.get('/api/v1/admin/users')).status()).toBe(403)

    await app.visit('/me/security')
    await expect(page.getByRole('img', { name: 'Code to scan with the app on your phone' })).toBeVisible()
    const row = page.getByRole('table', { name: 'Your phones and tablets' }).getByRole('row').filter({ hasText: name })
    await expect(row).toBeVisible()
    await app.checkA11y()
    await row.getByRole('button', { name: `Remove ${name}` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('The device was removed.')).toBeVisible()
    await expect(row).toHaveCount(0)
    expect((await phone.get('/api/v1/me')).status()).toBe(401)
    await request.dispose()
  })
})
