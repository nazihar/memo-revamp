import type { Locator, Page } from '@playwright/test'

/** Drags the mouse over [target]'s box from [from] to [to] (fractions of its width and height). */
export async function drag(
  page: Page,
  target: Locator,
  from: [number, number],
  to: [number, number],
  steps = 12,
): Promise<void> {
  const box = await target.boundingBox()
  if (!box) throw new Error('nothing to drag over')
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps })
  await page.mouse.up()
}
