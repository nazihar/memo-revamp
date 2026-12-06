import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'

/**
 * The application frame (redesign E03 T1, design §3): the sidebar at 240 / 56 px with the remembered toggle, the
 * drawer below 860 px, the 48 px top bar. On the patterns gallery, so it runs without a backend; every visit runs axe
 * and the CSP fixture. E03's later tasks each have a spec file of their own in this folder.
 */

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
