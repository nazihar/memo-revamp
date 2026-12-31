import type { Locator, Page } from '@playwright/test'
import { demoSecret, confirmIfAsked } from '../auth'
import { expect, test } from '../fixtures'
import { checkPageA11y, committeeId, MeetingApi, myId, type Draft } from '../meetings'
import { pageAs } from '../roles'

/**
 * The E05 voting journey in a meeting (Phase 5 E05 T10), on the demo seed and on a meeting the journey makes:
 * - **The seed** (`DemoVotingSeeder`): the Board Risk Committee's "Special meeting, limits and remuneration", held with
 *   three votes. The secretary reads them in the Decisions tab: the open ballot carried with Demo Director's dissent (the
 *   names), the secret ballot carried with counts only, and the liquidity plan carried while Demo Director stayed
 *   without voting.
 * - **A secret ballot** (the committee type allows one since the seed): the secretary makes, through the API, a risk
 *   committee meeting under way with one item and its voting members present (its quorum asks for its directors, not
 *   only a number), prepares a secret vote and opens it. Demo Director votes For on the meeting page with the keyboard,
 *   with a fresh code when asked, and reads that the vote is recorded and secret. The secretary closes it: counts only,
 *   nobody named.
 * axe runs at each state. Run against dev too: the seeded meeting is found by its title, the rest is made by the journey.
 */
interface Meeting {
  id: string
  version: number
}

interface MeetingPage {
  items: { id: string; title: string }[]
  nextCursor?: string | null
}

const SPECIAL = 'Special meeting, limits and remuneration'
const EXPOSURE = 'Single-borrower limit, Jamuna Cement'
const REMUNERATION = "Chief Risk Officer's remuneration"
const LIQUIDITY = 'Liquidity contingency funding plan'

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

/** The id of [forumId]'s held meeting titled [title], from its meetings' pages. */
async function heldMeeting(api: MeetingApi, forumId: string, title: string): Promise<string> {
  let cursor: string | null | undefined
  for (let page = 0; page < 30; page++) {
    const query = `status=HELD&from=2000-01-01${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    const found = await api.get<MeetingPage>(`/forums/${forumId}/meetings?${query}`)
    const meeting = found.items.find((m) => m.title === title)
    if (meeting) return meeting.id
    cursor = found.nextCursor
    if (!cursor) break
  }
  throw new Error(`no held meeting ${title}`)
}

/** The Decisions tab's panel of [title], opened from the agenda list. */
async function decisionPanel(page: Page, title: string): Promise<Locator> {
  await press(page.getByRole('navigation', { name: 'Agenda' }).getByRole('button', { name: title }))
  return page.getByRole('region', { name: ` — ${title}` })
}

test.describe('voting in a meeting (journey)', () => {
  test.use({ role: 'secretary' })

  test('the seeded special meeting: a dissent named, a secret ballot counted, a member who stayed without voting', async ({
    app,
    page,
  }) => {
    test.setTimeout(180_000)
    const api = new MeetingApi(page)
    const brc = await committeeId(api, 'BRC')
    const meetingId = await heldMeeting(api, brc, SPECIAL)
    await app.visit(`/meetings/${meetingId}`)
    await press(page.getByRole('tab', { name: 'Decisions' }))

    const exposure = (await decisionPanel(page, EXPOSURE)).getByRole('region', { name: /^Vote on item \d+$/ })
    await expect(exposure).toContainText('Carried: 2 for, 1 against, 0 abstained.')
    await expect(exposure).toContainText('Against: Demo Director')
    await checkPageA11y(page)

    const secret = (await decisionPanel(page, REMUNERATION)).getByRole('region', { name: /^Vote on item \d+$/ })
    await expect(secret).toContainText('Secret ballot: counts only. Nobody is named.')
    await expect(secret).toContainText('Carried: 2 for, 1 against, 0 abstained.')
    await expect(secret).not.toContainText('Demo Director')
    await checkPageA11y(page)

    const liquidity = (await decisionPanel(page, LIQUIDITY)).getByRole('region', { name: /^Vote on item \d+$/ })
    await expect(liquidity).toContainText('Carried: 2 for, 0 against, 0 abstained.')
    await expect(liquidity).not.toContainText('Against: Demo Director')
    await checkPageA11y(page)
  })

  test('a secret ballot: the director votes on the meeting page, the secretary closes it with counts only', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const title = `E2E secret ballot ${stamp}`
    const motion = `That the committee approves ${title}.`
    const api = new MeetingApi(page)
    const brc = await committeeId(api, 'BRC')
    // Every voting member in office: the committee's quorum asks for its directors, not only a number.
    const members = await api.get<{ voting: boolean; endedOn?: string | null; person?: { id: string } | null }[]>(
      `/forums/${brc}/members`,
    )
    const voters = members.filter((m) => m.voting && !m.endedOn).flatMap((m) => (m.person ? [m.person.id] : []))
    if (voters.length < 2) throw new Error('the risk committee has too few voting members')

    // The meeting through the API: one item for decision, published, started, every voting member present.
    const director = await pageAs(browser, 'director')
    try {
      const created = await api.send<Meeting>(`/forums/${brc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E secret meeting ${stamp}`,
        startsAt: dhaka(-20),
        endsAt: dhaka(100),
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Board Room, Level 12',
      })
      let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')
      if (!section) throw new Error('no section For decision')
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title, purpose: 'DECISION', minutes: 10 },
        { version: draft.version },
      )
      const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === title)?.id
      if (!itemId) throw new Error('no item')
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/chair-agreement`,
        { onBehalf: true, note: 'In person' },
        { version: draft.version },
      )
      let current = await api.get<Meeting>(`/meetings/${created.id}`)
      await api.send(`/meetings/${created.id}/schedule`, {}, { version: current.version })
      await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
      current = await api.get<Meeting>(`/meetings/${created.id}`)
      await api.send(`/meetings/${created.id}/start`, {}, { version: current.version })
      const present = [...new Set([...voters, await myId(director)])]
      await api.send(`/meetings/${created.id}/attendance/arrivals`, {
        userIds: present,
        mode: 'IN_PERSON',
      })
      const prepared = await api.send<{ id: string; version: number }>(
        `/meetings/${created.id}/items/${itemId}/votes`,
        {
          motionText: motion,
          carriedOutcome: 'APPROVED',
          secret: true,
        },
      )
      await api.send(`/votes/${prepared.id}/open`, {}, { version: prepared.version })

      // The director, on the meeting page: the secret card, For, confirmed, recorded without the choice.
      const card = director.getByRole('region', { name: /^Vote on item \d+$/ }).filter({ hasText: motion })
      await director.goto(`/meetings/${created.id}`)
      // The page reads the meeting, then its agenda and its votes: some seconds on a loaded machine.
      await expect(card).toContainText(
        'Secret ballot: your choice is sealed until the vote closes and is never kept with your name.',
        { timeout: 20_000 },
      )
      await checkPageA11y(director)
      await press(card.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: 'Vote For on ' }))
      // A secret ballot's confirmation names the choice once, in the text, never in the title or the button (review L3).
      const confirm = director.getByRole('dialog', { name: 'Confirm your vote' })
      await expect(confirm).toContainText('Your vote: For.')
      await expect(confirm).toContainText('You cannot change your vote.')
      await press(confirm.getByRole('button', { name: 'Cast vote', exact: true }))
      const done = director.getByText('Your vote is recorded.', { exact: true })
      await confirmIfAsked(director, demoSecret('MEMO_DEMO_TOTP_SECRET'), done)
      await expect(card).toContainText(/You voted at .+\./)
      await expect(card).not.toContainText('You voted For')
      await checkPageA11y(director)

      // The secretary closes it in the Decisions tab: counts only.
      await app.visit(`/meetings/${created.id}`)
      await press(page.getByRole('tab', { name: 'Decisions' }))
      const vote = (await decisionPanel(page, title)).getByRole('region', { name: /^Vote on item \d+$/ })
      await expect(vote).toContainText(`1 of ${String(present.length)} have voted`, {
        timeout: 20_000,
      })
      await press(vote.getByRole('button', { name: 'Close the vote' }))
      const close = page.getByRole('dialog', { name: /^Close the vote on item \d+\?$/ })
      await expect(close).toContainText('The sealed ballots are opened and counted now, then destroyed.')
      await press(close.getByRole('button', { name: 'Close the vote' }))
      // Opening and counting the sealed ballots can take some seconds on a loaded machine.
      await expect(page.getByText('The vote is closed. The result is recorded.')).toBeVisible({ timeout: 20_000 })
      await expect(vote).toContainText('Secret ballot: counts only. Nobody is named.')
      await expect(vote).toContainText('Carried: 1 for, 0 against, 0 abstained.')
      await expect(vote).not.toContainText('Demo Director')
      await checkPageA11y(page)
    } finally {
      await director.context().close()
    }
  })
})
