import { at, isPhone, WIDTHS } from '../../finding-account'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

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
      // Kind is a filter of the list kit (owner feedback 2026-12-19): a dashed button, or in the Filters sheet on a phone.
      const toolbar = page.getByRole('search', { name: 'Filter notifications' })
      await expect(toolbar.getByRole('button', { name: isPhone(width) ? 'Filters' : 'Kind' })).toBeVisible()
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
      if (isPhone(width)) {
        await toolbar.getByRole('button', { name: 'Filters' }).click()
        const sheet = page.getByRole('dialog', { name: 'Filters' })
        await sheet.getByRole('radio', { name: 'Meeting invitations' }).click()
        await sheet.getByRole('button', { name: 'Show notifications' }).click()
      } else {
        await toolbar.getByRole('button', { name: 'Kind' }).click()
        await page.getByRole('radio', { name: 'Meeting invitations' }).click()
      }
      await expect(page).toHaveURL(/\/notifications\?(?=.*show=unread)(?=.*category=CALENDAR)/)
      await page.reload()
      await expect(page.getByRole('tab', { name: /^Unread/ })).toHaveAttribute('aria-selected', 'true')
      await expect(
        toolbar.getByRole('button', { name: isPhone(width) ? 'Filters (1)' : 'Kind: Meeting invitations' }),
      ).toBeVisible()
      // Only unread invitations, or the sentence for none.
      await expect(
        page
          .getByRole('main')
          .getByRole('listitem')
          .first()
          .or(page.getByText('No Meeting invitations notifications.')),
      ).toBeVisible()
      // Other journeys change this approver's notices meanwhile: no row is without its mark, however many there are.
      const marked = page.getByRole('button', { name: /^Mark as read: / })
      await expect(page.getByRole('main').getByRole('listitem').filter({ hasNot: marked })).toHaveCount(0)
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
