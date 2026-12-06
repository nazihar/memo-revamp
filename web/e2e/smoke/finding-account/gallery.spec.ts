import { readFile } from 'node:fs/promises'
import { at, isPhone, WIDTHS } from '../../finding-account'
import { expect, test } from '../../fixtures'

/**
 * E06's pages at 1280 and 390 px (redesign E06, design §3.2 and §10, test plan): each page opens under the real CSP
 * (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or menu
 * open), by role (`as` in `../../finding-account`). T1 made the helpers, the gallery's Copy and download and the sign-in
 * frame's catalogue gate; each E06 screen task has a spec file of its own in this folder. The close (T10) adds every page
 * at 390, 800, 1280 and 1440 px in each look, by keyboard and at 400 % (`every-page.spec.ts`).
 */

// E06 T1: the gallery's Copy and download (design §3.2).
for (const width of WIDTHS) {
  test.describe(`copy and download in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('Copy all says Copied and keeps the focus; Download as text saves the codes @local-stack', async ({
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
