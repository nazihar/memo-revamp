import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { at, isPhone, WIDTHS } from '../finding-account'
import { expect, test } from '../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task appends a block for its pages. Append, don't reorder.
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

    test('Mark as read takes the dot away and the unread count drops', async ({ app, page }) => {
      await app.visit('/notifications?show=unread')
      const unreadTab = page.getByRole('tab', { name: /^Unread/ })
      await expect(unreadTab).toBeVisible()
      const mark = page.getByRole('button', { name: /^Mark as read: / }).first()
      // The demo approver's unread notices are shared by the other journeys; with none left there is nothing to mark.
      if (!(await mark.isVisible())) {
        await expect(page.getByText('Nothing unread.')).toBeVisible()
        return
      }
      const digits = ((await unreadTab.textContent()) ?? '').replace(/\D/g, '')
      const before = digits ? Number(digits) : 0
      // `mark` is the first such button, so after the press it is the next row's: count the dots instead.
      const dots = page.getByRole('main').locator('[data-unread]')
      const dotsBefore = await dots.count()
      await mark.click()
      await expect(dots).toHaveCount(dotsBefore - 1)
      await expect(unreadTab).toHaveText(before > 1 ? `Unread ${String(before - 1)}` : 'Unread')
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
