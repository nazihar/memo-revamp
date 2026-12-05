import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks add their parts of the frame here.
 */
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })

async function width(page: Page, name: string): Promise<number> {
  const box = await page.getByRole('navigation', { name }).boundingBox()
  return Math.round(box?.width ?? 0)
}

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the sidebar collapses to 56 px with every name kept, and stays so after a reload', async ({ app, page }) => {
    await app.visit('/patterns')
    const header = page.getByRole('banner')
    expect(Math.round((await header.boundingBox())?.height ?? 0)).toBe(48)
    expect(await width(page, 'Main navigation')).toBe(240)
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0)
    await expect(page).toHaveTitle('Patterns · Memo & Meetings')

    const toggle = page.getByRole('button', { name: 'Toggle navigation' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(() => width(page, 'Main navigation')).toBe(56)
    await expect(nav(page).getByRole('link', { name: 'Status' })).toBeVisible()
    await app.checkA11y()

    // The collapsed sidebar's tooltip repeats the entry's name.
    await nav(page).getByRole('link', { name: 'Status' }).hover()
    await expect(page.getByText('Status', { exact: true }).last()).toBeVisible()

    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('button', { name: 'Toggle navigation' })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
    await expect.poll(() => width(page, 'Main navigation')).toBe(240)
  })

  test('one entry is the current page, in light, dark and Arabic', async ({ app, page }) => {
    await app.visit('/patterns')
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1)
    await expect(nav(page).getByRole('link', { name: 'Patterns' })).toHaveAttribute('aria-current', 'page')

    await page.getByRole('button', { name: /Change theme/ }).click()
    await page.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()

    await page.getByRole('button', { name: /Change language/ }).click()
    await page.getByRole('menuitemradio', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    const sidebar = page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    const box = await sidebar.boundingBox()
    // Right to left: the sidebar is on the right.
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(1280)
    await app.checkA11y()
  })
})

for (const viewport of [
  { width: 800, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${String(viewport.width)} px`, () => {
    test.use({ viewport })

    test('the navigation is a drawer from the start side; a link and Escape close it', async ({ app, page }) => {
      await app.visit('/patterns')
      await expect(nav(page)).toHaveCount(0)
      const open = page.getByRole('button', { name: 'Open navigation' })
      await open.click()
      const sheet = page.getByRole('dialog', { name: 'Main navigation' })
      await expect(sheet).toBeVisible()
      // From the start side: once it has slid in, its left edge is the window's.
      await expect.poll(async () => Math.round((await sheet.boundingBox())?.x ?? -1)).toBe(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(open).toBeFocused()

      await open.click()
      await sheet.getByRole('link', { name: 'Status' }).click()
      await expect(sheet).toBeHidden()
      await expect(page).toHaveURL(/\/status$/)
    })
  })
}

/**
 * Page states (redesign E03 T5, design §6): an unknown address and a page whose menu entry is not the viewer's, both
 * inside the frame. Signed in as the demo user, who holds no administration permission.
 */
test.describe('page states', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('an unknown address says so inside the frame, with Go to Home', async ({ app, page }) => {
    await app.visit('/no-such-page')
    await expect(page.getByRole('heading', { level: 1, name: 'This page does not exist.' })).toBeVisible()
    await expect(nav(page)).toBeVisible()
    await page.getByRole('main').getByRole('link', { name: 'Go to Home' }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('a page the menu does not show the viewer says so, and its list is never requested', async ({ app, page }) => {
    const asked: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/v1/admin/users')) asked.push(request.url())
    })
    await app.visit('/admin/users')
    await expect(page.getByRole('heading', { level: 1, name: 'You do not have access to this page.' })).toBeVisible()
    await expect(nav(page)).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: 'Go to Home' })).toBeVisible()
    expect(asked).toEqual([])
  })
})

/**
 * The account menu (redesign E03 T4, design §5): the avatar with the name and email from 1024 px, the person's pages,
 * Language as a submenu and Theme; the top bar has no language or theme menu of its own for a signed-in person.
 */
test.describe('the account menu', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('holds the pages, Language, Theme and Sign out, in light, dark and Arabic', async ({ app, page }) => {
    await app.visit('/')
    const bar = page.getByRole('banner')
    await expect(bar.getByRole('button', { name: /Change language|Change theme/ })).toHaveCount(0)
    const trigger = bar.getByRole('button', { name: 'Account menu, Demo User' })
    await expect(trigger).toContainText('Demo User')
    await trigger.click()
    const menu = page.getByRole('menu')
    for (const name of ['My security', 'My committees', 'My meetings', 'Notification settings', 'Sign out']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible()
    }
    await expect(menu.getByRole('menuitem', { name: /^Language/ })).toBeVisible()
    await expect(menu.getByRole('group', { name: 'Theme' }).getByRole('menuitemradio')).toHaveCount(3)
    await app.checkA11y()

    await menu.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect(trigger).toBeFocused()

    await trigger.click()
    await page.getByRole('menuitem', { name: /^Language/ }).click()
    await expect(page.getByRole('menuitemradio', { name: 'العربية' })).toBeVisible()
    await app.checkA11y()
    await page.getByRole('menuitemradio', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await page.getByRole('button', { name: 'قائمة الحساب، Demo User' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await app.checkA11y()
    await page.keyboard.press('Escape')
  })

  test('below 1024 px the trigger is the avatar alone', async ({ app, page }) => {
    await page.setViewportSize({ width: 900, height: 800 })
    await app.visit('/')
    const trigger = page.getByRole('banner').getByRole('button', { name: 'Account menu, Demo User' })
    await expect(trigger).toBeVisible()
    await expect(trigger.getByText('Demo User')).toBeHidden()
    expect(Math.round((await trigger.boundingBox())?.width ?? 0)).toBe(32)
  })
})

/** Administration as section entries and the Dashboard's audience (E03 T2, design §4): these need the demo's people. */
const group = (page: Page, name: string) =>
  nav(page)
    .locator('[data-slot="sidebar-group"]')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .getByRole('link')

test.describe('as an organisation administrator', () => {
  test.use({ role: 'tenantAdmin', viewport: { width: 1280, height: 800 } })

  test('Administration shows one entry per section, the section’s entry current on its pages', async ({
    app,
    page,
  }) => {
    await app.visit('/admin/roles')
    await expect(page.getByRole('heading', { level: 1, name: 'Roles' })).toBeVisible()
    await expect(group(page, 'Administration')).toHaveText([
      'Overview',
      'Users',
      'Memo types',
      'Committee types',
      'Workflows',
      'Open tasks',
      'Security',
      'Audit',
    ])
    await expect(nav(page).getByRole('link', { name: 'Users', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1)
    await app.checkA11y()
  })

  test('a section’s pages share its section links, the page shown marked; pages under them have none (E07 T1)', async ({
    app,
    page,
  }) => {
    await app.visit('/admin/roles')
    const links = page.getByRole('navigation', { name: 'People and access' }).getByRole('link')
    await expect(links).toHaveText(['Users', 'Roles', 'Classification'])
    await expect(links.nth(1)).toHaveAttribute('aria-current', 'page')
    await links.nth(2).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Classification' })).toBeVisible()
    await expect(links.nth(2)).toHaveAttribute('aria-current', 'page')
    await app.checkA11y()
    await app.visit('/admin/workflow/queues')
    await expect(page.getByRole('navigation', { name: 'Workflows' }).getByRole('link')).toHaveText([
      'Workflows',
      'Delegation of authority',
      'Queues',
      'Substitutions',
      'Business calendar',
    ])
    await app.visit('/admin')
    await expect(page.getByRole('navigation', { name: 'People and access' })).toHaveCount(0)
  })
})

test.describe('as an auditor', () => {
  test.use({ role: 'auditor', viewport: { width: 1280, height: 800 } })

  test('Administration shows Overview and Audit', async ({ app, page }) => {
    await app.visit('/admin/audit')
    await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible()
    await expect(group(page, 'Administration')).toHaveText(['Overview', 'Audit'])
    await expect(nav(page).getByRole('link', { name: 'Audit', exact: true })).toHaveAttribute('aria-current', 'page')
    // Records has one page for an auditor: no row of section links.
    await expect(page.getByRole('navigation', { name: 'Records' })).toHaveCount(0)
  })
})

test.describe('as a user with no unit', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  test('Dashboard is not in the menu, and its address still opens on Me', async ({ app, page }) => {
    await app.visit('/')
    await expect(nav(page).getByRole('link', { name: /^Inbox/ })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Dashboard' })).toHaveCount(0)
    await app.visit('/dashboards/approvals')
    await expect(page.getByRole('heading', { level: 1, name: 'Approvals dashboard' })).toBeVisible()
    await expect(page.getByText(/^Showing: Me, /)).toBeVisible()
  })
})

/**
 * Connection lost and signed out (redesign E03 T6, design §7). The offline bar runs on the gallery without a backend;
 * the signed-out notice needs a real session that ends, so it runs against the stack as `user@`.
 */
test.describe('connection lost', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('the offline bar shows while the browser is offline and goes when it is back', async ({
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

/**
 * The close of E03 (T9): the whole frame, signed in, at 390, 800, 1280 and 1440 px in light, dark and Arabic; the
 * keyboard order through it; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px, WCAG 1.4.10). Each look checks the
 * frame in its own language.
 */
const words = {
  en: {
    open: 'Open navigation',
    toggle: 'Toggle navigation',
    nav: 'Main navigation',
    skip: 'Skip to main content',
    bar: ['Search memos…', 'Notifications', 'Account menu'],
    bell: /^Notifications/,
    account: /^Account menu/,
  },
  ar: {
    open: 'فتح التنقل',
    toggle: 'إظهار التنقل أو طيّه',
    nav: 'التنقل الرئيسي',
    skip: 'تخطَّ إلى المحتوى الرئيسي',
    bar: ['ابحث في المذكرات…', 'الإشعارات', 'قائمة الحساب'],
    bell: /^الإشعارات/,
    account: /^قائمة الحساب/,
  },
}
const looks = [
  { name: 'light', theme: 'light', locale: 'en' },
  { name: 'dark', theme: 'dark', locale: 'en' },
  { name: 'Arabic', theme: 'light', locale: 'ar' },
] as const

async function lookOf(page: Page, theme: string, locale: string) {
  await page.addInitScript(
    (look) => {
      localStorage.setItem('memo.theme', look.theme)
      localStorage.setItem('memo.locale', look.locale)
    },
    { theme, locale },
  )
}

/** How far the page scrolls sideways (it must not, at any width: WCAG 1.4.10). */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** The focused element: its name, where it sits, and whether its focus outline shows (WCAG 2.4.7, 2.4.11). */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body) return null
    const style = getComputedStyle(el)
    const box = el.getBoundingClientRect()
    return {
      name: (el.getAttribute('aria-label') ?? el.textContent).trim(),
      where: el.closest('nav') ? 'nav' : el.closest('header') ? 'header' : el.closest('main') ? 'main' : 'frame',
      skip: el.getAttribute('href') === '#main',
      outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
      inView: box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth,
    }
  })

test.describe('the frame at every width', () => {
  test.use({ role: 'user' })

  for (const width of [390, 800, 1280, 1440]) {
    for (const look of looks) {
      test(`${String(width)} px, ${look.name}`, async ({ app, page }) => {
        const w = words[look.locale]
        const rtl = look.locale === 'ar'
        await page.setViewportSize({ width, height: 900 })
        await lookOf(page, look.theme, look.locale)
        await app.visit('/')
        await expect(page.locator('html')).toHaveAttribute('dir', rtl ? 'rtl' : 'ltr')
        if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
        const header = page.getByRole('banner')
        expect(Math.round((await header.boundingBox())?.height ?? 0)).toBe(48)
        // The bell (a link to the page on phones) and the account menu at every width.
        await expect(header.getByRole(width < 640 ? 'link' : 'button', { name: w.bell })).toBeVisible()
        await expect(header.getByRole('button', { name: w.account })).toBeVisible()
        expect(await sideways(page)).toBe(0)
        if (width >= 860) {
          const box = await page.getByRole('navigation', { name: w.nav }).boundingBox()
          expect(Math.round(box?.width ?? 0)).toBe(240)
          // On the start side: left in English, right in Arabic.
          expect(Math.round(rtl ? (box?.x ?? 0) + (box?.width ?? 0) : (box?.x ?? -1))).toBe(rtl ? width : 0)
          await expect(page.getByRole('navigation', { name: w.nav }).locator('[aria-current="page"]')).toHaveCount(1)
        } else {
          await page.getByRole('button', { name: w.open }).click()
          const sheet = page.getByRole('dialog', { name: w.nav })
          await expect(sheet).toBeVisible()
          await expect
            .poll(async () => {
              const box = await sheet.boundingBox()
              return Math.round(rtl ? (box?.x ?? 0) + (box?.width ?? 0) : (box?.x ?? -1))
            })
            .toBe(rtl ? width : 0)
          await expect(sheet.locator('[aria-current="page"]')).toHaveCount(1)
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
        }
      })
    }
  }
})

test.describe('the frame by keyboard', () => {
  test.use({ role: 'user', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`the skip link, the sidebar, then the top bar, each with its focus outline (${locale})`, async ({
      app,
      page,
    }) => {
      const w = words[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/')
      // Spaces left out: the Inbox entry's text has its hidden words and count on lines of their own (E04 T11).
      const bare = (text: string) => text.replace(/\s+/g, '')
      const entries = (await page.getByRole('navigation', { name: w.nav }).getByRole('link').allInnerTexts()).map(bare)
      expect(entries.length).toBeGreaterThan(2)

      const stops: NonNullable<Awaited<ReturnType<typeof focused>>>[] = []
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab')
        const stop = await focused(page)
        if (!stop || stop.where === 'main') break
        stops.push(stop)
      }
      // The skip link first, then every sidebar entry in order, then the top bar: toggle, search, bell, account.
      expect(stops[0]?.skip).toBe(true)
      expect(stops.filter((s) => s.where === 'nav').map((s) => bare(s.name))).toEqual(entries)
      const bar = stops.filter((s) => s.where === 'header').map((s) => s.name)
      expect(bar[0]).toBe(w.toggle)
      // Each named as it reads (the search button also shows its shortcut; the bell and account add a count, a name).
      expect(bar.length).toBe(4)
      bar.slice(1).forEach((name, i) => {
        expect(name.startsWith(w.bar[i] ?? '-'), `${name} is ${w.bar[i] ?? '-'}`).toBe(true)
      })
      expect(stops.findIndex((s) => s.where === 'header')).toBeGreaterThan(
        stops.findLastIndex((s) => s.where === 'nav'),
      )
      for (const stop of stops) {
        expect(stop.outline, `focus outline on ${stop.name}`).toBe(true)
        expect(stop.inView, `${stop.name} in view`).toBe(true)
      }

      // The skip link takes focus to the page.
      const skip = page.locator('a[href="#main"]')
      await expect(skip).toHaveAccessibleName(w.skip)
      await skip.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('main')).toBeFocused()
    })
  }
})

test.describe('400 % zoom', () => {
  // 1280 × 800 at 400 %.
  test.use({ role: 'user', viewport: { width: 320, height: 256 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`the frame reflows to 320 px with nothing cut off (${locale})`, async ({ app, page }) => {
      const w = words[locale]
      await lookOf(page, 'light', locale)
      await app.visit('/')
      expect(await sideways(page)).toBe(0)
      // Every control of the top bar is on screen.
      for (const control of await page.getByRole('banner').locator('a, button').all()) {
        const box = await control.boundingBox()
        if (!box) continue
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(320)
      }
      // The drawer: each entry reachable by keyboard, scrolled into view as it takes focus, with its outline.
      const open = page.getByRole('button', { name: w.open })
      await open.click()
      const sheet = page.getByRole('dialog', { name: w.nav })
      await expect(sheet).toBeVisible()
      // Measured once it has slid in from the start side.
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox()
          return Math.round(locale === 'ar' ? (box?.x ?? 0) + (box?.width ?? 0) : (box?.x ?? -1))
        })
        .toBe(locale === 'ar' ? 320 : 0)
      const links = await sheet.getByRole('link').count()
      for (let i = 0; i < links; i++) {
        await page.keyboard.press('Tab')
        const stop = await focused(page)
        expect(stop?.inView, `${stop?.name ?? 'nothing'} in view`).toBe(true)
        expect(stop?.outline, `focus outline on ${stop?.name ?? 'nothing'}`).toBe(true)
      }
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(open).toBeFocused()
      expect(await sideways(page)).toBe(0)
    })
  }
})
