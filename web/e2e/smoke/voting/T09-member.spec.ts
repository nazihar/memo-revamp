import type { Locator, Page } from '@playwright/test'
import { demoSecret, confirmIfAsked } from '../../auth'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * Phase 5 E05 T9: a member's voting screens against the real backend (boards B3, B4 and B7's member side), with the
 * keyboard only: every control is reached by focus and pressed with Enter; no mouse click anywhere.
 *
 * - **In a meeting** (B3, B4): the secretary prepares, through the API, a Management Credit Committee meeting under way
 *   with three items for decision, Demo Director present. Demo Director declares an interest in the third (leaving the
 *   room), then the secretary prepares and opens a vote on each. Demo Director finds the first in "Votes waiting for
 *   you" on Home, follows Vote to the meeting's agenda, votes For through the confirmation (and a fresh code when asked)
 *   and reads "You voted For at …"; votes Against on the second; and sees no vote card under the item they declared an
 *   interest in. The demo committee types allow no secret ballot, so the secret card (its padded body, its sealed
 *   wording) is the unit tests' (vote-card.test.tsx).
 * - **Between meetings** (B4): the secretary circulates a circular resolution with one item through the API; Demo
 *   Director finds it on Home, follows Vote, reads how many items are left and by when, votes For and reads that every
 *   item is voted on; Home no longer lists it.
 *
 * axe runs at each state.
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
  await target.focus()
  await target.press('Enter')
}

/** Prepares and opens a vote on [itemId] as the secretary. */
async function openVote(api: MeetingApi, meetingId: string, itemId: string, motionText: string) {
  const prepared = await api.send<Vote>(`/meetings/${meetingId}/items/${itemId}/votes`, {
    motionText,
    carriedOutcome: 'APPROVED',
  })
  await api.send(`/votes/${prepared.id}/open`, {}, { version: prepared.version })
}

/** The vote card on the meeting page whose motion is [motion]. */
function cardOf(page: Page, motion: string): Locator {
  return page.getByRole('region', { name: /^Vote on item \d+$/ }).filter({ hasText: motion })
}

/** Votes [choice] on the card [card] with the keyboard: the choice, the confirmation, a code when asked. */
async function voteWith(page: Page, card: Locator, choice: string, submit: string, done: Locator) {
  await press(card.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: `Vote ${choice} on ` }))
  const confirm = page.getByRole('dialog', { name: `You are voting ${choice}` })
  await expect(confirm).toContainText('You cannot change your vote.')
  await checkPageA11y(page)
  await press(confirm.getByRole('button', { name: submit, exact: true }))
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), done)
  await expect(done).toBeVisible()
}

test.describe('voting: a member', () => {
  test.use({ role: 'director' })

  test('votes in a meeting from Home: two open ballots, and none where they declared an interest', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const titles = [`E2E open ballot ${stamp}`, `E2E second ballot ${stamp}`, `E2E declared ${stamp}`] as const
    const motions = titles.map((t) => `That the committee approves ${t}.`)

    // The meeting through the API, as the secretary: three items for decision, published, started, the director here.
    const secretary = await pageAs(browser, 'secretary')
    try {
      const api = new MeetingApi(secretary)
      const mcc = await committeeId(api, 'MCC')
      const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E member vote ${stamp}`,
        startsAt: dhaka(-20),
        endsAt: dhaka(100),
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
          { kind: 'ITEM', sectionId: section.id, title, purpose: 'DECISION', minutes: 10 },
          { version: draft.version },
        )
      }
      const items = draft.sections.flatMap((s) => s.items)
      const ids = titles.map((t) => {
        const id = items.find((i) => i.title === t)?.id
        if (!id) throw new Error(`no item ${t}`)
        return id
      })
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
      await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: [await myId(page)], mode: 'IN_PERSON' })

      // B7's member side through the API: the director leaves the room for the third item.
      await new MeetingApi(page).send(`/meetings/${created.id}/items/${ids[2]}/declarations`, {
        nature: 'My brother is a director of the borrower.',
        intent: 'LEAVE',
      })
      await openVote(api, created.id, ids[0]!, motions[0]!)
      await openVote(api, created.id, ids[1]!, motions[1]!)
      await openVote(api, created.id, ids[2]!, motions[2]!)
    } finally {
      await secretary.context().close()
    }

    // B4 on Home: the vote open in the meeting, with Vote.
    await app.visit('/')
    const waiting = page.getByRole('region', { name: 'Votes waiting for you' })
    const row = waiting.getByRole('listitem').filter({ hasText: titles[0] })
    await expect(row).toContainText('Vote in the meeting')
    await expect(row).toContainText('Open now · the meeting is in progress')
    await checkPageA11y(page)
    await press(row.getByRole('link', { name: 'Vote: Item ' }))

    // B3, open ballot: the motion, three plain choices; For, confirmed; "You voted For at …". Demo Director chairs the
    // committee and is present, so they present: the choices wait behind "Vote here" (review L3, the screen may be on show).
    const open = cardOf(page, motions[0]!)
    await expect(open).toContainText('How do you vote?')
    await expect(open).toContainText('Vote from your own device')
    await press(open.getByRole('button', { name: 'Vote here' }))
    await expect(open.getByRole('button', { name: /^Vote For on / })).toBeFocused()
    await expect(open.getByRole('group', { name: 'Your vote' }).getByRole('button')).toHaveText([
      'For',
      'Against',
      'Abstain',
    ])
    await checkPageA11y(page)
    await voteWith(page, open, 'For', 'Vote For', page.getByText('Your vote is recorded: For.'))
    await expect(open).toContainText(/You voted For at .+\. You cannot change your vote\./)
    await expect(open).toContainText('The result shows here when the secretary closes the vote.')
    await checkPageA11y(page)

    // B3, the second: Against.
    const second = cardOf(page, motions[1]!)
    await press(second.getByRole('button', { name: 'Vote here' }))
    await voteWith(page, second, 'Against', 'Vote Against', page.getByText('Your vote is recorded: Against.'))
    await expect(second).toContainText(/You voted Against at .+\. You cannot change your vote\./)
    await checkPageA11y(page)

    // Declared an interest, leaving the room: no card under that item.
    await expect(page.getByRole('heading', { level: 4, name: titles[2] })).toBeVisible()
    await expect(cardOf(page, motions[2]!)).toHaveCount(0)
  })

  test('votes on a circulation from Home', async ({ app, page, browser }) => {
    test.setTimeout(300_000)
    const title = `E2E member circular ${String(Date.now())}`
    const resolution = `Temporary limit increase ${String(Date.now())}`

    // The circulation through the API, as the secretary: one item, its motion, the chair's agreement; circulated.
    const secretary = await pageAs(browser, 'secretary')
    try {
      const api = new MeetingApi(secretary)
      const mcc = await committeeId(api, 'MCC')
      const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
        kind: 'CIRCULATION',
        form: 'CIRCULAR_RESOLUTION',
        title,
        deadline: dhaka(3 * 24 * 60).slice(0, 10) + 'T17:00:00',
      })
      let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For resolution')
      if (!section) throw new Error('no section For resolution')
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
        motionText: 'That the limit be raised by BDT 10 million until 31 March.',
        carriedOutcome: 'APPROVED',
      })
      const current = await api.get<Meeting>(`/meetings/${created.id}`)
      await api.send(`/meetings/${created.id}/circulate`, {}, { version: current.version })
    } finally {
      await secretary.context().close()
    }

    // B4 on Home: the circulation, when it closes, and Vote.
    await app.visit('/')
    const waiting = page.getByRole('region', { name: 'Votes waiting for you' })
    const row = waiting.getByRole('listitem').filter({ hasText: title })
    await expect(row).toContainText('Circular resolution')
    await expect(row).toContainText(/1 motion · closes .+/)
    await expect(row).toContainText(/Closes in \d+ (days|hours)/)
    await checkPageA11y(page)
    await press(row.getByRole('link', { name: `Vote: ${title}` }))

    // B4 on the circulation: what is left and by when; the item's vote; then all done.
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByText(/^You have 1 item to vote on, by .+\.$/)).toBeVisible()
    await expect(page.getByText('Your vote is final once given. Vote on each item.')).toBeVisible()
    await checkPageA11y(page)
    await expect(page.getByText(resolution)).toBeVisible()
    await voteWith(page, page.getByRole('main'), 'For', 'For', page.getByText(/^Your vote on item \d+ is recorded\.$/))
    await expect(page.getByText('You have voted on every item you may vote on.')).toBeVisible()
    await expect(page.getByText(/You voted For at .+\. You cannot change your vote\./)).toBeVisible()
    await checkPageA11y(page)

    // Home no longer lists it.
    await app.visit('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: `Vote: ${title}` })).toHaveCount(0)
  })
})
