import { dhaka } from '../actions'
import { as, at, isPhone, WIDTHS } from '../committee-pages'
import { expect, test } from '../fixtures'
import { committeeId, MeetingApi, type Draft } from '../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task appends a block for its pages. Append, don't reorder.
 */

// E09 T1: the gallery's Committee room, the committee pages' shared look.
for (const width of WIDTHS) {
  test.describe(`the committee room in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('the room size, the quorum line, cards as lines, the Triage menu and a long form in a side sheet', async ({
      app,
      page,
    }) => {
      await app.visit('/patterns')
      const room = page.getByRole('region', { name: 'Committee room' })
      await room.scrollIntoViewIfNeeded()
      // 17 px from 640 px, 16 on phones; the quorum in words, not by colour alone.
      await expect(room.getByText(/^The committee is asked/)).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')
      await expect(room.getByText('Quorate — 5 of 7 present, 4 needed.')).toBeVisible()
      await expect(room.getByText('Due soon', { exact: true })).toBeVisible()

      if (isPhone(width)) {
        // A card's numbered lines: "ALCO · Management", then "Chair: Amina Rahman · 9 members".
        const card = room.getByRole('list', { name: 'Committees' }).getByRole('listitem').first()
        await expect(card.locator('[data-row-title]')).toHaveText('Asset Liability Committee')
        await expect(card.locator('[data-phone-line="1"] > *')).toHaveText(['ALCO', 'Management'])
        await expect(card.locator('[data-phone-line="2"] > *')).toHaveText(['Chair: Amina Rahman', '9 members'])
      } else {
        const table = room.getByRole('table', { name: 'Committees' })
        await expect(table.getByRole('columnheader')).toHaveText(['Committee', 'Code', 'Type', 'Chair', 'Members'])
      }

      // The menu from words: a menu named by its trigger on desktop, a bottom sheet titled by it on phones.
      const triage = room.getByRole('button', { name: 'Triage P-2026-014' })
      await expect(triage).toHaveText('Triage')
      await triage.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: 'Triage P-2026-014' })
        : page.getByRole('menu', { name: 'Triage P-2026-014' })
      await expect(menu).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(triage).toBeFocused()

      // A long form: a side sheet at the end on desktop, a bottom sheet on phones.
      await room.getByRole('button', { name: 'Record a declaration' }).click()
      const sheet = page.getByRole('dialog', { name: 'Record a declaration' })
      await expect(sheet).toBeVisible()
      if (!isPhone(width)) {
        // At the end side: the right in English.
        const box = await sheet.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(width, 0)
        expect(box?.width).toBeLessThan(width)
      }
      await app.checkA11y()
      await sheet.getByRole('textbox', { name: /The interest/ }).fill('Director of the borrower’s parent company')
      await sheet.getByRole('button', { name: 'Record' }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByText('Recorded.')).toBeVisible()
    })
  })
}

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
      await expect(page.getByText('Draft · not published yet')).toBeVisible()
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
      for (const name of ['Move up', 'Move to position…']) await expect(menu.getByRole(command, { name })).toBeVisible()
      await app.checkA11y()
      await menu.getByRole(command, { name: 'Who can see this…' }).click()

      const sheet = page.getByRole('dialog', { name: `· ${item}` })
      await expect(sheet.getByRole('radio', { name: 'Only these people' })).toBeVisible()
      await expect(sheet.getByText(/from the next release/)).toHaveCount(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    })
  })
}
