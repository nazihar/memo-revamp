import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret, enterCode, latestMailText, totp, withLock } from '../auth'
import { chooseOption } from '../choose'
import { assertNoA11yViolations, expect, test } from '../fixtures'
import { expectVisibleFocus, focused, lookOf, sideways, type Stop } from '../focus'

/**
 * The Phase 1a exit journey (overview §5, E07 test plan T8): an operator creates an organisation on the console's host;
 * its first administrator accepts the emailed invitation, sets up TOTP and signs in; lists and ends a session; a
 * step-up-protected action asks for a code. Then the operator suspends the organisation and resumes it.
 *
 * Hosts are `<label>.localhost` beside the base URL: Chromium and Firefox resolve them to the loopback address, WebKit
 * on Linux does not (its nightly run skips this journey).
 */
const OPERATOR_EMAIL = 'operator@demo.example'

function originFor(baseURL: string, label: string): string {
  const url = new URL(baseURL)
  return `${url.protocol}//${label}.${url.hostname}${url.port ? `:${url.port}` : ''}`
}

async function freshPage(browser: Browser, origin: string): Promise<Page> {
  // Explicitly empty: a new organisation's host has no cookies anyway, but no role's state may leak in.
  const context = await browser.newContext({ baseURL: origin, storageState: { cookies: [], origins: [] } })
  return context.newPage()
}

/** The operator signs in on the console's host: the password, then the code; Organisations opens (redesign E08 T1). */
async function signInOperator(operator: Page): Promise<void> {
  await operator.goto('/platform/login')
  await operator.getByLabel('Email').fill(OPERATOR_EMAIL)
  await operator.getByLabel('Password').fill(demoSecret('MEMO_DEMO_PASSWORD'))
  await operator.getByRole('button', { name: 'Sign in' }).click()
  await enterCode(operator, demoSecret('MEMO_DEMO_TOTP_SECRET'), 'Code', 'Continue', OPERATOR_EMAIL)
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
}

/**
 * A page on the console's host signed in as the demo operator, with this project's operator session (redesign E08 T5).
 * The operator may sign in 10 times in 15 minutes and type 5 codes a minute, and the nightly runs this file in two
 * browsers, so the blocks after the journey share one session per project, whatever the worker, shard or spec file, in
 * `e2e/.auth/<project>/operator.json` (git-ignored). It is checked before each use and signed in again only when it has
 * gone, one worker at a time ([withLock]): the others wait and take the session it saves. None of these blocks confirms
 * a step-up (which would move the session to a new id) or signs out, so sharing it across workers is safe.
 */
async function operatorPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const origin = originFor(baseURL ?? 'http://localhost:4173', 'admin')
  const { project } = test.info()
  const file = fileURLToPath(new URL(`../.auth/${project.name}/operator.json`, import.meta.url))
  // A sign-in may wait for the operator's next code step (`enterCode`), up to one step, and for another worker's.
  test.setTimeout(test.info().timeout + 60_000)
  return withLock(`operator-session-${project.name}`, async () => {
    // Checked in the browser (Node does not resolve `*.localhost` everywhere): signed in, the console opens Organisations.
    if (existsSync(file)) {
      const context = await browser.newContext({ baseURL: origin, storageState: file })
      const page = await context.newPage()
      await page.goto('/platform')
      const heading = page.getByRole('heading', { level: 1, name: /^(Organisations|Operator sign-in)$/ })
      if ((await heading.textContent()) === 'Organisations') return page
      await context.close()
    }
    const operator = await freshPage(browser, origin)
    await signInOperator(operator)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(await operator.context().storageState()))
    renameSync(`${file}.tmp`, file)
    return operator
  })
}

/** The browser's CSP reports on [page] (the `cspViolations` fixture covers only the test's own page). */
async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = []
  page.on('console', (msg) => {
    if (/Content[- ]Security[- ]Policy/i.test(msg.text())) violations.push(msg.text())
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`Content-Security-Policy violation: ${e.violatedDirective} ${e.blockedURI}`)
    })
  })
  return violations
}

test('an operator creates an organisation; its first admin joins, manages sessions and confirms a sensitive action', async ({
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
  await expect(admin.getByText('Saved.')).toBeVisible()
  await admin.waitForTimeout(65_000)
  await admin.goto('/me/security')
  await admin.getByRole('button', { name: 'New recovery codes' }).click()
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
  await expect(suspend.getByText(`Type the address exactly: ${slug}.`)).toBeVisible()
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

/**
 * The operator console's bar (redesign E03 T7, Rules §10): dark in light and dark themes, "Memo & Meetings · Platform
 * administration", the current page, the operator's name; on a phone the pages in the ⋯ sheet with 44 px targets. axe
 * checks the bar's contrast in both themes.
 */
test('the operator bar stays dark in both themes, and its pages move into the ⋯ sheet on a phone', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.setViewportSize({ width: 1280, height: 800 })
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()

  const bar = operator.getByRole('banner')
  const nav = bar.getByRole('navigation', { name: 'Platform administration' })
  await expect(bar.getByText('Memo & Meetings', { exact: true })).toBeVisible()
  await expect(bar.getByText('Platform administration', { exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Organisations' })).toHaveAttribute('aria-current', 'page')
  await expect(bar.getByText('Operator · operator@demo.example')).toBeVisible()
  await expect(bar).toHaveCSS('background-color', 'rgb(24, 24, 27)')
  expect(Math.round((await bar.boundingBox())?.height ?? 0)).toBe(57) // 56 px and the bottom line
  await assertNoA11yViolations(operator)

  await bar.getByRole('button', { name: /Change theme/ }).click()
  await operator.getByRole('menuitemradio', { name: 'Dark' }).click()
  await expect(operator.locator('html')).toHaveClass(/dark/)
  await expect(bar).toHaveCSS('background-color', 'rgb(24, 24, 27)')
  await nav.getByRole('link', { name: 'Platform audit' }).click()
  await expect(operator.getByRole('heading', { level: 1, name: 'Platform audit' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Platform audit' })).toHaveAttribute('aria-current', 'page')
  await assertNoA11yViolations(operator)

  await operator.setViewportSize({ width: 390, height: 844 })
  await expect(bar.getByRole('navigation')).toHaveCount(0)
  await expect(bar.getByRole('button', { name: /^Sign out, / })).toBeVisible()
  await bar.getByRole('button', { name: 'Pages, language and theme' }).click()
  const sheet = operator.getByRole('dialog', { name: 'Pages, language and theme' })
  await expect(sheet).toBeVisible()
  const pages = [
    sheet.getByRole('button', { name: 'Organisations' }),
    sheet.getByRole('button', { name: /^Platform audit/ }),
  ]
  for (const link of pages) expect(Math.round((await link.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44)
  await assertNoA11yViolations(operator)
  await pages[0]?.click()
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  await operator.context().close()
})

/**
 * Organisations' tabs and an organisation on a phone (redesign E08 T3, design §4.2 and §4.4): No administrator lives
 * in the address; a search that finds nothing offers Show all, which clears the tab and the search; at 390 px the
 * organisations are cards and Rename and Suspend are in the ⋯ sheet named for the organisation, at 44 px.
 */
test('Organisations: the tabs in the address, Show all, and an organisation on a phone', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.setViewportSize({ width: 1280, height: 800 })
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()
  const table = operator.getByRole('table', { name: 'Organisations, by address' })
  await expect(table).toBeVisible()

  await operator.getByRole('tab', { name: 'No administrator' }).click()
  await expect(operator).toHaveURL(/\?tab=no-admin$/)
  // Whatever the stack holds: no organisation listed here has an administrator.
  await expect(table.or(operator.getByText('No organisations match.'))).toBeVisible()
  await expect(table.getByRole('cell', { name: 'Yes', exact: true })).toHaveCount(0)
  await assertNoA11yViolations(operator)

  const search = operator.getByRole('searchbox', { name: 'Search by name or address' })
  await search.fill('zz-no-such-organisation')
  await expect(operator.getByText('No organisations match.')).toBeVisible()
  await operator.getByRole('button', { name: 'Show all' }).click()
  await expect(operator).not.toHaveURL(/tab=/)
  await expect(search).toHaveValue('')
  await expect(operator.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
  await expect(table.getByRole('link').first()).toBeVisible()

  await operator.setViewportSize({ width: 390, height: 844 })
  const cards = operator.getByRole('list', { name: 'Organisations, by address' })
  await expect(cards).toBeVisible()
  await expect(cards.getByText(/^Administrator: /).first()).toBeVisible()
  await expect(operator.getByRole('link', { name: 'New organisation' })).toHaveText('New')
  const first = cards.getByRole('link').first()
  const name = (await first.innerText()).trim()
  await first.click()
  await expect(operator.getByRole('heading', { level: 1, name })).toBeVisible()
  await expect(operator.getByRole('button', { name: 'Rename' })).toHaveCount(0)
  await operator.getByRole('button', { name: `Actions for ${name}` }).click()
  const sheet = operator.getByRole('dialog', { name: `Actions for ${name}` })
  await expect(sheet).toBeVisible()
  const rename = sheet.getByRole('button', { name: 'Rename' })
  const status = sheet.getByRole('button', { name: /^(Suspend|Resume)$/ })
  for (const action of [rename, status]) {
    expect(Math.round((await action.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44)
  }
  await assertNoA11yViolations(operator)
  await rename.click()
  const dialog = operator.getByRole('dialog', { name: 'Rename' })
  await expect(dialog.getByText('The address stays the same.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await operator.context().close()
})

/**
 * The platform audit (redesign E08 T4, design §4.5): the operator's own sign-in is an entry by name, organisations'
 * entries link to their pages, the period is checked before the server is asked, and Clear filters goes back to the
 * last seven days.
 */
test('the platform audit names who acted, links organisations and checks the period', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
  const operator = await operatorPage(browser, baseURL)
  await operator.goto('/platform')
  await expect(operator.getByRole('heading', { level: 1, name: 'Organisations' })).toBeVisible()

  await operator.goto('/platform/audit')
  await expect(operator.getByRole('heading', { level: 1, name: 'Platform audit' })).toBeVisible()
  const table = operator.getByRole('table', { name: 'Platform audit entries, newest first' })
  await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Who', 'Action', 'Object'])
  // The sign-in just made is an operator's entry, named (not an id) and not in muted italics.
  const who = table.locator('[data-actor="PLATFORM_OPERATOR"]').first()
  await expect(who).toBeVisible()
  await expect(who).not.toHaveText(/^[0-9a-f-]{36}$/)
  await expect(operator.getByText(/^Times are in .+\. Organisations also see the actions/)).toBeVisible()
  await assertNoA11yViolations(operator)

  // Organisations' entries link to their pages (the demo organisation's, or one made by another journey).
  await operator.getByRole('textbox', { name: 'Action starts with' }).fill('tenant.')
  const from = operator.getByRole('textbox', { name: 'From' })
  await from.fill('2020-01-01')
  await from.press('Tab')
  await expect(operator.getByText('At most one year at a time.')).toBeVisible()
  await operator.getByRole('button', { name: 'Clear filters' }).first().click()
  await expect(operator.getByText('At most one year at a time.')).toBeHidden()
  await expect(operator.getByRole('textbox', { name: 'Action starts with' })).toHaveValue('')

  const to = operator.getByRole('textbox', { name: 'To' })
  const today = await to.inputValue()
  await from.fill('2999-01-01')
  await from.press('Tab')
  await expect(operator.getByText('Choose a day on or before the To day.')).toBeVisible()
  await expect(to).toHaveValue(today)
  await operator.getByRole('button', { name: 'Clear filters' }).first().click()

  await operator.getByRole('textbox', { name: 'Action starts with' }).fill('tenant.')
  const organisation = table.getByRole('link').first()
  if (await organisation.isVisible()) {
    const name = (await organisation.textContent()) ?? ''
    await organisation.click()
    await expect(operator.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await operator.context().close()
})

/**
 * The close of E08 (T5): every console page and dialog at 390, 800, 1280 and 1440 px in light, dark and Arabic, with
 * axe, the CSP reports and no sideways scroll (WCAG 1.4.10) on each; the keyboard through every page in English and
 * Arabic; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px). Each focused control shows its outline, is on screen
 * and is not covered by the bar (WCAG 2.4.7, 2.4.11). Signed in, the blocks share the slot's operator session and
 * confirm nothing; the sign-in and the link page are seen signed out.
 */
interface Look {
  name: string
  theme: string
  locale: 'en' | 'ar'
}
const LIGHT: Look = { name: 'light', theme: 'light', locale: 'en' }
const DARK: Look = { name: 'dark', theme: 'dark', locale: 'en' }
const ARABIC: Look = { name: 'Arabic', theme: 'light', locale: 'ar' }
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

const catalogue = (locale: Look['locale']) =>
  JSON.parse(readFileSync(new URL(`../../src/i18n/messages/${locale}.json`, import.meta.url), 'utf8')) as Record<
    string,
    string
  >
const catalogues = { en: catalogue('en'), ar: catalogue('ar') }
/** The console's own words in [locale], for the buttons the pass presses. */
const say = (locale: Look['locale'], id: string, name = '') => (catalogues[locale][id] ?? id).replace('{name}', name)

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

async function visit(page: Page, look: Look, address: string) {
  await page.goto(address)
  await page.waitForLoadState('networkidle')
  await expectLook(page, look, address)
  await assertNoA11yViolations(page)
}

/** An active organisation's id, asked of the console's own API with the page's session. */
async function activeOrganisation(page: Page): Promise<{ id: string; name: string }> {
  const { items } = await page.evaluate(async () => {
    const response = await fetch('/api/v1/platform/tenants?status=ACTIVE&limit=1')
    return (await response.json()) as { items: { id: string; name: string }[] }
  })
  const first = items[0]
  if (!first) throw new Error('No active organisation on the stack')
  return first
}

/** Opens each of an organisation's dialogs (Rename, Suspend), checks it with axe, and cancels it. */
async function openDialogs(page: Page, look: Look, name: string, phone: boolean) {
  const cancel = say(look.locale, 'platform.cancel')
  for (const action of ['platform.tenant.rename', 'platform.tenant.suspend']) {
    const label = say(look.locale, action)
    if (phone) {
      const actions = say(look.locale, 'platform.tenant.actions', name)
      await page.getByRole('button', { name: actions }).click()
      const sheet = page.getByRole('dialog', { name: actions })
      await expect(sheet).toBeVisible()
      await assertNoA11yViolations(page)
      await sheet.getByRole('button', { name: label, exact: true }).click()
    } else {
      await page.getByRole('main').getByRole('button', { name: label, exact: true }).click()
    }
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('textbox')).toBeVisible()
    await assertNoA11yViolations(page)
    expect(await sideways(page), `${action} scrolls sideways`).toBe(0)
    await dialog.getByRole('button', { name: cancel, exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
}

function everyPage(width: number, look: Look) {
  test(`${String(width)} px, ${look.name}`, async ({ browser, browserName, baseURL }) => {
    test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
    test.setTimeout(180_000)
    const operator = await operatorPage(browser, baseURL)
    const csp = await watchCsp(operator)
    await operator.setViewportSize({ width, height: 900 })
    await lookOf(operator, look.theme, look.locale)
    for (const address of ['/platform', '/platform?tab=no-admin', '/platform/tenants/new', '/platform/audit']) {
      await visit(operator, look, address)
    }
    const organisation = await activeOrganisation(operator)
    await visit(operator, look, `/platform/tenants/${organisation.id}`)
    await openDialogs(operator, look, organisation.name, width < 640)
    expect(csp, 'CSP violations').toEqual([])
    await operator.context().close()

    // Signed out: the sign-in and the link page (no token: "This link no longer works").
    const visitor = await freshPage(browser, originFor(baseURL ?? 'http://localhost:4173', 'admin'))
    const visitorCsp = await watchCsp(visitor)
    await visitor.setViewportSize({ width, height: 900 })
    await lookOf(visitor, look.theme, look.locale)
    for (const address of ['/platform/login', '/platform/enrol']) await visit(visitor, look, address)
    expect(visitorCsp, 'CSP violations').toEqual([])
    await visitor.context().close()
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1.
test.describe('every console page, three combinations (E08 T5)', () => {
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, LIGHT)
})

test.describe('every console page at every width in every look (E08 T5, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [LIGHT, DARK, ARABIC, DARK_ARABIC]) everyPage(width, look)
  }
})

/** Every stop of the page from its start, bar included, until the focus leaves the page or comes back round. */
async function everyStop(page: Page, max = 60): Promise<Stop[]> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    const round = await page.evaluate(() => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return true
      if (el.dataset.e2eSeen) return true
      el.dataset.e2eSeen = '1'
      return false
    })
    if (round) break
    const stop = await focused(page)
    if (!stop) break
    stops.push(stop)
  }
  return stops
}

/** The pages by keyboard at [viewport]: each with at least [min] stops, all named, outlined, on screen and uncovered. */
function byKeyboard(title: string, viewport: { width: number; height: number }) {
  for (const locale of ['en', 'ar'] as const) {
    test(`${title} (${locale})`, async ({ browser, browserName, baseURL }) => {
      test.skip(browserName === 'webkit', 'WebKit on Linux does not resolve *.localhost')
      test.setTimeout(180_000)
      const look = locale === 'ar' ? ARABIC : LIGHT
      const operator = await operatorPage(browser, baseURL)
      await operator.setViewportSize(viewport)
      await lookOf(operator, look.theme, look.locale)
      const organisation = await activeOrganisation(operator)
      for (const address of [
        '/platform',
        '/platform/tenants/new',
        `/platform/tenants/${organisation.id}`,
        '/platform/audit',
      ]) {
        await operator.goto(address)
        await operator.waitForLoadState('networkidle')
        expect(await sideways(operator), `${address} scrolls sideways`).toBe(0)
        expectVisibleFocus(await everyStop(operator), 3)
        expect(await sideways(operator), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
      await operator.context().close()

      const visitor = await freshPage(browser, originFor(baseURL ?? 'http://localhost:4173', 'admin'))
      await visitor.setViewportSize(viewport)
      await lookOf(visitor, look.theme, look.locale)
      await visitor.goto('/platform/login')
      await visitor.waitForLoadState('networkidle')
      expectVisibleFocus(await everyStop(visitor), 3)
      expect(await sideways(visitor), 'the sign-in scrolls sideways').toBe(0)
      await visitor.context().close()
    })
  }
}

test.describe('the console by keyboard (E08 T5)', () => {
  byKeyboard('each stop named, outlined and uncovered at 1280 px', { width: 1280, height: 800 })
})

test.describe('the console at 400 % zoom (E08 T5)', () => {
  byKeyboard('it reflows to 320 px, each stop in view', { width: 320, height: 256 })
})
