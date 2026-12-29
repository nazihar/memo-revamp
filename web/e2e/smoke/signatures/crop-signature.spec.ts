import type { Locator, Page } from '@playwright/test'
import { photoOfSignature } from '../../autograph'
import { expect, test } from '../../fixtures'

/**
 * The frame around an uploaded signature (second feedback round, item 33): it is there by itself, moves by its sides and
 * corners, and Reset brings it back. Nothing is saved here, so no other journey sees this person's signature change.
 */
test.describe('as a person with an account', () => {
  test.use({ role: 'auditor' })

  async function upload(page: Page): Promise<Locator> {
    await page
      .getByRole('region', { name: 'Your signature' })
      .getByRole('button', { name: /^(Add your signature|Change)$/ })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Your signature' })
    await dialog.getByRole('tab', { name: 'Upload a picture', exact: true }).click()
    await dialog
      .getByLabel('Choose a picture')
      .setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await photoOfSignature(page) })
    await expect(dialog.getByRole('group', { name: 'What is kept of the picture' })).toBeVisible()
    return dialog
  }
  async function boxOf(frame: Locator) {
    const box = await frame.boundingBox()
    if (!box) throw new Error('the frame is not on the page')
    return box
  }

  test('a person changes the crop with the mouse and the keyboard, and resets it', async ({ app, page }) => {
    await app.visit('/me/security')
    const dialog = await upload(page)
    const frame = dialog.getByRole('group', { name: 'What is kept of the picture' })
    const reset = dialog.getByRole('button', { name: 'Reset', exact: true })
    const left = dialog.getByRole('slider', { name: 'Left side', exact: true })
    const right = dialog.getByRole('slider', { name: 'Right side', exact: true })
    await expect(reset).toBeDisabled()
    // Around the ink, at 250 to 660 of 900, and not at the dust or the table.
    const start = Number(await left.getAttribute('aria-valuenow'))
    expect(start).toBeGreaterThanOrEqual(25)
    expect(start).toBeLessThanOrEqual(28)
    expect(Number(await right.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(76)
    await app.checkA11y()

    // The corner by the mouse.
    const before = await boxOf(frame)
    await page.mouse.move(before.x, before.y)
    await page.mouse.down()
    await page.mouse.move(before.x + 30, before.y + 12, { steps: 4 })
    await page.mouse.up()
    const after = await boxOf(frame)
    expect(after.x - before.x).toBeGreaterThan(25)
    expect(after.y - before.y).toBeGreaterThan(8)
    expect(Math.abs(after.x + after.width - before.x - before.width)).toBeLessThan(2)
    await reset.click()
    await expect(left).toHaveAttribute('aria-valuenow', String(start))
    await expect(reset).toBeDisabled()

    // A side by the keyboard, as far as the picture goes: more of it is shown on the way.
    await left.focus()
    await expect(async () => {
      await left.press('ArrowLeft')
      expect(await left.getAttribute('aria-valuenow')).toBe('0')
    }).toPass({ intervals: [0] })

    // A frame with nothing in it is not saved.
    await right.focus()
    await expect(async () => {
      await right.press('ArrowLeft')
      expect(Number(await right.getAttribute('aria-valuenow'))).toBeLessThan(20)
    }).toPass({ intervals: [0] })
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('There is no signature inside the frame.')
    await reset.click()
    await expect(dialog.getByRole('alert')).toBeHidden()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog).toBeHidden()
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('a finger drags a side', async ({ app, page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Only Chromium lets a test drag a finger')
      await app.visit('/me/security')
      const dialog = await upload(page)
      const right = dialog.getByRole('slider', { name: 'Right side', exact: true })
      const start = Number(await right.getAttribute('aria-valuenow'))
      const box = await boxOf(right)
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      const touch = await page.context().newCDPSession(page)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (const moved of [15, 30, 45, 60])
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - moved, y }] })
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(async () => Number(await right.getAttribute('aria-valuenow'))).toBeLessThan(start - 5)
      await app.checkA11y()
    })
  })
})
