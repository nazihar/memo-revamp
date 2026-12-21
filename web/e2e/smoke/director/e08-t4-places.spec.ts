import type { Browser, Locator, Page } from '@playwright/test'
import { chooseDirectorMode, expectDirectorFrame, places, undersized } from '../../director'
import { assertNoA11yViolations, expect, test } from '../../fixtures'
import { committeeId, MeetingApi, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E08 T4, boards D2–D6: the five places against the real backend, with the keyboard only.
 * - Demo Board Member (on by default) goes through the places from the Places bar; each opens with its heading, under
 *   axe, with every control at least 48 px high and the reading text 18 px.
 * - Home's "Waiting for you": a circulation of the Board Risk Committee (Demo Board Member chairs it) that the secretary
 *   circulates through the API; Vote opens it. The demo's own invitation (BRC 1/2027, an answer to give again) and
 *   minutes to comment on (BRC 1/2026) are there too.
 * - Board books: Open the book opens the reader's own copy in the viewer.
 * - Votes and signatures: Demo Director (who chooses director mode here) signs the Management Credit Committee's held
 *   record (`DemoSigningSeeder`); Sign opens the minutes. The record is made by the document server: on a stack
 *   without one there is nothing to sign and that test skips (as sign-minutes.spec.ts does).
 * The choice is the person's on the server: each test sets the one it starts from and puts AUTO back.
 */

interface Meeting {
  id: string
  version: number
}

async function press(target: Locator) {
  await target.focus()
  await target.press('Enter')
}

/** A local date [days] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhakaDay(days: number): string {
  return new Date(Date.now() + (6 * 60 + days * 24 * 60) * 60_000).toISOString().slice(0, 10)
}

/** Circulates a circular resolution of the Board Risk Committee with one item and its motion, as the secretary. */
async function circulateForBrc(browser: Browser, title: string): Promise<void> {
  const secretary = await pageAs(browser, 'secretary')
  try {
    const api = new MeetingApi(secretary)
    const brc = await committeeId(api, 'BRC')
    const created = await api.send<Meeting>(`/forums/${brc}/meetings`, {
      kind: 'CIRCULATION',
      form: 'CIRCULAR_RESOLUTION',
      title,
      deadline: `${dhakaDay(3)}T17:00:00`,
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For resolution') ?? draft.sections[0]
    if (!section) throw new Error('no section')
    const resolution = `Risk appetite statement ${title}`
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: resolution, purpose: 'DECISION', minutes: 10 },
      { version: draft.version },
    )
    const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === resolution)?.id
    if (!itemId) throw new Error('no item')
    await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'By email' },
      { version: draft.version },
    )
    await api.send(`/meetings/${created.id}/items/${itemId}/votes`, {
      motionText: 'That the committee approves the revised risk appetite statement.',
      carriedOutcome: 'APPROVED',
    })
    const current = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/circulate`, {}, { version: current.version })
  } finally {
    await secretary.context().close()
  }
}

async function checkPlace(page: Page, heading: string) {
  await expectDirectorFrame(page)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  await expect(page.locator('main').getByRole('progressbar')).toHaveCount(0)
  await assertNoA11yViolations(page)
  expect(await undersized(page, 'main')).toEqual([])
}

test.describe('the director places (E08 T4)', () => {
  test.use({ role: 'boardMember', viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })
  test.afterEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('each place by keyboard; Vote opens the circulation; Open the book opens the viewer', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(240_000)
    const title = `E2E director circular ${String(Date.now())}`
    await circulateForBrc(browser, title)

    // Home: what waits, most pressing first, each with its one button.
    await app.visit('/')
    await expectDirectorFrame(page)
    const waiting = page.getByRole('list', { name: 'Waiting for you' })
    const rows = waiting.getByRole('listitem')
    const vote = rows.filter({ hasText: title })
    await expect(vote).toBeVisible({ timeout: 30_000 })
    await expect(rows.first()).toContainText('Vote on the circular resolution')
    await expect(rows.filter({ hasText: 'Will you attend' }).first()).toBeVisible()
    await expect(rows.filter({ hasText: 'Read the draft minutes of' }).first()).toBeVisible()
    await expect(
      page
        .getByRole('list', { name: 'Your next meetings' })
        .getByText(/^Revision \d+ · \d+ pages · issued/)
        .first(),
    ).toBeVisible()
    await assertNoA11yViolations(page)
    expect(await undersized(page, 'main')).toEqual([])

    // Vote opens the circulation.
    await press(vote.getByRole('link', { name: /^Vote on / }))
    await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]+$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(title)

    // The places from the Places bar, by keyboard.
    for (const [link, heading] of [
      ['Board books', 'Board books'],
      ['Votes and signatures', 'Votes and signatures'],
      ['My actions', 'My actions'],
      ['My account', 'My account'],
    ] as const) {
      await press(places(page).getByRole('link', { name: link }))
      await expect(places(page).getByRole('link', { name: link })).toHaveAttribute('aria-current', 'page')
      await checkPlace(page, heading)
    }
    await expect(page.getByRole('region', { name: 'Votes waiting for you' })).toHaveCount(0)

    // Board books: Open the book opens the reader's own copy in the viewer.
    await press(places(page).getByRole('link', { name: 'Board books' }))
    const open = page.getByRole('list', { name: 'Coming up' }).getByRole('link', { name: /^Open the book of / })
    await press(open.first())
    await expect(page).toHaveURL(/[?&]copy=mine(&|$)/)
    const viewer = page.getByRole('dialog', { name: /^Board book · / })
    await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText(/ · Copy [0-9A-Z]{8}/, {
      timeout: 30_000,
    })
  })
})

test.describe('Sign from director mode (E08 T4)', () => {
  test.use({ role: 'director', viewport: { width: 1280, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await chooseDirectorMode(page, 'ON')
  })
  test.afterEach(async ({ page }) => {
    await chooseDirectorMode(page, 'AUTO')
  })

  test('Sign opens the minutes', async ({ app, page }) => {
    test.setTimeout(120_000)
    const api = new MeetingApi(page)
    // The held record is made at start-up, or fails without a document server.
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
    const signs = page.getByRole('list', { name: 'Signatures waiting' })
    const sign = signs.getByRole('link', { name: /^Sign / }).first()
    await expect(sign).toBeVisible()
    await assertNoA11yViolations(page)
    await press(sign)
    await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]+\/minutes$/)
    // The minutes page opts in: still the director frame.
    await expectDirectorFrame(page)
    await expect(page.getByRole('region', { name: 'Signatures' })).toBeVisible()
  })
})
