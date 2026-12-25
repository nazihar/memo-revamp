import { at, bigPdf, isPhone, WIDTHS } from '../../committee-pages'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { committeeId, dayFromNow, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T3: the document viewer on a paper of the agenda: a 40-page paper read in ranges, "n / m", the keys, the zoom on
// desktop, Back and Escape back to the paper's button, no download or print; axe and the CSP fixture (the text layer).
for (const width of WIDTHS) {
  test.describe(`the document viewer at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'director' })

    test('a 40-page paper opens on page 1, reads in ranges, moves by pages and zooms, and closes back to its button', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(180_000)
      // The secretary publishes a Board Risk Committee agenda with the paper, through the API.
      const secretary = await pageAs(browser, 'secretary')
      const api = new MeetingApi(secretary)
      const brc = await committeeId(api, 'BRC')
      const day = dayFromNow(28)
      const meeting = await api.send<{ id: string }>(`/forums/${brc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E viewer ${String(width)} ${String(Date.now())}`,
        startsAt: `${day}T10:00:00`,
        endsAt: `${day}T12:00:00`,
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Board Room, Level 12',
      })
      let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')
      if (!section) throw new Error('no For decision section')
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title: 'Liquidity plan', purpose: 'DECISION', minutes: 30 },
        { version: draft.version },
      )
      const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Liquidity plan')
      if (!item) throw new Error('no item')
      const bytes = bigPdf(40, 40_000)
      const file = await api.upload(meeting.id, 'liquidity-plan.pdf', bytes)
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
        { fileId: file },
        {
          version: draft.version,
        },
      )
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/chair-agreement`,
        { onBehalf: true, note: 'By email' },
        { version: draft.version },
      )
      const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
      await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
      await api.send(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
      await secretary.context().close()

      // The director opens the paper from the agenda.
      const reads: (string | null)[] = []
      page.on('request', (request) => {
        if (/\/papers\/[^/]+\/content/.test(request.url())) reads.push(request.headers().range ?? null)
      })
      await app.visit(`/meetings/${meeting.id}`)
      const open = page.getByRole('button', { name: /^liquidity-plan\.pdf/ })
      await open.focus()
      await open.press('Enter')
      const viewer = page.getByRole('dialog', { name: 'liquidity-plan.pdf' })
      await expect(viewer.getByRole('group', { name: 'Page 1 of 40' }).locator('canvas')).toBeVisible({
        timeout: 30_000,
      })
      await expect(viewer.getByText('1 / 40', { exact: true })).toBeVisible()
      await expect(page).toHaveURL(/[?&]paper=/)
      // The text layer: page 1's words can be read and selected.
      await expect(viewer.getByRole('group', { name: 'Page 1 of 40' })).toContainText('Page 1')
      // Ranges, not the whole file: only the chunks the pages in view need.
      await expect.poll(() => reads.filter((r) => r?.startsWith('bytes=')).length).toBeGreaterThan(0)
      expect(reads.length).toBeLessThan(Math.ceil(bytes.length / 65_536))
      // No canvases far from the view.
      expect(await viewer.locator('canvas').count()).toBeLessThanOrEqual(8)
      await expect(viewer.getByRole('button', { name: /download|print/i })).toHaveCount(0)
      await expect(viewer.getByRole('link')).toHaveCount(0)
      await assertNoA11yViolations(page)

      // The keys: to the last page and back, said on request.
      const pages = viewer.getByRole('region', { name: 'Pages' })
      await expect(pages).toBeFocused()
      await page.keyboard.press('End')
      await expect(viewer.getByText('40 / 40', { exact: true })).toBeVisible()
      await expect(viewer.getByRole('group', { name: 'Page 40 of 40' })).toContainText('Page 40', { timeout: 30_000 })
      await page.keyboard.press('PageUp')
      await expect(viewer.getByText('39 / 40', { exact: true })).toBeVisible()
      await page.keyboard.press('Home')
      await expect(viewer.getByText('1 / 40', { exact: true })).toBeVisible()
      await page.keyboard.press('PageDown')
      await expect(viewer.getByText('2 / 40', { exact: true })).toBeVisible()

      // The zoom: + makes the pages wider than the window fits, 0 fits them again; on desktop the buttons too.
      const first = viewer.getByRole('group', { name: 'Page 1 of 40' })
      const fitted = (await first.boundingBox())?.width ?? 0
      // Nothing to scroll sideways to. Not the same width to the pixel: in WebKit the page behind may have given its
      // scrollbar's 10 px to the viewer meanwhile.
      const expectFitted = async () => {
        await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeLessThan(fitted + 11)
        expect(await pages.evaluate((column) => column.scrollWidth - column.clientWidth)).toBe(0)
      }
      await page.keyboard.type('+')
      await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeGreaterThan(fitted)
      await page.keyboard.type('0')
      await expectFitted()
      if (isPhone(width)) {
        await expect(viewer.getByRole('button', { name: 'Zoom in' })).toHaveCount(0)
      } else {
        await viewer.getByRole('button', { name: 'Zoom out' }).click()
        await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeLessThan(fitted)
        await expect(viewer.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'false')
        await viewer.getByRole('button', { name: 'Fit width' }).click()
        await expectFitted()
      }
      // Nothing scrolls sideways at the fitted width.
      expect(await pages.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)

      // Escape is Back: the viewer closes and the paper's button has the focus again.
      await page.keyboard.press('Escape')
      await expect(viewer).toBeHidden()
      await expect(open).toBeFocused()
      // Back to the agenda does the same.
      await open.press('Enter')
      await viewer.getByRole('button', { name: 'Back to the agenda' }).click()
      await expect(viewer).toBeHidden()
      await expect(open).toBeFocused()
    })
  })
}
