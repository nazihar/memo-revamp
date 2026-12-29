import { expect, type Locator, type Page } from '@playwright/test'

/** Signs on the line in [scope]'s signing space with the mouse: two strokes, as a hand would. */
export async function drawSignature(page: Page, scope: Locator): Promise<void> {
  const space = scope.getByRole('img', { name: /^Space to sign in/ })
  await expect(space).toBeVisible()
  await space.scrollIntoViewIfNeeded()
  const box = await space.boundingBox()
  if (!box) throw new Error('the signing space is not on the page')
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const
  for (const stroke of [
    [at(0.2, 0.7), at(0.28, 0.25), at(0.36, 0.72), at(0.46, 0.4), at(0.6, 0.65)],
    [at(0.25, 0.55), at(0.7, 0.5)],
  ]) {
    const [first, ...rest] = stroke
    if (!first) continue
    await page.mouse.move(...first)
    await page.mouse.down()
    for (const point of rest) await page.mouse.move(...point, { steps: 5 })
    await page.mouse.up()
  }
  await expect(scope.getByRole('button', { name: 'Clear' })).toBeEnabled()
}

/** Whether [picture] was loaded and has something in it. */
export async function expectLoaded(picture: Locator): Promise<void> {
  await expect(picture).toBeVisible()
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(8)
}

/**
 * A photo of a signature on paper, made in the browser: uneven light, blue ink from about (250, 190) to (660, 305) of
 * 900 by 500, a corner of the table and specks of dust.
 */
export async function photoOfSignature(page: Page, ink = true): Promise<Buffer> {
  const data = await page.evaluate((withInk) => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 500
    const c = canvas.getContext('2d')
    if (!c) return ''
    const light = c.createLinearGradient(0, 0, 900, 500)
    light.addColorStop(0, '#f2efe8')
    light.addColorStop(1, '#cfcbc2')
    c.fillStyle = light
    c.fillRect(0, 0, 900, 500)
    c.fillStyle = '#3b2a20'
    c.beginPath()
    c.moveTo(900, 500)
    c.lineTo(780, 500)
    c.lineTo(900, 400)
    c.fill()
    c.fillStyle = '#222222'
    c.fillRect(70, 60, 5, 5)
    c.fillRect(820, 90, 4, 4)
    if (withInk) {
      c.strokeStyle = '#1b2a6b'
      c.lineWidth = 9
      c.beginPath()
      c.moveTo(250, 300)
      c.bezierCurveTo(320, 120, 380, 380, 450, 220)
      c.bezierCurveTo(500, 160, 560, 330, 660, 250)
      c.stroke()
    }
    return canvas.toDataURL('image/jpeg', 0.9)
  }, ink)
  return Buffer.from(data.split(',')[1] ?? '', 'base64')
}
