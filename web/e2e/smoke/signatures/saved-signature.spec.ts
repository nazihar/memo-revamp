import { drawSignature, expectLoaded, photoOfSignature } from '../../autograph'
import { expect, test } from '../../fixtures'

/**
 * Your signature on My security (feature updates, item 11; the "Saving your signature" board): drawn, then changed for
 * the ink of a photo, then removed. The auditor approves nothing, so no other journey sees their signature change.
 */
test.describe('as a person with an account', () => {
  test.use({ role: 'auditor' })

  test('a person draws their signature, changes it for a photo of it, and removes it', async ({ app, page }) => {
    test.setTimeout(120_000)
    await app.visit('/me/security')
    const card = page.getByRole('region', { name: 'Your signature' })
    const add = card.getByRole('button', { name: 'Add your signature' })
    await add.or(card.getByRole('button', { name: 'Remove' })).waitFor()
    if (!(await add.isVisible())) {
      // Left by a run that stopped half way.
      await card.getByRole('button', { name: 'Remove' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
    }
    await add.click()
    const dialog = page.getByRole('dialog', { name: 'Your signature' })
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog.getByRole('alert')).toHaveText('Draw your signature, or upload a picture of it.')
    await drawSignature(page, dialog)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Your signature was saved.')).toBeVisible()
    await expect(dialog).toBeHidden()
    const picture = card.getByRole('img', { name: 'Signature of Demo Auditor' })
    await expectLoaded(picture)
    await expect(card.getByText(/^Added on /)).toBeVisible()
    const first = await picture.getAttribute('src')
    await app.checkA11y()

    await card.getByRole('button', { name: 'Change' }).click()
    await dialog.getByRole('tab', { name: 'Upload a picture' }).click()
    const choose = dialog.getByLabel('Choose a picture')
    await choose.setInputFiles({
      name: 'blank.jpg',
      mimeType: 'image/jpeg',
      buffer: await photoOfSignature(page, false),
    })
    await expect(dialog.getByRole('alert')).toContainText('No signature could be seen in this picture.')
    await choose.setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await photoOfSignature(page) })
    await expect(dialog.getByRole('img', { name: 'The signature found in your picture' })).toBeVisible()
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(picture).not.toHaveAttribute('src', String(first))
    await expectLoaded(picture)
    // Cropped to the signature by itself: neither the corner of the table nor the dust made it larger.
    const size = await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight] as const)
    expect(size[0]).toBeGreaterThan(400)
    expect(size[0]).toBeLessThan(470)
    expect(size[1]).toBeLessThan(180)
    // Only the ink was sent: the paper is transparent.
    const corner = await picture.evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const c = canvas.getContext('2d')
      c?.drawImage(img, 0, 0)
      return c?.getImageData(0, 0, 1, 1).data[3]
    })
    expect(corner).toBe(0)

    await card.getByRole('button', { name: 'Remove' }).click()
    await page
      .getByRole('alertdialog', { name: 'Remove your signature?' })
      .getByRole('button', { name: 'Remove' })
      .click()
    await expect(add).toBeVisible()
  })

  test('on a phone it is a page of its own with room to sign', async ({ app, page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/me/security')
    await page
      .getByRole('region', { name: 'Your signature' })
      .getByRole('button', { name: /^(Add your signature|Change)$/ })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Your signature' })
    await drawSignature(page, dialog)
    const space = await dialog.getByRole('img', { name: /^Space to sign in/ }).boundingBox()
    expect(space?.height ?? 0).toBeGreaterThan(240)
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await expect(dialog).toBeHidden()
  })
})
