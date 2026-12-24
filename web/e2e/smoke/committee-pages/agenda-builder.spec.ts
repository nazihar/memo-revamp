import { expectNoSidewaysScroll } from '../../director'
import { dhaka } from '../../actions'
import { as, at, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { agendaRow, committeeId, MeetingApi, type Draft } from '../../meetings'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T8: the agenda builder (design §4.5), for the MCC secretary, on a draft meeting four weeks ahead made through the
// API with the committee's standard agenda and one item. Desktop: a drag handle, the purpose and the time on the row,
// and the open item beside the agenda. Phones: one column, no drag, the item over the whole screen. Every move is a
// button in the open item (feature updates, item 30).
for (const width of WIDTHS) {
  test.describe(`the agenda builder at ${String(width)} px`, () => {
    test.use({ role: as.secretary, ...at(width) })

    test('the way back above the title, the steps, the rows, and the open item', async ({ app, page }) => {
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
      // The steps to the members' agenda.
      await expect(page.getByRole('region', { name: 'Steps to publish the agenda' })).toBeVisible()
      const row = page.getByRole('list', { name: 'For decision' }).getByRole('listitem').filter({ hasText: item })
      await expect(row).toContainText('20 min')
      // The page never scrolls sideways.
      await expectNoSidewaysScroll(page, 'the page')

      const drag = page.getByRole('button', { name: `Drag to move: ${item}` })
      if (isPhone(width)) {
        await expect(drag).toHaveCount(0)
        await expect(page.getByRole('button', { name: /^Drag to move: / })).toHaveCount(0)
      } else {
        await expect(drag).toBeVisible()
      }
      await agendaRow(page, item).click()
      // Beside the agenda from 1280 px on, which WebKit counts without the scrollbar: there it is a side sheet.
      const sheet = page.getByRole('dialog', { name: `: ${item}` })
      const open = isPhone(width) ? sheet : page.getByRole('region', { name: `: ${item}` }).or(sheet)
      await expect(open).toBeVisible()
      for (const name of ['Move up', 'Move down', 'Move to another section', 'Remove'])
        await expect(open.getByRole('button', { name, exact: true })).toBeVisible()
      await app.checkA11y()
      await open.getByText('Who can see this: everyone at the meeting').click()
      await expect(open.getByRole('radio', { name: 'Only these people' })).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(open).toBeHidden()
    })
  })
}
