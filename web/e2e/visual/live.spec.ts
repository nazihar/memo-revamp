import { expect, test } from '../fixtures'
import { phase5, setUpPhase5, variants } from './phase5'

/**
 * Visual regression (nightly) of the live meeting (Phase 5 E07; E10 T4, C14), on the capture's meeting in progress
 * (`phase5.ts`) with the live channel up (a `text/event-stream` that says `hello`): the chair's agenda with "The item in
 * progress" strip, the header's live status, and his minutes to sign (E06) with the Sign dialog; light/dark × LTR/RTL
 * and the strip on a phone. ARIA snapshots of the strip and the sign dialog stand in for a screen reader (E10 Q3).
 */
const words = (locale: string) =>
  locale === 'ar'
    ? { strip: 'البند الجاري', signatures: 'التوقيعات', sign: 'توقيع المحضر', dialog: 'توقيع سجل المحضر' }
    : {
        strip: 'The item in progress',
        signatures: 'Signatures',
        sign: 'Sign the minutes',
        dialog: 'Sign the minutes record',
      }

for (const variant of variants) {
  test(`the item in progress — ${variant.name}`, async ({ app, page }) => {
    await setUpPhase5(page, 'director', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.meetingId}?tab=agenda`)
    const strip = page.getByRole('region', { name: words(variant.locale).strip })
    await expect(strip).toBeVisible()
    await expect(strip).toHaveScreenshot(`strip-${variant.name}.png`)
    await expect(page.locator('header').first()).toHaveScreenshot(`header-${variant.name}.png`)
    if (variant.name === 'light-ltr') await expect(strip).toMatchAriaSnapshot({ name: 'strip.aria.yml' })
  })

  test(`the minutes' Sign dialog — ${variant.name}`, async ({ app, page }) => {
    test.skip(!phase5.signMeetingId, 'the capture found no minutes waiting for the chair')
    await setUpPhase5(page, 'director', variant.theme, variant.locale)
    await app.visit(`/meetings/${phase5.signMeetingId}/minutes`)
    const w = words(variant.locale)
    await page.getByRole('region', { name: w.signatures }).getByRole('button', { name: w.sign }).click()
    const dialog = page.getByRole('dialog', { name: w.dialog })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveScreenshot(`sign-${variant.name}.png`)
    if (variant.name === 'light-ltr') await expect(dialog).toMatchAriaSnapshot({ name: 'sign.aria.yml' })
  })
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the item in progress — light-ltr', async ({ app, page }) => {
    await setUpPhase5(page, 'director', 'light', 'en')
    await app.visit(`/meetings/${phase5.meetingId}?tab=agenda`)
    const strip = page.getByRole('region', { name: 'The item in progress' })
    await expect(strip).toBeVisible()
    await expect(strip).toHaveScreenshot('strip-phone-light-ltr.png')
  })
})
