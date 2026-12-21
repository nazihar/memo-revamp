import type { Locator, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { meetingWithPaper } from '../../books'
import { chooseDirectorMode, circulateForBrc, expectDirectorFrame, places, scrollsSideways } from '../../director'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { committeeId, MeetingApi } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E08 T6: the director's cycle, as Demo Board Member in director mode (on by default for them), with the
 * keyboard where a director would use it, at 1280 px:
 * - Home: "Waiting for you" asks them to reply to a Board Risk Committee meeting the secretary scheduled and published
 *   through the API (one paper); they answer Yes, in person from the row.
 * - Board books: Open the book opens their own copy; they add a note from the keyboard.
 * - Home again: Vote on a circular resolution the secretary circulated; on the circulation the vote's confirmation
 *   reflows at 1280, 1024, 640 and 320 px; they vote For (a fresh code when asked).
 * - My actions: the demo's audit committee action (`DemoActionsSeeder`, BAC A1) with Open, whose page is in the director
 *   frame and reflows at each width; then a resolution of the Board Risk Committee, the same.
 * Signing: the demo has no record for Demo Board Member to sign (the Board Risk Committee's held minutes are still in
 * comment), so the second test signs nothing and opens the sign dialog as Demo Director (director mode chosen) on the
 * Management Credit Committee's held record (`DemoSigningSeeder`): Sign from Votes and signatures opens the minutes,
 * the dialog reflows at each width, Cancel. The record is made by the document server: on a stack without one (the PR
 * stage's smoke, a lane's own backend) nothing waits and the test skips; it runs in the nightly's legs on the stack with
 * ONLYOFFICE and on the local stack. sign-minutes.spec.ts signs the record itself; once signed, this test skips too.
 */

const WIDTHS = [1280, 1024, 640, 320] as const
const AUDITOR_LETTER = "Agree with the external auditor the points of this year's management letter"

async function press(target: Locator) {
  await target.focus()
  await target.press('Enter')
}

/** At each width, nothing scrolls sideways (WCAG 1.4.10 at 320 px); back at 1280 px. */
async function reflows(page: Page, what: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    await expect
      .poll(() => scrollsSideways(page), { message: `${what} scrolls sideways at ${String(width)} px` })
      .toBe(false)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}

interface Mine {
  state: 'NONE' | 'PREPARING' | 'READY'
}

test.describe("the director's cycle (E08 T6)", () => {
  test.use({ role: 'boardMember', viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })
  test.afterEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('Home, reply, the book and a note, a vote, My actions and a resolution', async ({ app, page, browser }) => {
    test.setTimeout(600_000)
    const stamp = String(Date.now())
    const secretary = await pageAs(browser, 'secretary')
    const office = new MeetingApi(secretary)
    const api = new MeetingApi(page)
    let meetingId = ''
    let resolutionId: string | undefined
    try {
      const { id, draft } = await meetingWithPaper(office, `E2E director cycle ${stamp}`)
      meetingId = id
      await office.send(`/meetings/${id}/agenda/publish`, {}, { version: draft.version })
      const brc = await committeeId(office, 'BRC')
      const register = await office.get<{ entries: { id: string }[] }>(`/forums/${brc}/resolutions`)
      resolutionId = register.entries[0]?.id
    } finally {
      await secretary.context().close()
    }
    const circular = `E2E director cycle circular ${stamp}`
    await circulateForBrc(browser, circular)
    const meeting = await api.get<{ label?: string | null }>(`/meetings/${meetingId}`)
    const label = meeting.label ?? ''
    expect(label).toMatch(/^BRC \d+\/\d{4}$/)

    await test.step('Home: reply from "Waiting for you"', async () => {
      await app.visit('/')
      await expectDirectorFrame(page)
      const waiting = page.getByRole('list', { name: 'Waiting for you' })
      const reply = waiting
        .getByRole('listitem')
        .filter({ hasText: `Will you attend Board Risk Committee — ${label}?` })
      await expect(reply).toBeVisible({ timeout: 30_000 })
      await assertNoA11yViolations(page)
      await press(reply.getByRole('button', { name: 'Yes, in person' }))
      await expect(page.getByText('Your answer is saved.')).toBeVisible()
      await expect(reply).toHaveCount(0)
    })

    await test.step('Board books: open the own copy and add a note from the keyboard', async () => {
      await expect
        .poll(async () => (await api.get<Mine>(`/meetings/${meetingId}/book/mine`)).state, {
          timeout: 300_000,
          intervals: [2_000],
        })
        .toBe('READY')
      await press(places(page).getByRole('link', { name: 'Board books' }))
      await expect(page.getByRole('heading', { level: 1, name: 'Board books' })).toBeVisible()
      await press(
        page
          .getByRole('list', { name: 'Coming up' })
          .getByRole('link', { name: `Open the book of Board Risk Committee — ${label}` }),
      )
      await expect(page).toHaveURL(/[?&]copy=mine(&|$)/)
      const viewer = page.getByRole('dialog', { name: /^Board book · / })
      await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText(/ · Copy [0-9A-Z]{8}/, {
        timeout: 30_000,
      })
      const tools = viewer.getByRole('group', { name: 'Mark the page' })
      await press(tools.getByRole('button', { name: 'Note', exact: true }))
      await press(viewer.getByRole('button', { name: 'Add a note to this page' }))
      const fresh = viewer.getByRole('button', {
        name: /^New note at the top right of page \d+\. Arrow keys move it\.$/,
      })
      await expect(fresh).toBeFocused()
      const notePage = /page (\d+)\./.exec((await fresh.getAttribute('aria-label')) ?? '')?.[1] ?? '1'
      await page.keyboard.press('Enter')
      const card = viewer.getByRole('dialog', { name: `Your note · page ${notePage}` })
      await expect(card.getByRole('textbox', { name: 'Your note' })).toBeFocused()
      await page.keyboard.type('Ask about the liquidity buffer')
      await press(card.getByRole('button', { name: 'Save' }))
      await expect(
        viewer.getByRole('button', { name: `Your note on page ${notePage}: Ask about the liquidity buffer` }),
      ).toBeFocused()
      await assertNoA11yViolations(page)
      await viewer.getByRole('button', { name: 'Back to the meeting' }).click()
      await expect(viewer).toBeHidden()
      await expectDirectorFrame(page)
    })

    await test.step('Home: vote on the circular resolution; the confirmation reflows', async () => {
      await press(places(page).getByRole('link', { name: 'Home' }))
      const vote = page
        .getByRole('list', { name: 'Waiting for you' })
        .getByRole('listitem')
        .filter({ hasText: circular })
      await expect(vote).toBeVisible({ timeout: 30_000 })
      await press(vote.getByRole('link', { name: /^Vote on / }))
      await expect(page.getByRole('heading', { level: 1 })).toContainText(circular)
      await expectDirectorFrame(page)
      await press(page.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: /^Vote For on / }))
      const confirm = page.getByRole('dialog', { name: 'You are voting For' })
      await expect(confirm).toContainText('You cannot change your vote.')
      await reflows(page, 'the vote confirmation')
      await assertNoA11yViolations(page)
      await press(confirm.getByRole('button', { name: 'For', exact: true }))
      const recorded = page.getByText(/^Your vote on item \d+ is recorded\.$/)
      await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), recorded)
      await expect(recorded).toBeVisible()
    })

    await test.step('My actions: the audit committee action opens in the frame and reflows', async () => {
      await press(places(page).getByRole('link', { name: 'My actions' }))
      await expect(page.getByRole('heading', { level: 1, name: 'My actions' })).toBeVisible()
      const open = page.getByRole('link', { name: `Open ${AUDITOR_LETTER}` })
      await expect(open).toBeVisible({ timeout: 20_000 })
      await press(open)
      await expect(page).toHaveURL(/\/actions\/[0-9a-f-]+$/)
      await expect(page.getByRole('heading', { level: 1 })).toContainText(AUDITOR_LETTER)
      await expectDirectorFrame(page)
      await reflows(page, 'the action')
      await assertNoA11yViolations(page)
    })

    await test.step('a resolution of the Board Risk Committee in the frame, reflowing', async () => {
      expect(resolutionId, 'the demo gives the Board Risk Committee a resolution').toBeDefined()
      await app.visit(`/resolutions/${String(resolutionId)}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectDirectorFrame(page)
      await reflows(page, 'the resolution')
      await assertNoA11yViolations(page)
    })
  })
})

test.describe('the sign dialog in director mode (E08 T6)', () => {
  test.use({ role: 'director', viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'ON')
  })
  test.afterEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('Sign opens the minutes; the dialog reflows at each width; Cancel', async ({ app, page }) => {
    test.setTimeout(120_000)
    const api = new MeetingApi(page)
    const waiting = () =>
      api
        .get<{ items: { subject: { kind: string } }[] }>('/me/signatures?state=WAITING')
        .then((p) => p.items.filter((i) => i.subject.kind === 'MINUTES_RECORD').length)
    await expect
      .poll(waiting, { timeout: 60_000 })
      .toBeGreaterThan(0)
      .catch(() => undefined)
    test.skip((await waiting()) === 0, 'no minutes record waits for Demo Director on this stack')

    await app.visit('/director/votes')
    await expectDirectorFrame(page)
    await press(
      page
        .getByRole('list', { name: 'Signatures waiting' })
        .getByRole('link', { name: /^Sign / })
        .first(),
    )
    await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]+\/minutes$/)
    await expectDirectorFrame(page)
    const card = page.getByRole('region', { name: 'Signatures' })
    const sign = card.getByRole('button', { name: 'Sign the minutes' })
    await expect(sign).toBeVisible({ timeout: 20_000 })
    await press(sign)
    const dialog = page.getByRole('dialog', { name: 'Sign the minutes record' })
    await expect(dialog).toContainText(/You are signing version \d+ of the minutes record/)
    await reflows(page, 'the sign dialog')
    await assertNoA11yViolations(page)
    await press(dialog.getByRole('button', { name: 'Cancel' }))
    await expect(dialog).toBeHidden()
    await expect(sign).toBeVisible()
  })
})
