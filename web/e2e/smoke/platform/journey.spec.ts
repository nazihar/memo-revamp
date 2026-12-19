import { confirmIfAsked, demoSecret, enterCode, latestMailText, totp } from '../../auth'
import { chooseOption } from '../../choose'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { freshPage, OPERATOR_EMAIL, originFor } from '../../platform'

/**
 * The Phase 1a exit journey (overview §5, E07 test plan T8): an operator creates an organisation on the console's host;
 * its first administrator accepts the emailed invitation, sets up TOTP and signs in; lists and ends a session; a
 * step-up-protected action asks for a code. Then the operator suspends the organisation and resumes it. The helpers are
 * in `../../platform`.
 */

test('an operator creates an organisation; its first admin joins, manages sessions and confirms a sensitive action @local-stack', async ({
  browser,
  browserName,
  request,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  test.setTimeout(240_000) // two consoles, an email, and a step-up window that must run out
  const secret = demoSecret('MEMO_DEMO_TOTP_SECRET')
  const run = String(Date.now())
  const slug = `e2e-${run}`
  const adminEmail = `first-${run}@acme.example`
  const adminName = `Amina Rahman ${run}`
  const base = baseURL ?? 'http://localhost:4173'

  // The operator, on the console's host.
  const operator = await freshPage(browser, originFor(base, 'admin'))
  // The sign-in is in the organisation's sign-in frame (redesign E08 T1): no dark bar, the console's brand, the footer's
  // example on the configured address; it asks nothing outside the platform API. Empty fields say "Required.". "Sign in
  // as someone else" is in the component test: one more sign-in here would bring the operator near its login limit
  // (10 in 15 minutes) when the nightly runs this file in two browsers.
  const asked: string[] = []
  operator.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/api/')) asked.push(path)
  })
  await operator.goto('/platform/login')
  await expect(operator.getByRole('heading', { level: 1, name: 'Operator sign-in' })).toBeVisible()
  await expect(operator.getByRole('banner')).not.toHaveClass(/platform-bar/)
  await expect(operator.getByRole('main').getByText('Platform administration', { exact: true })).toBeVisible()
  await expect(operator.getByText(/^For the people who run the platform\. .*your-organisation\./)).toBeVisible()
  await operator.getByRole('button', { name: 'Sign in' }).click()
  await expect(operator.getByLabel('Email')).toHaveAccessibleDescription('Required.')
  await expect(operator.getByLabel('Password')).toHaveAccessibleDescription('Required.')
  await assertNoA11yViolations(operator)
  await operator.getByLabel('Email').fill(OPERATOR_EMAIL)
  await operator.getByLabel('Password').fill(demoSecret('MEMO_DEMO_PASSWORD'))
  await operator.getByRole('button', { name: 'Sign in' }).click()
  await expect(operator.getByRole('heading', { level: 1, name: 'Enter your code' })).toBeVisible()
  await expect(operator.getByText(/^Lost your authenticator app\? Operators have no recovery codes\./)).toBeVisible()
  await expect(operator.getByRole('button', { name: 'Sign in as someone else' })).toBeVisible()
  await assertNoA11yViolations(operator)
  await enterCode(operator, secret, 'Code', 'Continue', OPERATOR_EMAIL)
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  // The platform API only (its Status page reads /api/v1/platform/health), and the offline bar's public check, which
  // says only the overall state (ADR-0016 amendment 2026-12-12).
  expect(asked.filter((p) => !p.startsWith('/api/v1/platform/') && p !== '/api/v1/health')).toEqual([])
  await assertNoA11yViolations(operator)

  await operator.getByRole('link', { name: 'New organisation' }).click()
  await operator.getByLabel('Name', { exact: true }).fill(`Acme Bank ${run}`)
  await operator.getByLabel('Address', { exact: true }).fill(slug)
  // The hint and "What happens" show the address as it is typed (redesign E08 T3).
  await expect(operator.getByRole('complementary', { name: 'What happens' })).toContainText(`${slug}.`)
  await chooseOption(operator.getByRole('combobox', { name: /^Time zone/ }), /^Asia\/Dhaka/, {
    label: 'Search time zones',
    text: 'Dhaka',
  })
  await operator.getByLabel('First administrator’s name').fill(adminName)
  await operator.getByLabel('First administrator’s email').fill(adminEmail)
  await assertNoA11yViolations(operator)
  await operator.getByRole('button', { name: 'Create and invite' }).click()
  await expect(operator.getByRole('heading', { level: 1, name: `Acme Bank ${run}` })).toBeVisible()
  await expect(operator.getByText('Organisation created.')).toBeVisible()
  await expect(operator.getByText('No administrator yet')).toBeVisible()
  await expect(operator.getByText('Never', { exact: true })).toBeVisible()

  // The first administrator, on the new organisation's host.
  const tenantOrigin = originFor(base, slug)
  const text = await latestMailText(request, adminEmail)
  const token = /#([A-Za-z0-9_-]{20,})/.exec(text)?.[1]
  expect(token, 'one-time token in the invitation link').toBeTruthy()
  expect(text).toContain(
    tenantOrigin
      .replace(/^http:/, 'https:')
      .replace(/:\d+$/, '')
      .split('//')[1]
      ?.split('.')[0] ?? slug,
  )
  const admin = await freshPage(browser, tenantOrigin)
  await admin.goto(`/invitation#${token ?? ''}`)
  await expect(admin.getByRole('heading', { level: 1, name: `Join Acme Bank ${run}` })).toBeVisible()
  const password = 'amber orchard compass seventeen e2e'
  await admin.getByLabel('Password').fill(password)
  await admin.getByRole('button', { name: 'Set password and continue' }).click()
  await expect(admin.getByRole('heading', { level: 1, name: 'Set up two-step sign-in' })).toBeVisible()
  const key = (await admin.locator('code').innerText()).replace(/\s/g, '')
  await enterCode(admin, key, 'Code from the app', 'Turn on two-step sign-in')
  await admin.getByRole('checkbox', { name: 'I have saved my recovery codes' }).check()
  await admin.getByRole('button', { name: 'Continue' }).click()
  await expect(
    admin.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Amina$/ }),
  ).toBeVisible()

  // A second device signs in; the first one sees it and ends it.
  const other = await freshPage(browser, tenantOrigin)
  await other.goto('/login')
  await other.getByLabel('Email').fill(adminEmail)
  await other.getByLabel('Password').fill(password)
  await other.getByRole('button', { name: 'Sign in' }).click()
  await enterCode(other, key, 'Code', 'Continue')
  await expect(
    other.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Amina$/ }),
  ).toBeVisible()

  await admin.goto('/me/security')
  const devices = admin.getByRole('table', { name: /Signed-in devices/ })
  await expect(devices.getByRole('row')).toHaveCount(3) // header + two sessions
  await assertNoA11yViolations(admin)
  await devices
    .getByRole('row')
    .filter({ hasNot: admin.getByText('This device') })
    .getByRole('button', { name: 'Sign out' })
    .click()
  // It asks first, naming the device, and needs no step-up (redesign E06 T7).
  await admin
    .getByRole('alertdialog', { name: /^Sign out .+\?$/ })
    .getByRole('button', { name: 'Sign out' })
    .click()
  await expect(admin.getByText('The device was signed out.')).toBeVisible()
  await expect(devices.getByRole('row')).toHaveCount(2)
  await other.reload()
  await expect(other).toHaveURL(/\/login/)

  // Shorten the confirmation window to a minute, let it run out, then a sensitive action asks for a code.
  await admin.goto('/admin/security')
  const stepUp = admin.getByLabel('A confirmation lasts (minutes)')
  await stepUp.fill('1')
  await admin.getByRole('button', { name: 'Save' }).click()
  await expect(admin.getByText('Saved.', { exact: true })).toBeVisible()
  await admin.waitForTimeout(65_000)
  await admin.goto('/me/security')
  await admin.getByRole('button', { name: 'New recovery codes' }).click()
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Make new codes' }).click()
  const confirm = admin.getByRole('dialog', { name: 'Confirm it is you' })
  await expect(confirm).toBeVisible()
  // In the dialog: the page has other fields whose labels contain "Code".
  const codes = admin.getByRole('heading', { name: 'Your new recovery codes' })
  for (const offset of [0, 1]) {
    await confirm.getByLabel('Code', { exact: true }).fill(totp(key, offset))
    await confirm.getByRole('button', { name: 'Confirm' }).click()
    const shown = await codes
      .waitFor({ timeout: 5_000 })
      .then(() => true)
      .catch(() => false)
    if (shown) break
  }
  await expect(codes).toBeVisible()
  const codesDialog = admin.getByRole('dialog', { name: 'Your new recovery codes' })
  await expect(codesDialog.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10)
  await codesDialog.getByRole('checkbox', { name: 'I have saved my recovery codes' }).check()
  await codesDialog.getByRole('button', { name: 'Done' }).click()
  await expect(codesDialog).toHaveCount(0)

  // Set up a new authenticator (redesign E06 T7, E06-i): behind step-up, just confirmed above, then in a dialog on the
  // page: the new key, a code from it, the new recovery codes. The old key stops working.
  await admin.getByRole('button', { name: 'Set up a new authenticator' }).click()
  const reEnrol = admin.getByRole('dialog', { name: 'Set up a new authenticator' })
  await confirmIfAsked(admin, key, reEnrol)
  await expect(reEnrol).toBeVisible()
  await assertNoA11yViolations(admin)
  const newKey = (await reEnrol.locator('code').innerText()).replace(/\s/g, '')
  expect(newKey).not.toBe(key)
  await enterCode(reEnrol, newKey, 'Code from the app', 'Turn on two-step sign-in')
  const newCodes = admin.getByRole('dialog', { name: 'Save your new recovery codes' })
  await expect(newCodes.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10)
  await newCodes.getByRole('checkbox', { name: 'I have saved my recovery codes' }).check()
  await newCodes.getByRole('button', { name: 'Done' }).click()
  await expect(admin.getByText('New authenticator set up.')).toBeVisible()

  // The operator suspends the organisation by typing its address: its host shows the notice; resuming brings sign-in
  // back. A wrong address is refused under the field and sends nothing.
  await operator.reload()
  await expect(operator.getByText('Yes', { exact: true })).toBeVisible() // it has an administrator now
  await expect(operator.getByRole('heading', { name: 'Invite the first administrator' })).toHaveCount(0)
  await operator.getByRole('button', { name: 'Suspend' }).click()
  const suspend = operator.getByRole('dialog', { name: 'Suspend this organisation?' })
  const typed = suspend.getByLabel(`Type its address to confirm (${slug})`)
  await typed.fill('not-the-address')
  await suspend.getByRole('button', { name: 'Suspend' }).click()
  await expect(suspend.getByText(`Does not match ${slug}.`)).toBeVisible()
  await assertNoA11yViolations(operator)
  await typed.fill(slug)
  await suspend.getByRole('button', { name: 'Suspend' }).click()
  await expect(operator.getByText('Organisation suspended.')).toBeVisible()
  await expect(operator.getByText(/^Suspended since /)).toBeVisible()
  await admin.goto('/')
  await expect(admin.getByRole('heading', { name: 'This organisation is suspended' })).toBeVisible()
  await assertNoA11yViolations(admin)

  await operator.getByRole('button', { name: 'Resume' }).click()
  await operator
    .getByRole('dialog', { name: 'Resume this organisation?' })
    .getByRole('button', { name: 'Resume' })
    .click()
  await expect(operator.getByText('Organisation resumed.')).toBeVisible()
  await admin.goto('/')
  await expect(admin).toHaveURL(/\/login/) // suspension ended the session
})
