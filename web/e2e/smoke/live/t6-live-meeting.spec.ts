import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The live meeting's screens (Phase 5 E07 T6, board B8) against the real backend, in four windows:
 * - **the chair** (Demo Director, recorded present) moves the meeting on with the presenter strip, from the keyboard:
 *   Next item and Previous item are reached by focus and pressed with Enter;
 * - **a member following** (Demo Head of Finance) sees each new item marked "Now" and is taken to it, with the move said
 *   in the polite live region; the header says "Live";
 * - **a member browsing** (Demo Head of Credit) scrolls away: following pauses, the chip "Now: item n · Go to it" shows,
 *   and Go to it takes them to the item and follows again;
 * - **the secretary**, whose page cannot reach `/api/v1/live` (it polls: "Updates every 15 seconds"), moves after the
 *   chair without having seen the chair's move: refused, "The chair moved to item n.", and the strip shows it.
 * Then the secretary opens a vote on the item in progress and the member's vote card appears (board B3), through the
 * `meeting.votes` hint. axe runs on each window.
 */
interface Meeting {
  id: string
  version: number
}

interface Vote {
  id: string
  version: number
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

/** Waits for [page]'s live stream to open with [meetingId]'s topic. */
function streamOpened(page: Page, meetingId: string) {
  return page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/v1/live' &&
      r.status() === 200 &&
      new URL(r.url()).searchParams.get('meeting') === meetingId,
  )
}

/** The agenda item whose title is [title]. */
function itemCard(page: Page, title: string): Locator {
  return page.locator('li[data-agenda-item]').filter({ has: page.getByRole('heading', { level: 4, name: title }) })
}

test.describe('the live meeting', () => {
  test.use({ role: 'secretary' })

  test('the chair moves the meeting on; members follow it or are told where it is', async ({ page, browser }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const titles = [1, 2, 3, 4, 5, 6].map((n) => `E2E live item ${String(n)} ${stamp}`)
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')
    const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
      kind: 'ORDINARY',
      title: `E2E live meeting ${stamp}`,
      startsAt: dhaka(-20),
      endsAt: dhaka(160),
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      location: 'Credit Committee Room, Level 9',
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For decision')
    if (!section) throw new Error('no section For decision')
    for (const title of titles) {
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title, purpose: 'DECISION', minutes: 15 },
        { version: draft.version },
      )
    }
    const all = draft.sections.flatMap((s) => s.items)
    const idOf = (title: string) => {
      const id = all.find((i) => i.title === title)?.id
      if (!id) throw new Error(`no item ${title}`)
      return id
    }
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'In person' },
      { version: draft.version },
    )
    let meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/schedule`, {}, { version: meeting.version })
    await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
    meeting = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/start`, {}, { version: meeting.version })

    const chair = await pageAs(browser, 'director')
    const following = await pageAs(browser, 'headFinance')
    const browsing = await pageAs(browser, 'headCredit')
    try {
      await chair.goto('/')
      await api.send(`/meetings/${created.id}/attendance/arrivals`, {
        userIds: [await myId(chair), await myId(following), await myId(browsing)],
        mode: 'IN_PERSON',
      })
      // The meeting starts on the first new item (the secretary, through the API).
      await api.send(`/meetings/${created.id}/progress`, { itemId: idOf(titles[0]!) })

      const url = `/meetings/${created.id}`
      for (const [who, path] of [
        [chair, `${url}?tab=agenda`],
        [following, url],
        [browsing, url],
      ] as const) {
        const opened = streamOpened(who, created.id)
        await who.setViewportSize({ width: 1280, height: 640 })
        await who.goto(path)
        await opened
      }
      await page.route('**/api/v1/live**', (route) => route.abort())
      await page.goto(`${url}?tab=agenda`)

      // Every window shows the item in progress; the live ones say "Live", the blocked one how often it reads.
      const strip = chair.getByRole('region', { name: 'The item in progress' })
      await expect(strip).toContainText(`Now: item`)
      await expect(strip).toContainText(titles[0]!)
      for (const who of [chair, following, browsing]) {
        await expect(itemCard(who, titles[0]!)).toHaveAttribute('aria-current', 'step')
        await expect(who.getByRole('status').filter({ hasText: /^Live$/ })).toBeVisible()
      }
      await expect(page.getByText('Updates every 15 seconds')).toBeVisible()
      await expect(following.getByRole('switch', { name: 'Follow the meeting' })).toBeChecked()
      await checkPageA11y(chair)
      await checkPageA11y(following)

      // The member browsing scrolls away: following pauses.
      await browsing.mouse.move(400, 400)
      await browsing.mouse.wheel(0, 1500)
      await expect(browsing.getByRole('switch', { name: 'Follow the meeting' })).not.toBeChecked()

      // The chair: Next item, from the keyboard. Every member's page marks the new item within a second or so.
      const before = Date.now()
      await press(strip.getByRole('button', { name: 'Next item' }))
      await expect(strip).toContainText(titles[1]!)
      await expect(strip).toContainText('Moved by you')
      await expect(itemCard(following, titles[1]!)).toHaveAttribute('aria-current', 'step', { timeout: 3_000 })
      const followedIn = Date.now() - before
      await expect(itemCard(browsing, titles[1]!)).toHaveAttribute('aria-current', 'step', { timeout: 3_000 })
      test.info().annotations.push({ type: 'follow-ms', description: String(followedIn) })

      // Following: taken to the item and told politely; the focus did not move.
      await expect(itemCard(following, titles[1]!)).toBeInViewport()
      await expect(following.getByRole('status').filter({ hasText: 'Now: item' })).toContainText(titles[1]!)
      expect(await following.evaluate(() => document.activeElement === document.body)).toBe(true)
      // Browsing: the chip says where the meeting is.
      const chip = browsing.getByRole('button', { name: 'Go to it' })
      await expect(chip).toBeVisible()
      await expect(browsing.getByText(/^Now: item \d+$/)).toBeVisible()
      await checkPageA11y(browsing)

      // The secretary, polling and not yet told, moves after the chair: refused, and told who moved first.
      const secretaryStrip = page.getByRole('region', { name: 'The item in progress' })
      await expect(secretaryStrip).toContainText(titles[0]!)
      // (To another item: a move to the item already in progress is no move at all, whatever was seen.)
      await press(itemCard(page, titles[3]!).getByRole('button', { name: /^Make item \d+ the current item$/ }))
      const notice = page.getByRole('alert').filter({ hasText: 'Your move was not made.' })
      await expect(notice).toContainText(/The chair moved to item \d+\./)
      await expect(secretaryStrip).toContainText(titles[1]!)
      await expect(secretaryStrip).toContainText('Moved by the chair')
      await checkPageA11y(page)

      // Go to it: the member browsing is taken to the item and follows again.
      await press(chip)
      await expect(itemCard(browsing, titles[1]!)).toBeInViewport()
      await expect(browsing.getByRole('switch', { name: 'Follow the meeting' })).toBeChecked()
      await expect(chip).toHaveCount(0)

      // The chair: Previous item, from the keyboard (Shift+Tab from Next item, then Enter).
      await strip.getByRole('button', { name: 'Next item' }).focus()
      await chair.keyboard.press('Shift+Tab')
      await expect(strip.getByRole('button', { name: 'Previous item' })).toBeFocused()
      await chair.keyboard.press('Enter')
      await expect(strip).toContainText(titles[0]!)
      await expect(itemCard(following, titles[0]!)).toHaveAttribute('aria-current', 'step', { timeout: 3_000 })
      await expect(itemCard(browsing, titles[0]!)).toHaveAttribute('aria-current', 'step', { timeout: 3_000 })
      await expect(itemCard(browsing, titles[0]!)).toBeInViewport()

      // A vote opened on the item in progress: the member's card appears through the hint.
      const prepared = await api.send<Vote>(`/meetings/${created.id}/items/${idOf(titles[0]!)}/votes`, {
        motionText: `That the committee approves ${titles[0]!}.`,
        carriedOutcome: 'APPROVED',
      })
      await api.send(`/votes/${prepared.id}/open`, {}, { version: prepared.version })
      // From the opening's answer (its commit) to the card on the member's page.
      const opening = Date.now()
      await expect(following.getByRole('region', { name: /^Vote on item \d+$/ })).toBeVisible({ timeout: 3_000 })
      test.info().annotations.push({ type: 'vote-card-ms', description: String(Date.now() - opening) })
      await checkPageA11y(following)
    } finally {
      await chair.context().close()
      await following.context().close()
      await browsing.context().close()
    }
  })
})
