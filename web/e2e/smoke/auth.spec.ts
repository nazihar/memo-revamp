import { confirmIfAsked, demoSecret, enterCode, latestMailText } from '../auth'
import { expect, test } from '../fixtures'

/**
 * Identity journeys (E03 test plan T9/T10) on the real stack: sign-in with TOTP, an invitation accepted through the
 * emailed link (Mailpit), MFA enrolment, sessions, and an admin action behind step-up.
 */

test('an anonymous visitor is sent to sign-in, which is accessible', async ({ app, page }) => {
  await app.visit('/')

  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Forgot your password?' })).toBeVisible()
})

test.describe('as a tenant admin', () => {
  test.use({ role: 'tenantAdmin' })

  test('invite a user, who accepts by email, enrols MFA and signs in; then deactivate them @local-stack', async ({
    app,
    page,
    browser,
    request,
  }) => {
    test.setTimeout(120_000) // a whole journey across two browsers and an email
    const adminSecret = demoSecret('MEMO_DEMO_TOTP_SECRET')
    const run = String(Date.now())
    const email = `e2e-${run}@demo.example`
    const name = `Leila Nasser ${run}`

    await app.visit('/admin/users')
    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible()
    await page.getByRole('button', { name: 'Invite user' }).click()
    const invite = page.getByRole('dialog', { name: 'Invite a user' })
    await invite.getByLabel('Work email').fill(email)
    await invite.getByLabel('Full name').fill(name)
    await app.checkA11y()
    await invite.getByRole('button', { name: 'Send invitation' }).click()
    await confirmIfAsked(page, adminSecret, page.getByText(`Invitation sent to ${email}.`))
    await expect(page.getByText(`Invitation sent to ${email}.`)).toBeVisible()

    // The invitee, in their own browser.
    const text = await latestMailText(request, email)
    const token = /#([A-Za-z0-9_-]{20,})/.exec(text)?.[1]
    expect(token, 'one-time token in the invitation link').toBeTruthy()
    // Explicitly empty: Playwright would otherwise give this browser the admin's storage state (test.use above).
    const invitee = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const inviteePage = await invitee.newPage()
    await inviteePage.goto(`/invitation#${token ?? ''}`)
    await expect(inviteePage.getByRole('heading', { level: 1, name: /^Join / })).toBeVisible()
    await expect(inviteePage).toHaveURL(/\/invitation$/) // the token left the address bar
    // The organisation's minimum, from the password rules (redesign E06 T6).
    await expect(inviteePage.getByText(/^At least \d+ characters\. A long phrase/)).toBeVisible()
    await inviteePage.getByLabel('Password').fill('violet harbour lantern sixteen e2e')
    await inviteePage.getByRole('button', { name: 'Set password and continue' }).click()

    await expect(inviteePage.getByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeVisible()
    const key = (await inviteePage.locator('code').innerText()).replace(/\s/g, '')
    await enterCode(inviteePage, key, 'Code from the app', 'Turn on two-step sign-in')
    await expect(inviteePage.getByRole('heading', { level: 1, name: 'Save your recovery codes' })).toBeVisible()
    const codes = inviteePage.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')
    await expect(codes).toHaveCount(10)
    // Redesign E06 T6: Continue waits for "I have saved them"; Download as text saves the ten; nothing in Web Storage.
    await expect(inviteePage.getByRole('button', { name: 'Continue' })).toBeDisabled()
    const download = inviteePage.waitForEvent('download')
    await inviteePage.getByRole('button', { name: 'Download as text' }).click()
    expect((await download).suggestedFilename()).toBe('memo-recovery-codes.txt')
    const first = (await codes.first().innerText()).trim()
    const stored = await inviteePage.evaluate(() =>
      JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
    )
    expect(stored).not.toContain(first)
    await inviteePage.getByRole('checkbox', { name: 'I have saved my recovery codes' }).check()
    await inviteePage.getByRole('button', { name: 'Continue' }).click()
    await expect(
      inviteePage.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Leila$/ }),
    ).toBeVisible()

    // The last step lands on My security (redesign E06 T7): two-step sign-in on, this device active now; the
    // password changes in a dialog that names the organisation's minimum.
    await inviteePage.goto('/me/security')
    await expect(inviteePage.getByText(/^On: you confirm each sign-in/)).toBeVisible()
    const devices = inviteePage.getByRole('table', { name: 'Signed-in devices' })
    await expect(devices.getByRole('row').filter({ hasText: 'This device' })).toContainText('Now')
    await inviteePage.getByRole('button', { name: 'Change password' }).click()
    const change = inviteePage.getByRole('dialog', { name: 'Change password' })
    await expect(change.getByText(/^At least \d+ characters\./)).toBeVisible()
    await change.getByLabel('Current password').fill('violet harbour lantern sixteen e2e')
    await change.getByLabel('New password').fill('amber meadow compass nineteen e2e')
    await change.getByRole('button', { name: 'Change password' }).click()
    const changed = inviteePage.getByText('Password changed. Other devices were signed out.')
    await confirmIfAsked(inviteePage, key, changed)
    await expect(changed).toBeVisible()
    await expect(devices.getByRole('row')).toHaveCount(2) // header + this device

    // Back to the admin: deactivation signs the invitee out.
    await page.reload()
    // The filter asks the server as one types (redesign E07 T4).
    await page.getByRole('searchbox', { name: 'Search users' }).fill(email)
    // The menu goes with its row when the found list replaces the whole one: wait for it.
    await expect(page.getByText('1 shown', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: `Actions for ${name}` }).click()
    await page.getByRole('menuitem', { name: 'Deactivate' }).click()
    await page
      .getByRole('dialog', { name: `Deactivate ${name}?` })
      .getByRole('button', { name: 'Deactivate' })
      .click()
    await confirmIfAsked(page, adminSecret, page.getByText('Done.'))
    await expect(page.getByText('Done.')).toBeVisible()

    await inviteePage.reload()
    await expect(inviteePage).toHaveURL(/\/login/)
    await invitee.close()
  })
})

test.describe('as a user', () => {
  test.use({ role: 'user' })

  test('sees the home page and no administration', async ({ app, page }) => {
    await app.visit('/')

    await expect(
      page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Demo$/ }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Account menu, Demo User' }).click()
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
    await app.checkA11y()
  })
})
