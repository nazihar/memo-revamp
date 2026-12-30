import type { Locator } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { bigPdf } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'
import { networkSettled } from '../../settled'

/**
 * Phase 5 E09 T7: an invitee's review room screens against the real backend (boards R3 and R5).
 *
 * The secretary sets up and opens a Management Credit Committee review room through the API: one matter with its paper,
 * Demo Head of Credit invited. Home's Waiting for you lists it, and opens it: what a sign-off is, one matter left, Read
 * at the matter. A comment is required to comment; the sign-off goes through the step-up and is recorded. Once the
 * secretary closes the room (API), the invitee's page, left open, follows it without a reload: it keeps only their
 * sign-off, the title and the documents gone (review S1).
 *
 * axe runs at each board's states.
 */
interface Meeting {
  id: string
  version: number
  label?: string
}

const MATTER = 'Term loan, Meghna Agro Mills'

/** A local date-time [days] from now at 17:00 in Asia/Dhaka (UTC+06:00 all year), as the rooms API takes it. */
function dhakaDay(days: number): string {
  const day = new Date(Date.now() + 6 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)
  return `${day}T17:00:00`
}

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

test.describe('review rooms: an invitee', () => {
  test.use({ role: 'headCredit' })

  test('finds the room on Home, reads it, signs off with the step-up, and keeps the sign-off once it closes', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const title = `E2E review ${String(Date.now())}`

    // The room through the API, as the secretary: one matter with its paper, Demo Head of Credit invited, opened.
    const me = await myId(page)
    const secretary = await pageAs(browser, 'secretary')
    const api = new MeetingApi(secretary)
    let room: Meeting
    try {
      const mcc = await committeeId(api, 'MCC')
      room = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
        kind: 'REVIEW',
        title,
        timeZone: 'Asia/Dhaka',
        closesAt: dhakaDay(3),
      })
      let draft = await api.send<Draft>(`/meetings/${room.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections[0]
      if (!section) throw new Error('no section For review')
      draft = await api.send<Draft>(
        `/meetings/${room.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title: MATTER, purpose: 'DECISION' },
        { version: draft.version },
      )
      const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === MATTER)
      if (!item) throw new Error('no matter')
      const file = await api.upload(room.id, 'credit-memo.pdf', bigPdf(2, 100))
      await api.send(
        `/meetings/${room.id}/agenda/items/${item.id}/papers`,
        { fileId: file },
        { version: draft.version },
      )
      await api.send(`/meetings/${room.id}/invitees`, { userIds: [me] })
      room = await api.get<Meeting>(`/meetings/${room.id}`)
      room = await api.send<Meeting>(
        `/meetings/${room.id}/open-room`,
        { closesAt: dhakaDay(3) },
        { version: room.version },
      )
    } finally {
      await secretary.context().close()
    }
    const label = room.label ?? ''
    expect(label).toMatch(/^MCC R\d+\/\d{4}$/)

    // Home: among what waits for them, with when it closes.
    await app.visit('/#home-waiting')
    const row = page.getByRole('region', { name: 'Waiting for you' }).getByRole('listitem').filter({ hasText: title })
    await expect(row).toContainText('Review')
    await expect(row).toContainText(/Closes /)
    await networkSettled(page)
    await checkPageA11y(page)
    await press(row.getByRole('link', { name: title }))

    // R3: the room as its invitee sees it.
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByText(/^Read each matter and sign off: Approve, Comment or Decline\./)).toBeVisible()
    await expect(page.getByText(/^You have 1 matter to sign off on, by /)).toBeVisible()
    await expect(page.getByText('You have not signed off on this matter yet.')).toBeVisible()
    const read = page.getByRole('link', { name: /^Read credit-memo/ })
    expect(await read.getAttribute('href')).toContain(`/meetings/${room.id}?copy=mine&item=`)
    await expect(page.getByRole('tab', { name: 'Sign-offs' })).toHaveCount(0)
    await networkSettled(page)
    await checkPageA11y(page)

    // Sign off: Comment asks for the comment; then the step-up.
    await press(page.getByRole('button', { name: 'Sign off on matter 1' }))
    const dialog = page.getByRole('dialog', { name: 'Sign off on matter 1' })
    await expect(dialog).toContainText(`${MATTER} · revision 1`)
    // No choice is made for them (review S4); the step-up's Continue only when the policy asks for it (S3).
    await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0)
    const submit = dialog.getByRole('button', { name: /^(Continue|Sign off)$/ })
    await dialog.getByRole('radio', { name: /^Comment/ }).click()
    await press(submit)
    await expect(dialog.getByText('Write a comment.')).toBeVisible()
    await checkPageA11y(page)
    await dialog.getByRole('textbox', { name: /^Comment/ }).fill('Ask for the latest stock report.')
    await press(submit)
    const recorded = page.getByText('Your sign-off on matter 1 is recorded.')
    await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), recorded)
    await expect(recorded).toBeVisible()
    await expect(page.getByText(/^You commented on revision 1, /)).toBeVisible()
    await expect(page.getByText('You have signed off on every matter.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Change your sign-off on matter 1' })).toBeVisible()

    // Closed by the secretary: the documents go; the sign-off stays.
    const closer = await pageAs(browser, 'secretary')
    try {
      const closing = new MeetingApi(closer)
      const now = await closing.get<Meeting>(`/meetings/${room.id}`)
      await closing.send(`/meetings/${room.id}/close-room`, {}, { version: now.version })
    } finally {
      await closer.context().close()
    }
    // The page stays open: the live hint (or the summary's poll) brings the close in.
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible({ timeout: 90_000 })
    await networkSettled(page)
    await expect(page.getByText(title)).toHaveCount(0)
    expect(await page.title()).not.toContain(title)
    await expect(
      page.getByText(/^This room closed on .*\. Its documents are no longer available to you\.$/),
    ).toBeVisible()
    const mine = page.getByRole('list', { name: 'Your sign-offs' })
    await expect(mine).toContainText('Matter 1')
    await expect(mine).toContainText(/Commented on revision 1, /)
    await expect(page.getByRole('link', { name: /^Read / })).toHaveCount(0)
    await checkPageA11y(page)
  })
})
