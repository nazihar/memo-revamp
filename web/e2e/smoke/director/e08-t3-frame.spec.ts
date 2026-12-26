import {
  chooseDirectorMode,
  expectDirectorFrame,
  expectNoSidewaysScroll,
  places,
  showInDirectorMode,
  undersized,
} from '../../director'
import { expect, test } from '../../fixtures'
import { expectVisibleFocus, stopsFromTop } from '../../focus'

/**
 * Phase 5 E08 T3, boards D1: the director frame for Demo Board Member, who sits only on committees (on by default).
 * - Home shows in the frame with no full frame first, and the intro card once;
 * - a page that does not opt in shows in the full frame with the band, and Back to director mode goes Home;
 * - Use the full app and the account menu's Use director mode switch the frame both ways without a reload, by keyboard;
 * - at 1280 px every control of the frame is at least 48 px high and the reading text 18 px; at 320 px nothing scrolls
 *   sideways.
 * The choice is the person's on the server: the spec starts from AUTO and puts it back.
 */
test.describe('the director frame (E08 T3)', () => {
  test.use({ role: 'boardMember' })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })
  test.afterEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('Home in the frame from the first paint, the intro card once, the band and both switches by keyboard', async ({
    page,
    app,
  }) => {
    test.setTimeout(120_000)
    // The full frame's top bar is never drawn before the director frame.
    let fullFrameSeen = false
    await page.exposeFunction('memoFullFrameSeen', () => {
      fullFrameSeen = true
    })
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('[data-slot="sidebar"]'))
          (window as unknown as { memoFullFrameSeen: () => void }).memoFullFrameSeen()
      }).observe(document, { childList: true, subtree: true })
    })
    await app.visit('/')
    await expectDirectorFrame(page)
    expect(fullFrameSeen).toBe(false)
    await expect(places(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

    // The intro card, put away by keyboard; it stays away on this browser.
    const intro = page.getByRole('region', { name: 'Director mode' })
    await expect(intro).toBeVisible()
    await intro.getByRole('button', { name: 'Got it' }).focus()
    await page.keyboard.press('Enter')
    await expect(intro).toBeHidden()
    await page.reload()
    await expectDirectorFrame(page)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(intro).toBeHidden()

    // Every stop of the frame is named, outlined and on screen.
    expectVisibleFocus(await stopsFromTop(page, 20), 8)

    // A page of the full app: its own frame, with the band.
    await app.visit('/me/security')
    const band = page.getByRole('region', { name: 'This page is part of the full app.' })
    await expect(band).toBeVisible()
    await expect(places(page)).toBeHidden()
    await band.getByRole('button', { name: 'Back to director mode' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/$/)
    await expectDirectorFrame(page)

    // Use the full app, then Use director mode from the account menu: no reload either way.
    await page.evaluate(() => {
      ;(window as unknown as { memoSamePage: boolean }).memoSamePage = true
    })
    await page.getByRole('button', { name: 'Use the full app' }).focus()
    await page.keyboard.press('Enter')
    const account = page.getByRole('button', { name: /^Account menu/ })
    await expect(account).toBeVisible()
    await expect(places(page)).toBeHidden()
    await expect(band).toBeHidden()
    // The focus goes to the new frame's page heading (review S4).
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeFocused()
    await account.focus()
    await page.keyboard.press('Enter')
    const useDirector = page.getByRole('menuitem', { name: 'Use director mode' })
    await expect(useDirector).toBeVisible()
    await useDirector.focus()
    await page.keyboard.press('Enter')
    await expectDirectorFrame(page)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeFocused()
    expect(await page.evaluate(() => (window as unknown as { memoSamePage?: boolean }).memoSamePage)).toBe(true)
    await app.checkA11y()
  })
})

// Beside the test above, which switches the mode of the same person.
test.describe('the size of the director frame (E08 T3)', () => {
  test.use({ role: 'boardMember' })

  test.beforeEach(async ({ page }) => {
    await showInDirectorMode(page)
  })

  test('the sizes at 1280 px and the reflow at 320 px', async ({ page, app }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await app.visit('/')
    await expectDirectorFrame(page)
    expect(await undersized(page, '[data-slot="director-frame"]')).toEqual([])
    await expectNoSidewaysScroll(page, 'the home page at 1280 px')

    await page.setViewportSize({ width: 320, height: 640 })
    await expect(places(page)).toBeVisible()
    await expectNoSidewaysScroll(page, 'the home page at 320 px')
    await expect(page.getByRole('main').getByRole('button', { name: 'Use the full app' })).toBeVisible()
    await app.checkA11y()
  })
})
