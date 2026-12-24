import type { Page } from '@playwright/test'
import { expectNoSidewaysScroll } from '../director'
import { chooseOption } from '../choose'
import { triageMenu } from '../cycle'
import { expect, test } from '../fixtures'
import { pdf } from '../legacy'
import {
  agendaRow,
  checkPageA11y,
  creditProposalToCommittee,
  dayFromNow,
  leaveMemoDocumentOut,
  openAgendaItem,
  publishAgenda,
} from '../meetings'
import { chooseLanguage } from '../preferences'
import { pageAs } from '../roles'

/**
 * The E03 secretary's journey (test plan T6–T8, flows N, O and Q): a credit proposal above the committee threshold
 * waits for the Management Credit Committee; its secretary accepts it, schedules a meeting, starts the agenda from the
 * committee's standard agenda and places the paper from the tray. With the keyboard only, an item is added inside a
 * section, moved to another one and made a sub-item, and a paper is uploaded. The secretary asks the committee's chair
 * (Demo Director), who agrees the agenda in the app; the secretary publishes it, replaces the paper and publishes the
 * change with a note. axe finds nothing
 * serious in English or Arabic.
 */
/** What the builder said last to a screen reader (its polite live region). */
function said(page: Page) {
  return page.locator('main p[role="status"][aria-live="polite"]').first()
}

test.describe('as the company secretary', () => {
  // Wide enough for the item's panel beside the agenda in every browser (WebKit leaves its scrollbar out of the 1280 px).
  test.use({ role: 'secretary', viewport: { width: 1440, height: 900 } })

  test('schedules a meeting, builds its agenda with the keyboard and publishes two revisions', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const subject = `E2E agenda ${stamp}`
    const meetingTitle = `E2E credit meeting ${stamp}`
    const noting = `E2E noting paper ${stamp}`
    await creditProposalToCommittee(browser, subject)

    // Accept the paper from the committee's Papers tab.
    await page.goto('/committees')
    await page.getByRole('link', { name: 'Management Credit Committee' }).click()
    await page.getByRole('tab', { name: /^Papers/ }).press('Enter')
    const triage = triageMenu(page, subject)
    await triage.focus()
    await triage.press('Enter')
    await page.getByRole('menuitem', { name: 'Accept', exact: true }).press('Enter')
    const accept = page.getByRole('dialog', { name: 'Accept the paper' })
    await accept.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
    await expect(page.getByText('Paper accepted.')).toBeVisible()

    // Schedule a meeting four weeks ahead, well before its paper deadline.
    await page.getByRole('tab', { name: 'Meetings' }).press('Enter')
    await page.getByRole('link', { name: 'Schedule a meeting' }).click()
    const sheet = page.getByRole('region', { name: 'New meeting of Management Credit Committee' })
    await sheet.getByRole('textbox', { name: /^Title/ }).fill(meetingTitle)
    await sheet.getByLabel(/^Date/).fill(dayFromNow(28))
    await sheet.getByLabel(/^From/).fill('14:00')
    await sheet.getByLabel(/^To/).fill('16:00')
    await sheet.getByRole('radio', { name: 'In person' }).check()
    await sheet.getByRole('textbox', { name: /^Where/ }).fill('Credit Committee Room')
    await app.checkA11y()
    await sheet.getByRole('button', { name: 'Schedule' }).click()
    await expect(page.getByText('Meeting scheduled. The members can see it now.')).toBeVisible()
    // The new meeting's page opens; its Back returns to the committee's Meetings tab.
    await expect(page.getByRole('heading', { level: 1, name: meetingTitle })).toBeVisible()
    await page.getByRole('link', { name: 'Back to Management Credit Committee' }).click()

    // The tab is in the address. At 400 % zoom (320 CSS pixels wide) the meetings list is cards, not a table (the
    // DataTable's phone mode, redesign E02 T5), and the page does not scroll sideways (WCAG 1.4.10).
    await expect(page).toHaveURL(/[?&]tab=meetings\b/)
    await page.setViewportSize({ width: 320, height: 800 })
    // The list shows ten at a time, soonest first; on a stack where other specs scheduled MCC meetings (the board book
    // specs schedule theirs in the coming weeks too), this one may be in a later batch: Show more until it is listed.
    const scheduled = page
      .getByRole('list', { name: 'Meetings of Management Credit Committee' })
      .getByRole('listitem')
      .filter({ hasText: meetingTitle })
    await expect(async () => {
      if (!(await scheduled.isVisible()))
        await page.getByRole('button', { name: 'Show more' }).click({ timeout: 2_000 })
      await expect(scheduled).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    await expectNoSidewaysScroll(page, 'the page')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('link', { name: meetingTitle }).click()
    await page.getByRole('link', { name: 'Agenda builder', exact: true }).click()
    const builder = page.url()

    // Start from the committee's standard agenda and place the paper from the tray.
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(agendaRow(page, 'Welcome and apologies')).toBeVisible()
    const place = page
      .getByRole('listitem')
      .filter({ hasText: subject })
      .getByRole('button', { name: /^Add to agenda: / })
    await place.focus()
    await place.press('Enter')
    await expect(agendaRow(page, subject)).toBeVisible()
    // Once the builder has said where it went, the rows have stopped moving.
    await expect(said(page)).toHaveText(/added at position 1 in For decision\.$/)
    await checkPageA11y(page)

    // The smoke stack has no document converter, so the memo's Word document has no PDF for members and would refuse
    // the publication (PAPER_NOT_READABLE): the secretary leaves it out of the pack, which keeps it with the memo.
    let panel = await openAgendaItem(page, subject)
    await leaveMemoDocumentOut(page, panel)
    // The paper's own menu went with it: focus stays in the panel, on the heading of the papers (none is left).
    await expect(panel.getByRole('heading', { name: 'Papers', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()

    // An item of the builder's own, typed inside For noting: a title and Enter, nothing else.
    const typing = page.getByRole('combobox', { name: 'Title of the new item in For noting' })
    if (!(await typing.isVisible())) await page.getByRole('button', { name: 'Add item to For noting' }).press('Enter')
    await typing.fill(noting)
    await typing.press('Enter')
    await expect(agendaRow(page, noting)).toBeVisible()
    await expect(typing).toBeFocused()

    // With the keyboard: to For decision, then a sub-item of the credit paper above it.
    panel = await openAgendaItem(page, noting)
    await panel.getByRole('button', { name: 'Move to another section' }).press('Enter')
    const moving = page.getByRole('dialog', { name: noting })
    await chooseOption(moving.getByRole('combobox', { name: /^Section/ }), 'For decision')
    await moving.getByRole('radio', { name: 'At the end' }).check()
    // On PR #408 CI an Enter sent while the dialog was still settling after the section list and the radio went
    // elsewhere, and nothing moved (no request in the trace). Press until the dialog closes: once it has, Move is gone,
    // so the item cannot move twice.
    await expect(async () => {
      await moving.getByRole('button', { name: 'Move' }).press('Enter', { timeout: 1_000 })
      await expect(moving).toBeHidden({ timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    await expect(said(page)).toContainText(`, ${noting}, moved to position 2 in For decision.`)
    await panel.locator('summary').filter({ hasText: 'More: note' }).press('Enter')
    await panel.getByRole('button', { name: `Make it a sub-item of “${subject}”` }).press('Enter')
    await expect(said(page)).toHaveText(`${noting} is now sub-item 1 of ${subject}.`)
    await expect(page.getByRole('list', { name: `Sub-items of ${subject}` })).toContainText(noting)

    // A paper on it, in the open item.
    await panel.getByLabel('Add papers').setInputFiles({
      name: 'noting.pdf',
      mimeType: 'application/pdf',
      buffer: pdf('Noting paper, version 1'),
    })
    await expect(panel.getByRole('list', { name: 'Papers', exact: true })).toContainText('noting.pdf')
    await app.checkA11y()

    // The secretary asks the chair, who gets a notice and agrees the agenda in the app.
    const steps = page.getByRole('region', { name: 'Steps to publish the agenda' })
    await steps.getByRole('button', { name: 'Ask the chair', exact: true }).press('Enter')
    await expect(steps).toContainText('Demo Director was asked on')
    const chair = await pageAs(browser, 'director')
    await chair.goto(builder)
    await chair.getByRole('button', { name: 'Agree the agenda' }).click()
    await chair
      .getByRole('alertdialog', { name: 'Agree the agenda?' })
      .getByRole('button', { name: 'Agree the agenda' })
      .click()
    await expect(chair.getByText('You agreed the agenda.').first()).toBeAttached()
    await chair.context().close()

    // The members' agenda.
    await page.reload()
    await publishAgenda(page, { check: () => app.checkA11y() })
    await expect(steps).toContainText('Members see the agenda as it is here.')

    // Replace the paper, and publish the change with a note.
    panel = await openAgendaItem(page, noting)
    await panel.getByRole('button', { name: 'Actions for the paper noting.pdf' }).press('Enter')
    await page.getByRole('menuitem', { name: 'Replace with a new version', exact: true }).press('Enter')
    await page.getByLabel('New version').setInputFiles({
      name: 'noting.pdf',
      mimeType: 'application/pdf',
      buffer: pdf('Noting paper, version 2'),
    })
    await expect(said(page)).toHaveText('Paper replaced.')
    await page.keyboard.press('Escape')
    await expect(steps).toContainText('Members don’t see 1 change yet')
    await publishAgenda(page, {
      again: true,
      note: 'Updated noting paper',
      check: (publishing) => expect(publishing.getByRole('list')).toContainText('Paper replaced'),
    })

    // At 400 % zoom (320 CSS pixels wide) the builder and its tray do not scroll sideways (WCAG 1.4.10).
    await page.setViewportSize({ width: 320, height: 800 })
    await expect(agendaRow(page, noting)).toBeVisible()
    await expectNoSidewaysScroll(page, 'the page')
    await page.setViewportSize({ width: 1440, height: 900 })

    // The builder in Arabic, right to left.
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await checkPageA11y(page)
    await chooseLanguage(page, 'English')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  })
})
