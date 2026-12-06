import { readFile } from 'node:fs/promises'
import type { APIRequestContext, Page } from '@playwright/test'
import { confirmIfAsked, DEMO_USERS, demoSecret, enterCode, MAILPIT_URL } from '../auth'
import { as, at, isPhone, WIDTHS } from '../finding-account'
import { expectVisibleFocus, focused, LOOKS, lookOf, sideways, type Stop, stopsInMain } from '../focus'
import { expect, test } from '../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task appends a block for its pages. Append, don't reorder. The close (T10)
 * adds every page at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (the last blocks).
 */

// E06 T1: the gallery's Copy and download (design §3.2).
for (const width of WIDTHS) {
  test.describe(`copy and download in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('Copy all says Copied and keeps the focus; Download as text saves the codes', async ({
      app,
      page,
      context,
      browserName,
    }) => {
      // Only Chromium lets a test read the clipboard.
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await app.visit('/patterns')
      const section = page.getByRole('region', { name: 'Copy and download' })
      await section.scrollIntoViewIfNeeded()
      await expect(section.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10)

      const copyAll = section.getByRole('button', { name: 'Copy all' })
      await copyAll.click()
      await expect(section.getByRole('status').first()).toHaveText('Copied.')
      await expect(copyAll).toBeFocused()
      await expect(copyAll).toHaveAccessibleName('Copy all')
      if (browserName === 'chromium') {
        const copied = await page.evaluate(() => navigator.clipboard.readText())
        expect(copied.split('\n')).toHaveLength(10)
      }
      // At least 44 px to touch on a phone.
      if (isPhone(width)) expect((await copyAll.boundingBox())?.height).toBeGreaterThanOrEqual(44)

      const download = page.waitForEvent('download')
      await section.getByRole('button', { name: 'Download as text' }).click()
      const file = await download
      expect(file.suggestedFilename()).toBe('memo-recovery-codes.txt')
      expect((await readFile(await file.path(), 'utf8')).trim().split('\n')).toHaveLength(10)

      await section.getByRole('button', { name: 'Copy the key' }).click()
      await expect(section.getByRole('status').last()).toHaveText('Copied.')
      await app.checkA11y()
    })
  })
}

// E06 T1: the sign-in frame waits for core and the signIn part in Arabic, and falls back to English if the part fails.
test.describe('the sign-in frame in Arabic', () => {
  test.use({ locale: 'ar' })

  /** Makes every request for the Arabic signIn messages fail, as a dropped connection would. */
  async function failSignInPart(page: Page): Promise<string[]> {
    const failed: string[] = []
    await page.route(
      (url) => /\/assets\/ar-[^/]*\.js$/.test(url.pathname) || url.search.includes('part=signIn'),
      async (route) => {
        const response = await route.fetch()
        const body = await response.text()
        if (body.includes('"login.title"')) {
          failed.push(route.request().url())
          await route.abort('connectionfailed')
        } else {
          await route.fulfill({ response, body })
        }
      },
    )
    return failed
  }

  test('shows the sign-in card in Arabic once core and signIn have loaded', async ({ app, page }) => {
    await app.visit('/login')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 1, name: 'تسجيل الدخول' })).toBeVisible()
    await expect(page.getByLabel('البريد الإلكتروني')).toBeVisible()
  })

  test('shows the form in English when the signIn part fails twice, and nothing waits', async ({ app, page }) => {
    const failed = await failSignInPart(page)
    await app.visit('/login')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()
    // The frame's own words are core's, still in Arabic.
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    expect(failed.length).toBeGreaterThanOrEqual(1)
  })
})

// E06 T8: Organisation and Position (design §4.7), as the organisation administrator and a branch administrator.
for (const width of WIDTHS) {
  test.describe(`organisation and position at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.orgAdmin })

    test('opens the first top unit, the unit’s ⋯, a sub-unit and a position with its facts', async ({ app, page }) => {
      await app.visit('/org')
      // No unit in the address: the first top unit, and the address names it (decision 12).
      await expect(page).toHaveURL(/\/org\?unit=/)
      await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible()
      if (isPhone(width)) await expect(page.getByRole('tree')).toHaveCount(0)
      else await expect(page.getByRole('tree', { name: 'Units' })).toBeVisible()

      await page.getByRole('searchbox', { name: 'Find a unit' }).fill('Credit Division')
      await page.getByRole('button', { name: 'Credit Division (CRD)' }).click()
      const unit = page.getByRole('article')
      await expect(unit.getByRole('heading', { level: 2, name: 'Credit Division' })).toBeVisible()
      await expect(unit.getByText(/^Positions: \d+$/)).toBeVisible()

      await unit.getByRole('button', { name: 'More for this unit' }).click()
      const actions = isPhone(width) ? page.getByRole('dialog', { name: 'More for this unit' }) : page.getByRole('menu')
      await expect(actions.getByText('Move')).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(actions).toBeHidden()

      // Sub-units to drill into.
      const subUnits = unit.getByRole('heading', { level: 3, name: 'Sub-units' }).locator('..')
      await subUnits.getByRole('button', { name: /Retail Credit/ }).click()
      await expect(page).toHaveURL(/unit=/)
      await expect(page.getByRole('heading', { level: 2, name: 'Retail Credit' })).toBeVisible()
      await expect(
        page.getByRole('navigation', { name: 'Unit path' }).getByRole('link', { name: 'Credit Division' }),
      ).toBeVisible()

      await page.getByRole('link', { name: 'Head of Retail Credit' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Head of Retail Credit' })).toBeVisible({
        timeout: 15_000,
      })
      await expect(page.getByRole('link', { name: 'Back to Retail Credit' })).toBeVisible()
      const facts = page.locator('dl').first()
      await expect(facts.getByText('Held by')).toBeVisible()
      await expect(facts.getByText('Reports to', { exact: true })).toBeVisible()
      await expect(facts.getByText(/Credit Division › Retail Credit/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Change history' })).toBeVisible()
      await app.checkA11y()
      if (isPhone(width)) {
        await page.getByRole('button', { name: 'More for this position' }).click()
        await expect(page.getByRole('dialog', { name: 'More for this position' })).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
      }
    })
  })
}

// E06 T3: Search and Saved searches (design §4.1), as the author of the demo memos ("Credit line renewal for Meghna
// Agro"): the filters apply on change after a pause on desktop (one request for ticks in a row) and from the sheet on a
// phone; the facets keep every value; Save says what is saved; Saved searches shows the row, then it is deleted.
for (const width of WIDTHS) {
  test.describe(`Search and Saved searches at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'user' })

    test('filter, save, see it in Saved searches, delete it', async ({ app, page }) => {
      test.setTimeout(90_000)
      const searches: string[] = []
      page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/search') {
          searches.push(request.postData() ?? '')
        }
      })
      await app.visit('/search#q=Meghna')
      await expect(page.getByRole('list', { name: 'Results' }).getByRole('listitem').first()).toBeVisible()
      await expect(page.getByText('Only memos you are cleared to read are shown.')).toBeVisible()
      const before = searches.length

      if (isPhone(width)) {
        await expect(page.getByRole('complementary', { name: 'Filters' })).toHaveCount(0)
        await page.getByRole('button', { name: /^Filters/ }).click()
        const sheet = page.getByRole('dialog', { name: 'Filters' })
        await expect(sheet.getByRole('button', { name: 'Clear' })).toBeVisible()
        await expect(sheet.getByRole('group', { name: 'Search in' })).toBeVisible()
        await app.checkA11y()
        await sheet.getByRole('group', { name: 'Status' }).getByRole('checkbox').first().click()
        // Nothing searches until Show results.
        await page.waitForTimeout(600)
        expect(searches.length).toBe(before)
        await sheet.getByRole('button', { name: 'Show results' }).click()
        await expect(sheet).toBeHidden()
      } else {
        const statuses = page
          .getByRole('complementary', { name: 'Filters' })
          .getByRole('group', { name: 'Status' })
          .getByRole('checkbox')
        const listed = await statuses.count()
        expect(listed).toBeGreaterThan(0)
        await statuses.first().click()
        if (listed > 1) await statuses.nth(1).click()
        await expect(page).toHaveURL(/[?&]status=/)
        // Ticks in a row make one request, and every status stays listed (E06-c).
        await expect.poll(() => searches.length).toBe(before + 1)
        await page.waitForTimeout(600)
        expect(searches.length).toBe(before + 1)
        await expect(statuses).toHaveCount(listed)
      }
      await expect(page).toHaveURL(/[?&]status=/)
      await expect(page.getByRole('button', { name: /^Remove filter Status: / }).first()).toBeVisible()
      expect(new URL(page.url()).search).not.toContain('Meghna')

      const name = `E2E T3 ${String(Date.now())}`
      await page.getByRole('button', { name: 'Save this search' }).click()
      const save = page.getByRole('dialog', { name: 'Save this search' })
      const what = save.getByRole('list', { name: 'What is saved' })
      await expect(what).toContainText('“Meghna”')
      await expect(what).toContainText(/Status: /)
      await save.getByLabel('Name').fill(name)
      await expect(save.getByText(`${String(name.length)} / 100`)).toBeVisible()
      await app.checkA11y()
      await save.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByText('Search saved.')).toBeVisible()
      await page.getByRole('button', { name: 'View saved searches' }).click()

      await expect(page.getByRole('heading', { level: 1, name: 'Saved searches' })).toBeVisible()
      const row = page
        .getByRole('main')
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name }) })
      await expect(row.getByText('“Meghna”')).toBeVisible()
      await expect(row.getByText(/^Status: /).first()).toBeVisible()
      await expect(row.getByText(/^Saved /)).toBeVisible()
      if (isPhone(width)) {
        await row.getByRole('button', { name: `Actions for ${name}` }).click()
        const actions = page.getByRole('dialog', { name: `Actions for ${name}` })
        await expect(actions.getByRole('button', { name: 'Open' })).toBeVisible()
        await app.checkA11y()
        await actions.getByRole('button', { name: 'Delete' }).click()
      } else {
        await expect(row.getByRole('link', { name: `Open ${name}` })).toBeVisible()
        await expect(row.getByRole('button', { name: `Rename ${name}` })).toBeVisible()
        await app.checkA11y()
        await row.getByRole('button', { name: `Delete ${name}` }).click()
      }
      const confirm = page.getByRole('alertdialog', { name: `Delete “${name}”?` })
      await confirm.getByRole('button', { name: 'Delete' }).click()
      await expect(page.getByText('Saved search deleted.')).toBeVisible()
      await expect(page.getByRole('link', { name })).toHaveCount(0)
    })
  })
}

// E06 T6: the sign-in screens (design §4.4): what is missing is said at the field, one alert for every refusal, the code
// and recovery screens, the `next` guard, the reset link against the organisation's minimum, and an invitation no longer
// valid. Enrolment and the recovery codes are in the invitation journey of `auth.spec.ts`. One wrong password and one
// reset request per run: the account limits are small (ADR-0025).
const SIGN_IN_REFUSED =
  'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.'

for (const width of WIDTHS) {
  test.describe(`the sign-in screens at ${String(width)} px`, () => {
    test.use(at(width))

    test('sign-in says what is missing, gives the one alert for an unknown address, and drops the card on a phone', async ({
      app,
      page,
    }) => {
      await app.visit('/login')
      const card = page.locator('[data-slot="auth-card"]')
      await expect(card).toHaveCSS('border-top-width', isPhone(width) ? '0px' : '1px')
      const signIn = page.getByRole('button', { name: 'Sign in' })
      await expect(signIn).toBeEnabled()
      await signIn.click()
      await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Enter your email.')
      await expect(page.getByLabel('Email')).toBeFocused()
      await expect(page.getByLabel('Password')).toHaveAccessibleDescription('Enter your password.')
      await app.checkA11y()

      await page.getByLabel('Email').fill(`nobody-${String(Date.now())}@demo.example`)
      await page.getByLabel('Password').fill('not the password at all')
      await signIn.click()
      await expect(page.getByRole('alert')).toHaveText(SIGN_IN_REFUSED)
      if (isPhone(width)) expect((await signIn.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      await app.checkA11y()
    })

    test('the reset page says what is missing before it asks the server', async ({ app, page }) => {
      await app.visit('/login')
      await page.getByRole('link', { name: 'Forgot your password?' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible()
      await page.getByRole('button', { name: 'Email me a link' }).click()
      await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Enter your email.')
      await expect(page.getByLabel('Email')).toBeFocused()
      await app.checkA11y()
    })
  })
}

test.describe('organisation as a branch administrator', () => {
  test.use({ role: as.branchAdmin })

  test('has the unit actions on their branch only', async ({ app, page }) => {
    await app.visit('/org')
    const find = page.getByRole('searchbox', { name: 'Find a unit' })
    await find.fill('Gulshan')
    await page.getByRole('button', { name: 'Gulshan Branch (BR-GUL)' }).click()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toBeVisible()
    await find.fill('Treasury')
    await page.getByRole('button', { name: 'Treasury (FIN-TRS)' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Treasury' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'More for this unit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add position' })).toHaveCount(0)
  })
})

test.describe('a real sign-in', () => {
  test('a wrong password gets the same alert; the code screen offers a recovery code; an unsafe next goes home', async ({
    app,
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000) // the code may wait for the next 30-second step
    await app.visit(`/login?next=${encodeURIComponent('/\\evil.example')}`)
    await page.getByLabel('Email').fill(DEMO_USERS.user)
    await page.getByLabel('Password').fill('not the demo password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toHaveText(SIGN_IN_REFUSED)

    await page.getByLabel('Password').fill(demoSecret('MEMO_DEMO_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Enter your code' })).toBeVisible()
    await page.getByRole('button', { name: 'Use a recovery code instead' }).click()
    const recovery = page.getByLabel('Recovery code')
    await expect(recovery).toBeFocused()
    await expect(page.getByText(/^Enter one of the recovery codes you saved/)).toBeVisible()
    await app.checkA11y()
    await page.getByRole('button', { name: 'Use the code from my app' }).click()

    await enterCode(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), 'Code', 'Continue')
    await expect(
      page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), Demo$/ }),
    ).toBeVisible()
    expect(page.url()).toBe(new URL('/', baseURL).href)
  })

  test('a reset link opens the new password with the organisation’s minimum, which a short one is told', async ({
    app,
    page,
    request,
  }) => {
    test.setTimeout(90_000) // the mail goes out through the scheduler
    const rules = (await (await request.get('/api/v1/auth/password-rules')).json()) as { minLength: number }
    const asked = Date.now()
    await app.visit('/reset-password')
    await page.getByLabel('Email').fill(DEMO_USERS.user)
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to sign in' })).toBeVisible()

    const token = await resetToken(request, DEMO_USERS.user, asked)
    // Opened from the mail, a new load: from /reset-password itself only the fragment would change.
    await page.goto('about:blank')
    await page.goto(`/reset-password#${token}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeVisible()
    await expect(page).toHaveURL(/\/reset-password$/) // the token left the address bar
    await expect(
      page.getByText(`Use at least ${String(rules.minLength)} characters. A long phrase`, { exact: false }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Set password' }).click()
    await expect(page.getByLabel('New password')).toHaveAccessibleDescription('Enter a password.')
    // Refused before the link is used up (PasswordReset.complete): the demo password stays as it is.
    await page.getByLabel('New password').fill('short')
    await page.getByRole('button', { name: 'Set password' }).click()
    await expect(page.getByLabel('New password')).toHaveAccessibleDescription(
      `Use at least ${String(rules.minLength)} characters.`,
    )
    await expect(page.getByLabel('New password')).toBeFocused()
    await app.checkA11y()
  })

  test.describe('at 390 px', () => {
    test.use(at(390))

    test('an invitation no longer valid says so, with the way to sign in', async ({ app, page }) => {
      await app.visit(`/invitation#${'x'.repeat(43)}`)
      await expect(page.getByRole('heading', { level: 1, name: 'This invitation is no longer valid' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login')
      await app.checkA11y()
    })
  })
})

/** The token of the newest "Reset your memo password" mail to [to] sent after [since], polled from Mailpit. */
async function resetToken(request: APIRequestContext, to: string, since: number): Promise<string> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: `to:"${to}" subject:"Reset your memo password"` },
    })
    const found = search.ok() ? ((await search.json()) as { messages?: { ID: string; Created: string }[] }) : {}
    const newest = found.messages?.[0]
    if (newest && Date.parse(newest.Created) >= since - 5_000) {
      const message = await request.get(`${MAILPIT_URL}/api/v1/message/${newest.ID}`)
      const token = /reset-password#([A-Za-z0-9_-]{20,})/.exec(((await message.json()) as { Text: string }).Text)?.[1]
      if (token) return token
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  throw new Error(`no reset mail to ${to} within a minute`)
}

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

// E06 T4: Notifications and Notification settings (design §4.2), as an approver (`as.approver`, who has tasks).
for (const width of WIDTHS) {
  test.describe(`notifications at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'director' })

    test('Unread and a category are in the address and stay on reload; rows have their second line', async ({
      app,
      page,
    }) => {
      await app.visit('/notifications')
      await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
      const kinds = page.getByRole('group', { name: 'Kind' })
      await expect(kinds.getByRole('button')).toHaveCount(6)
      await expect(kinds.getByRole('button', { name: 'All kinds' })).toHaveAttribute('aria-pressed', 'true')
      if (isPhone(width)) {
        await expect(page.getByRole('link', { name: 'Notification settings' })).toHaveAttribute(
          'href',
          '/me/notifications',
        )
      } else {
        await expect(page.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute(
          'href',
          '/me/notifications',
        )
      }
      // A task for a memo the approver may read says its subject and step (E06-b); the demo approver has tasks.
      const task = page.getByRole('link', { name: /is waiting for your approval/ }).first()
      if (await task.isVisible()) await expect(task.locator('[data-slot="context-line"]')).toBeVisible()
      await app.checkA11y()

      await page.getByRole('tab', { name: /^Unread/ }).click()
      await kinds.getByRole('button', { name: 'Meeting invitations' }).click()
      await expect(page).toHaveURL(/\/notifications\?(?=.*show=unread)(?=.*category=CALENDAR)/)
      await page.reload()
      await expect(page.getByRole('tab', { name: /^Unread/ })).toHaveAttribute('aria-selected', 'true')
      await expect(kinds.getByRole('button', { name: 'Meeting invitations' })).toHaveAttribute('aria-pressed', 'true')
      // Only unread invitations, or the sentence for none.
      await expect(
        page
          .getByRole('main')
          .getByRole('listitem')
          .first()
          .or(page.getByText('No Meeting invitations notifications.')),
      ).toBeVisible()
      for (const row of await page.getByRole('main').getByRole('listitem').all()) {
        await expect(row.getByRole('button', { name: /^Mark as read: / })).toBeVisible()
      }
      await app.checkA11y()
    })

    test('Mark as read takes the pressed row’s mark away', async ({ app, page }) => {
      await app.visit('/notifications?show=unread')
      const unreadTab = page.getByRole('tab', { name: /^Unread/ })
      await expect(unreadTab).toBeVisible()
      const mark = page.getByRole('button', { name: /^Mark as read: / }).first()
      // The demo approver's unread notices are shared by the other journeys; with none left there is nothing to mark.
      if (!(await mark.isVisible())) {
        await expect(page.getByText('Nothing unread.')).toBeVisible()
        return
      }
      // Other journeys add notices for the same demo approver while this runs, so neither the tab's count nor the page's
      // number of dots is stable: follow the one row pressed, by the button's own name. That the count drops is covered
      // by notifications.test.tsx ("Mark as read", lines 350–359).
      const name = (await mark.getAttribute('aria-label')) ?? (await mark.textContent()) ?? ''
      const same = page.getByRole('button', { name, exact: true })
      const before = await same.count()
      await mark.click()
      await expect(same).toHaveCount(before - 1)
    })
  })

  test.describe(`notification settings at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'director' })

    test('switches with descriptions, Security locked and saying why, the radios for Memos you follow', async ({
      app,
      page,
    }) => {
      await app.visit('/me/notifications')
      await expect(page.getByRole('heading', { level: 1, name: 'Notification settings' })).toBeVisible()
      const security = page.getByRole('switch', { name: 'Security: Email' })
      await expect(security).toBeDisabled()
      await expect(security).toHaveAccessibleDescription('Always on, to protect your account')
      await expect(page.getByText(/^Emails go to .+@.+\. Changes save as you make them\.$/)).toBeVisible()
      await expect(page.getByText('Roles given to you, and your committee seats and terms of office')).toBeVisible()
      await expect(page.getByRole('switch', { name: 'Memos you follow: Email' })).toHaveCount(0)
      await expect(page.getByRole('radio', { name: /^Daily digest/ })).toBeVisible()
      await expect(page.getByText('An email for each update')).toBeVisible()
      if (isPhone(width)) await expect(page.getByRole('table')).toHaveCount(0)
      await app.checkA11y()
    })
  })
}

// E06 T5: the Approvals dashboard (design §4.3; Phase 3 E05 T7's journey, moved here from `dashboard.spec.ts` at T10),
// as the head of Credit, who heads Credit Division and so has a unit scope as well as Me. The charts are Recharts SVG;
// the CSP fixture fails the test on any report, so drawing them, showing a table and changing the scope must not need
// an inline style, a <style> element or eval.
test.describe('the Approvals dashboard as a unit head at 1280 px', () => {
  test.use({ ...at(1280), role: as.headOfUnit })

  test('opens on the first unit, draws its charts with no CSP violation, and shows a table in a chart’s place', async ({
    app,
    page,
  }) => {
    await app.visit('/dashboards/approvals')
    await expect(page.getByRole('heading', { level: 1, name: 'Approvals dashboard' })).toBeVisible()
    // No scope in the address: the first unit, written into the address in place (E06 §4.3).
    await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
    await expect(page).toHaveURL(/[?&]scope=unit%3A[\w-]+/)
    await expect(page.getByRole('term')).toHaveText(['Pending now', 'Overdue', 'Decided', 'Created'])
    await expect(page.getByRole('link', { name: 'View list' })).toBeVisible()

    const age = page.getByRole('figure', { name: 'Pending by age' })
    const throughput = page.getByRole('figure', { name: 'Throughput per week' })
    // Pending by age and throughput always draw (zero values included); cycle time draws when memos were decided.
    await expect(age.locator('svg.recharts-surface')).toBeVisible()
    await expect(throughput.locator('svg.recharts-surface')).toBeVisible()
    await expect(throughput.locator('.recharts-line')).toHaveCount(2)
    await expect(page.getByRole('figure', { name: 'Pending by person' })).toBeVisible()

    // Keyboard: the chart takes focus, and the arrow keys move its tooltip (Recharts' accessibility layer).
    await age.locator('svg.recharts-surface').focus()
    await page.keyboard.press('ArrowRight')
    await age.getByRole('button', { name: 'Show as table' }).click()
    await expect(age.getByRole('table', { name: 'Pending by age' })).toBeVisible()
    await expect(age.locator('svg.recharts-surface')).toHaveCount(0)
    await expect(age.getByRole('button', { name: 'Show as chart' })).toBeFocused()
    await app.checkA11y()

    // The period: segmented tabs, each an address.
    await page.getByRole('tablist', { name: 'Period' }).getByRole('tab', { name: 'Last 4 weeks' }).click()
    await expect(page).toHaveURL(/[?&]weeks=4/)
    await expect(page.getByRole('tab', { name: 'Last 4 weeks' })).toHaveAttribute('aria-selected', 'true')

    // A Combobox (redesign E02 T6a): the units first, Me last.
    await page.getByRole('combobox', { name: 'Scope' }).click()
    await expect(page.getByRole('option').last()).toHaveText('Me')
    await page.getByRole('option', { name: 'Me' }).click()
    await expect(page.getByText(/^Showing: Me, /)).toBeVisible()
    await expect(page).toHaveURL(/[?&]scope=me/)
    await expect(page.getByRole('figure', { name: 'Pending by person' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'View list' })).toHaveAttribute('href', /tab=tasks/)
    await page.waitForLoadState('networkidle')
    await app.checkA11y()
  })
})

test.describe('the Approvals dashboard as a unit head at 390 px', () => {
  test.use({ ...at(390), role: as.headOfUnit })

  test('on a phone the figures are stacked cards, the period a Select, and nothing scrolls sideways', async ({
    app,
    page,
  }) => {
    await app.visit('/dashboards/approvals')
    await expect(page.getByText(/^Showing: (?!Me,)/)).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Period' })).toHaveText('Last 12 weeks')
    await expect(page.getByRole('link', { name: 'View list' })).toBeVisible()
    await expect(page.getByRole('figure', { name: 'Pending by person' })).toBeVisible()
    const age = page.getByRole('figure', { name: 'Pending by age' })
    await age.getByRole('button', { name: 'Show as table' }).click()
    await expect(age.getByRole('table', { name: 'Pending by age' })).toBeVisible()
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()
  })
})

/*
 * The close of E06 (T10): every E06 page at 390, 800, 1280 and 1440 px in light, dark and Arabic, with axe and the CSP
 * fixture on each visit and no sideways scroll (WCAG 1.4.10); the keyboard order through the pages in English and
 * Arabic; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px) on the same pages. Each focused control must be named,
 * show its outline and not sit under the top bar (WCAG 2.4.7, 2.4.11). The signed-in pages are the head of Credit's
 * (a unit head, so the dashboard has a unit); the sign-in screens are a visitor's. One session per role and worker
 * slot is reused (`roles.ts`), and the signed-out pass makes no sign-in, so the demo accounts' limits are not touched.
 */
const SIGNED_IN_PAGES = [
  '/search',
  '/search/saved',
  '/notifications',
  '/me/notifications',
  '/dashboards/approvals',
  '/me/security',
  '/status',
  '/org',
] as const
// The invitation without a link token asks the server nothing (its lookups are limited to 10 an hour per address).
const SIGNED_OUT_PAGES = ['/login', '/reset-password', '/invitation', '/status'] as const

interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html')).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

/** From Organisation to the first position of Credit Division (the demo's names are the same in every language). */
async function openPosition(page: Page) {
  await page.getByRole('searchbox').first().fill('Credit Division')
  await page
    .getByRole('button', { name: /Credit Division/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { level: 2, name: 'Credit Division' })).toBeVisible()
  // A table on desktop, cards on a phone: the first position's link either way.
  await page.getByRole('article').locator('a[href^="/org/positions/"]').first().click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  await page.waitForLoadState('networkidle')
}

/** Each combination runs as two tests (signed in, signed out) so the CI shards can balance them. */
function everyPage(width: number, look: Look) {
  test.describe(`${String(width)} px, ${look.name}`, () => {
    test.use({ viewport: { width, height: isPhone(width) ? 844 : 900 } })

    test.describe('signed in', () => {
      test.use({ role: as.headOfUnit })

      test('every page', async ({ app, page }) => {
        test.setTimeout(240_000)
        await lookOf(page, look.theme, look.locale)
        // Each visit runs axe and the CSP fixture once the page's reads have settled.
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          await expectLook(page, look, address)
        }
        await openPosition(page)
        await app.checkA11y()
        await expectLook(page, look, 'a position')
      })
    })

    test('signed out, every page', async ({ app, page }) => {
      test.setTimeout(120_000)
      await lookOf(page, look.theme, look.locale)
      for (const address of SIGNED_OUT_PAGES) {
        await app.visit(address)
        await expectLook(page, look, address)
      }
    })
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in dark
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes about two
// minutes, too long for the PR shards).
const [LIGHT, DARK] = LOOKS
test.describe('every E06 page, three combinations (T10)', () => {
  everyPage(390, LIGHT)
  everyPage(800, DARK_ARABIC)
  everyPage(1440, DARK)
})

test.describe('every E06 page at every width in every look (T10, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyPage(width, look)
  }
})

/** Tabs from the top of a signed-out page through its card (the frame has no skip link: its menus come first). */
async function stopsInCard(page: Page, max = 30): Promise<Stop[]> {
  await page.locator('body').focus()
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    const stop = await focused(page)
    if (!stop) break
    if (stop.where === 'main') stops.push(stop)
    else if (stops.length > 0) break
  }
  return stops
}

test.describe('the E06 pages by keyboard (T10)', () => {
  test.use(at(1280))

  for (const locale of ['en', 'ar'] as const) {
    test.describe(`signed in (${locale})`, () => {
      test.use({ role: as.headOfUnit })

      test('each stop named, outlined and uncovered; a tab list one stop', async ({ app, page }) => {
        test.setTimeout(240_000)
        await lookOf(page, 'light', locale)
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          const stops = await stopsInMain(page, 80)
          // Platform status has one stop of its own, Check again.
          expectVisibleFocus(stops, 1)
          const lists = await page.getByRole('main').getByRole('tablist').count()
          expect(stops.filter((s) => s.role === 'tab').length, `${address}: one stop per tab list`).toBeLessThanOrEqual(
            lists,
          )
        }
        await openPosition(page)
        expectVisibleFocus(await stopsInMain(page, 80), 2)
      })
    })

    test(`signed out, each stop in the card named, outlined and uncovered (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      for (const address of SIGNED_OUT_PAGES.filter((a) => a !== '/status')) {
        await app.visit(address)
        expectVisibleFocus(await stopsInCard(page), 1)
      }
    })
  }
})

test.describe('the E06 pages at 400 % zoom (T10)', () => {
  test.use({ viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test.describe(`signed in (${locale})`, () => {
      test.use({ role: as.headOfUnit })

      test('they reflow to 320 px, each control focusable in view', async ({ app, page }) => {
        test.setTimeout(300_000)
        await lookOf(page, 'light', locale)
        for (const address of SIGNED_IN_PAGES) {
          await app.visit(address)
          expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
          expectVisibleFocus(await stopsInMain(page, 80), 1)
          expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
        }
      })
    })

    test(`signed out, they reflow to 320 px (${locale})`, async ({ app, page }) => {
      await lookOf(page, 'light', locale)
      for (const address of SIGNED_OUT_PAGES) {
        await app.visit(address)
        expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
        if (address !== '/status') expectVisibleFocus(await stopsInCard(page), 1)
        expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
      }
    })
  }
})
