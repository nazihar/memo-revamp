import type { Page } from '@playwright/test'
import { dhaka } from '../../actions'
import { expect, test } from '../../fixtures'
import { agendaRow, committeeId, MeetingApi, openAgendaItem, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Feature updates, item 30: the agenda builder for someone who is not technical. The owner's firm requirement first:
 * adding an item inside a section takes a title and Enter, and the box stays for the next one. Then the item beside the
 * agenda, whose changes save by themselves and are taken back with Undo; the purpose and the time on the row; and the
 * three steps, where asking the chair sends them a notice.
 */

/** A meeting of the credit committee four weeks ahead, with its standard agenda. */
async function meetingWithAgenda(page: Page, title: string): Promise<string> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  const meeting = await api.send<{ id: string }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: dhaka(28 * 24 * 60),
    endsAt: dhaka(28 * 24 * 60 + 90),
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Credit Committee Room, Level 9',
  })
  await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  return meeting.id
}

test.describe('item 30: the agenda builder', () => {
  test.use({ role: 'secretary' })

  test('adds items inside a section, changes one beside the agenda, and asks the chair, who gets a notice', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(120_000)
    const title = `E2E item 30 ${String(Date.now())}`
    const meetingId = await meetingWithAgenda(page, title)
    await page.setViewportSize({ width: 1440, height: 900 })
    await app.visit(`/meetings/${meetingId}/agenda`)

    // An empty section shows its box at once; two items, a title and Enter each.
    const box = page.getByRole('combobox', { name: 'Title of the new item in For decision' })
    await box.fill('Term loan, Delta Textiles')
    await expect(page.getByRole('option', { name: 'Add “Term loan, Delta Textiles” as a new item' })).toBeVisible()
    await app.checkA11y()
    await box.press('Enter')
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('')
    await box.pressSequentially('Overdraft renewal, Meghna Agro')
    await box.press('Enter')
    const decisions = page.getByRole('list', { name: 'For decision', exact: true }).getByRole('listitem')
    await expect(decisions).toHaveCount(2)
    // The section's usual purpose came with it; nothing else was asked.
    await expect(decisions.first().getByRole('button', { name: /^For decision: purpose of/ })).toBeVisible()
    await box.press('Escape')

    // A section with items has its own button.
    await page.getByRole('button', { name: 'Add item to For decision' }).click()
    await expect(box).toBeFocused()
    await box.fill('Not this one')
    await box.press('Escape')

    // The time, on the row.
    await page.getByRole('button', { name: 'Set the time of Term loan, Delta Textiles' }).click()
    await page.getByRole('menuitem', { name: '30 min', exact: true }).click()
    await expect(page.getByRole('button', { name: '30 min: time for Term loan, Delta Textiles' })).toBeVisible()

    // Beside the agenda: a change saves by itself, and Undo takes it back.
    const panel = await openAgendaItem(page, 'Overdraft renewal, Meghna Agro')
    const bar = page.getByRole('toolbar', { name: 'Agenda actions' })
    await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Overdraft renewal, Meghna Agro Ltd')
    await page.keyboard.press('Tab')
    await expect(agendaRow(page, 'Overdraft renewal, Meghna Agro Ltd')).toBeVisible()
    await expect(bar).toContainText('All changes saved')
    await app.checkA11y()
    await bar.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(agendaRow(page, 'Overdraft renewal, Meghna Agro')).toBeVisible()
    await panel.getByRole('button', { name: 'Move up', exact: true }).click()
    await expect(decisions.first()).toContainText('Overdraft renewal, Meghna Agro')

    // All of it is on the server.
    await page.reload()
    await expect(decisions.first()).toContainText('Overdraft renewal, Meghna Agro')
    await expect(decisions.last()).toContainText('30 min')

    // Step 2: asking the chair stores when, and sends them a notice that opens the builder.
    const steps = page.getByRole('region', { name: 'Steps to publish the agenda' })
    await steps.getByRole('button', { name: 'Ask the chair', exact: true }).click()
    await expect(steps).toContainText(/Demo Director was asked on \d+ \w+/)
    await expect(steps.getByRole('button', { name: 'Ask the chair', exact: true })).toHaveCount(0)
    const chair = await pageAs(browser, 'director')
    try {
      await expect(async () => {
        await chair.goto('/notifications')
        await expect(
          chair
            .getByRole('main')
            .getByText(/^The agenda of Management Credit Committee on .+ is waiting for you to agree it/)
            .first(),
        ).toBeVisible({
          timeout: 2_000,
        })
      }).toPass({ timeout: 20_000 })
      await chair.goto(`/meetings/${meetingId}/agenda`)
      const theirs = chair.getByRole('region', { name: 'Steps to publish the agenda' })
      await expect(theirs).toContainText('Waiting for you')
      await expect(theirs.getByRole('button', { name: 'Agree the agenda' })).toBeVisible()
      // The chair reads the agenda; the secretary's buttons are not theirs.
      await expect(chair.getByRole('button', { name: /^Add item to/ })).toHaveCount(0)
    } finally {
      await chair.context().close()
    }
  })

  test('on a phone: an item added in a section and opened over the whole screen', async ({ app, page }) => {
    const meetingId = await meetingWithAgenda(page, `E2E item 30 phone ${String(Date.now())}`)
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit(`/meetings/${meetingId}/agenda`)
    const box = page.getByRole('combobox', { name: 'Title of the new item in For decision' })
    await box.fill('Term loan, Delta Textiles')
    await box.press('Enter')
    await expect(box).toBeFocused()
    await box.press('Escape')
    await agendaRow(page, 'Term loan, Delta Textiles').click()
    const open = page.getByRole('dialog', { name: ': Term loan, Delta Textiles' })
    await open.getByRole('button', { name: /^Set the time of/ }).click()
    await page.getByRole('button', { name: '20 min', exact: true }).click()
    await expect(open.getByRole('button', { name: /^20 min: time for/ })).toBeVisible()
    await app.checkA11y()
    await open.getByRole('button', { name: 'Back to the agenda' }).click()
    await expect(open).toBeHidden()
    await expect(page.getByRole('list', { name: 'For decision', exact: true })).toContainText('20 min')
    const next = page.getByRole('toolbar', { name: 'Next step' })
    await next.getByRole('button', { name: 'Ask the chair', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Steps to publish the agenda' })).toContainText('Step 2 of 3')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    )
    await app.checkA11y()
  })
})
