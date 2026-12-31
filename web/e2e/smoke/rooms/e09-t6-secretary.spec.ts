import type { Locator } from '@playwright/test'
import { bigPdf } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, MeetingApi, type Draft } from '../../meetings'
import { networkSettled } from '../../settled'

/**
 * Phase 5 E09 T6: the secretary's review room screens against the real backend (boards R1, R2 and R4).
 *
 * From the Management Credit Committee's Review rooms tab the secretary creates a draft room, adds a matter and invites
 * Demo Head of Credit off the committee's list ("Before it opens" follows each step). Open the room is refused while the
 * matter has no paper; with one added through the API it opens, numbered, on the sign-offs: one pending. The secretary
 * reminds those pending, extends the room by an hour and closes it now; the tracker is final.
 *
 * axe runs at each board's states.
 */
const MATTER = 'Working capital renewal, Padma Textiles'

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

test.describe('review rooms: the secretary', () => {
  test.use({ role: 'secretary' })

  test('creates a room, sets it up, opens it, reminds, extends and closes it', async ({ app, page }) => {
    test.setTimeout(300_000)
    const title = `E2E room ${String(Date.now())}`
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')

    // R1: the committee's Review rooms tab, and New review room.
    await app.visit(`/committees/${mcc}?tab=rooms`)
    await networkSettled(page)
    await expect(page.getByRole('tab', { name: /^Open \(\d+\)$/ })).toBeVisible()
    await expect(page.getByText(/^A review room lets invited people read the papers/)).toBeVisible()
    await checkPageA11y(page)
    await press(page.getByRole('button', { name: 'New review room' }))
    const create = page.getByRole('dialog', { name: 'New review room' })
    await create.getByRole('textbox', { name: /^Title/ }).fill(title)
    await checkPageA11y(page)
    await press(create.getByRole('button', { name: 'Create the draft' }))

    // R2: the draft's page, "Before it opens" saying what is missing.
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByText('Draft created. Add its matters and invitees, then open it.')).toBeVisible()
    const meetingId = new URL(page.url()).pathname.split('/').at(-1) ?? ''
    const before = page.getByRole('region', { name: 'Before it opens' })
    await expect(before).toContainText('No matter yet: add one with its papers.')
    await expect(before).toContainText('Nobody invited yet.')
    await networkSettled(page)
    await checkPageA11y(page)

    await press(page.getByRole('button', { name: 'Add a matter' }))
    const add = page.getByRole('dialog', { name: 'Add a matter' })
    await add.getByRole('textbox', { name: /^Title/ }).fill(MATTER)
    await press(add.getByRole('button', { name: 'Add the matter' }))
    await expect(before).toContainText('Matter 1 has no paper. Add one, or remove the matter.')

    await press(page.getByRole('tab', { name: 'Invitees (0)' }))
    await press(page.getByRole('button', { name: 'Invite people' }))
    const invite = page.getByRole('dialog', { name: 'Invite people' })
    await invite.getByRole('checkbox', { name: /Demo Head of Credit/ }).click()
    await checkPageA11y(page)
    await press(invite.getByRole('button', { name: 'Invite' }))
    await expect(page.getByText('Invited.')).toBeVisible()
    await expect(before).toContainText('1 invitee: a committee member.')
    await expect(page.getByRole('table', { name: 'Invitees' })).toContainText('Demo Head of Credit')

    // Open the room, refused while the matter has no paper.
    await press(page.getByRole('button', { name: 'Open the room' }))
    const open = page.getByRole('dialog', { name: 'Open the room?' })
    await expect(open).toContainText('Revision 1 of the matter and its papers is published and numbered.')
    await checkPageA11y(page)
    await press(open.getByRole('button', { name: 'Open the room' }))
    await expect(open.getByText('Each matter needs a paper. Add one, or remove the matter.')).toBeVisible()
    await press(open.getByRole('button', { name: 'Cancel' }))

    // The paper through the API; then it opens.
    const draft = await api.get<Draft>(`/meetings/${meetingId}/agenda/draft`)
    const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === MATTER)
    if (!item) throw new Error('no matter')
    const file = await api.upload(meetingId, 'credit-memo.pdf', bigPdf(2, 100))
    await api.send(
      `/meetings/${meetingId}/agenda/items/${item.id}/papers`,
      { fileId: file },
      { version: draft.version },
    )
    await page.reload()
    await networkSettled(page)
    await expect(before).toContainText('1 matter, with its papers.')
    await press(page.getByRole('button', { name: 'Open the room' }))
    await press(open.getByRole('button', { name: 'Open the room' }))
    await expect(page.getByText(/^MCC R\d+\/\d{4} is open\. The invitee was told\.$/)).toBeVisible()

    // R4: open; its sign-offs.
    const tools = page.getByRole('toolbar', { name: /^Actions for MCC R\d+\/\d{4}$/ })
    await expect(tools.getByRole('button', { name: 'Remind those pending' })).toBeVisible()
    await press(page.getByRole('tab', { name: 'Sign-offs' }))
    await expect(page.getByText('Matter 1: 0 approved, 0 commented, 0 declined, 1 pending.')).toBeVisible()
    await expect(page.getByRole('table', { name: 'Sign-offs by invitee and matter' })).toContainText('Pending')
    const reminders = page.getByRole('region', { name: 'Reminders' })
    await expect(reminders).toContainText('Nobody has been reminded by hand yet.')
    await networkSettled(page)
    await checkPageA11y(page)

    await press(tools.getByRole('button', { name: 'Remind those pending' }))
    const remind = page.getByRole('dialog', { name: 'Remind those pending?' })
    await expect(remind).toContainText('1 person has a matter pending: Demo Head of Credit.')
    await checkPageA11y(page)
    await press(remind.getByRole('button', { name: 'Remind them' }))
    await expect(page.getByText('1 person was reminded.')).toBeVisible()
    await expect(reminders).toContainText(/1 person was reminded at /)

    // Extend by an hour on the room's clock.
    await press(tools.getByRole('button', { name: 'Extend' }))
    const extend = page.getByRole('dialog', { name: /^Extend MCC R\d+\/\d{4}\?$/ })
    await expect(extend).toContainText(/^.*Now: closes .* Dhaka time\./)
    const at = extend.getByRole('textbox', { name: /^At/ })
    const was = await at.inputValue()
    const hour = Number(was.slice(0, 2))
    if (hour >= 23) throw new Error('the room closes at 23:00; the test extends by an hour on the same day')
    await at.fill(`${String(hour + 1).padStart(2, '0')}:00`)
    await checkPageA11y(page)
    await press(extend.getByRole('button', { name: 'Extend' }))
    await expect(page.getByText(/ now closes on .*\. The invitees were told\.$/)).toBeVisible()

    // Close now: final.
    await press(tools.getByRole('button', { name: /^Actions for MCC R\d+\/\d{4}$/ }))
    await press(page.getByRole('menuitem', { name: 'Close now' }))
    const close = page.getByRole('dialog', { name: 'Close the room now?' })
    await expect(close).toContainText('1 invitee has a matter pending.')
    await checkPageA11y(page)
    await press(close.getByRole('button', { name: 'Close the room' }))
    await expect(page.getByText(/ is closed\. Sign-offs are final\.$/)).toBeVisible()
    await expect(page.getByText(/^Closed on .*\. Sign-offs are final\.$/)).toBeVisible()
    await expect(page.getByText('Final: the room has closed.')).toBeVisible()
    await networkSettled(page)
    await checkPageA11y(page)
  })
})
