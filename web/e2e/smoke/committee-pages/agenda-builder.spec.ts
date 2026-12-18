import { dhaka } from '../../actions'
import { as, at, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { committeeId, MeetingApi, type Draft } from '../../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T8: the agenda builder (design §4.5), for the MCC secretary, on a draft meeting four weeks ahead made through the
// API with the committee's standard agenda and one item. Desktop: a drag handle and a ⋯ menu per row. Phones: one
// column, no drag, every move in the ⋯ menu as a bottom sheet titled by the row. The item sheet's Who can see this has
// no "from the next release" line (E09-D15).
for (const width of WIDTHS) {
  test.describe(`the agenda builder at ${String(width)} px`, () => {
    test.use({ role: as.secretary, ...at(width) })

    test('the way back above the title, the status box, the rows with their menus, and the item sheet', async ({
      app,
      page,
    }) => {
      const item = `E2E agenda builder ${String(width)} ${String(Date.now())}`
      const api = new MeetingApi(page)
      const mcc = await committeeId(api, 'MCC')
      const meeting = await api.send<{ id: string }>(`/forums/${mcc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E agenda builder ${String(width)}`,
        startsAt: dhaka(28 * 24 * 60),
        endsAt: dhaka(28 * 24 * 60 + 90),
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Credit Committee Room, Level 9',
      })
      const draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')?.id
      if (!section) throw new Error('no section For decision')
      await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section, title: item, purpose: 'DECISION', minutes: 20 },
        { version: draft.version },
      )

      await app.visit(`/meetings/${meeting.id}/agenda`)
      const back = page.getByRole('link', { name: 'Back to the meeting' })
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toHaveText(/^Agenda: /)
      // Above the title (E03, Rules §5).
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await title.boundingBox())?.y ?? 0)
      // The state beside the title, and where the agenda stands in the banner (the Agenda board, 2026-12-16).
      await expect(page.locator('[data-slot=badge]').filter({ hasText: 'Not published yet' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Where the agenda stands' })).toBeVisible()
      const row = page.getByRole('list', { name: 'For decision' }).getByRole('listitem').filter({ hasText: item })
      await expect(row).toContainText('20 min')
      // The page never scrolls sideways.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)

      const drag = page.getByRole('button', { name: `Drag to move: ${item}` })
      const actions = page.getByRole('button', { name: `Actions for ${item}` })
      if (isPhone(width)) {
        await expect(drag).toHaveCount(0)
        await expect(page.getByRole('button', { name: /^Drag to move: / })).toHaveCount(0)
      } else {
        await expect(drag).toBeVisible()
      }
      await actions.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: `Actions for ${item}` })
        : page.getByRole('menu', { name: `Actions for ${item}` })
      await expect(menu).toBeVisible()
      const command = isPhone(width) ? 'button' : 'menuitem'
      for (const name of ['Move up', 'Move to position']) await expect(menu.getByRole(command, { name })).toBeVisible()
      await app.checkA11y()
      await menu.getByRole(command, { name: 'Who can see this', exact: true }).click()

      const sheet = page.getByRole('dialog', { name: `· ${item}` })
      await expect(sheet.getByRole('radio', { name: 'Only these people' })).toBeVisible()
      await expect(sheet.getByText(/from the next release/)).toHaveCount(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    })
  })
}
