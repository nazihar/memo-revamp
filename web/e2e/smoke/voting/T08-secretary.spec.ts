import type { Browser, Locator, Page } from '@playwright/test'
import { apiStepUp, confirmIfAsked, DEMO_USERS, demoSecret } from '../../auth'
import { expect, test } from '../../fixtures'
import { checkPageA11y, committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs, type SignedInRole } from '../../roles'

/**
 * Phase 5 E05 T8: the secretary's voting screens against the real backend (boards B2, B5 and B6).
 *
 * - **In a meeting** (B2, B6): on a Management Credit Committee meeting the secretary prepares through the API (one item
 *   for decision, published, started 20 minutes ago, Demo Director, Demo Head of Credit and Demo Head of Finance
 *   present), the secretary prepares the vote in the Decisions tab and opens it. Demo Director votes For and Demo Head of
 *   Credit Against through the API (seeded ballots, each with a fresh code). The secretary records Demo Head of Finance's
 *   vote, For by show of hands, through a step-up, and closes the vote: "Carried: 2 for, 1 against", the names, and the
 *   decision's locked block.
 * - **Between meetings** (B5): from the committee's Meetings tab the secretary creates a circular resolution, its item is
 *   added and agreed through the API, the secretary prepares its motion and circulates it. The page reads "Out for votes";
 *   Demo Director's ballot moves the item's tracking to "1 of n have voted", and "Remind now" reminds the rest.
 *
 * The keyboard drives every step; axe runs at each board's states.
 */
interface Meeting {
  id: string
  version: number
}

interface Votes {
  votes: { id: string; itemId: string; state: string }[]
}

const LIMIT = 'Term loan, Meghna Agro Mills'
const RESOLUTION = 'Temporary limit increase, Padma Textiles'

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

/** Picks [option] in the select [label] of [scope] with the keyboard. */
async function choose(page: Page, scope: Locator, label: string, option: string) {
  await press(scope.getByRole('combobox', { name: label }))
  await press(page.getByRole('option', { name: option, exact: true }))
}

/** Casts [role]'s ballot on [voteId] through the API, with a fresh code first (the type asks for one to vote). */
async function castAs(browser: Browser, role: SignedInRole, voteId: string, choice: 'FOR' | 'AGAINST') {
  const member = await pageAs(browser, role)
  try {
    const baseURL = test.info().project.use.baseURL ?? ''
    await apiStepUp(member.request, baseURL, DEMO_USERS[role])
    await new MeetingApi(member).send(`/votes/${voteId}/ballots`, { choice })
  } finally {
    await member.context().close()
  }
}

async function voteOn(api: MeetingApi, meetingId: string, itemId: string): Promise<string> {
  const line = (await api.get<Votes>(`/meetings/${meetingId}/votes`)).votes.find((v) => v.itemId === itemId)
  if (!line) throw new Error(`no vote on ${itemId}`)
  return line.id
}

test.describe('voting: the secretary', () => {
  test.use({ role: 'secretary' })

  test('prepares, opens and closes a vote in the meeting; the decision is the vote’s, locked', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const title = `E2E vote ${String(Date.now())}`

    // The meeting through the API: one item for decision, published and started, three members present.
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')
    const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
      kind: 'ORDINARY',
      title,
      startsAt: dhaka(-20),
      endsAt: dhaka(100),
      timeZone: 'Asia/Dhaka',
      mode: 'IN_PERSON',
      location: 'Credit Committee Room, Level 9',
    })
    let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For decision')
    if (!section) throw new Error('no section For decision')
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: LIMIT, purpose: 'DECISION', minutes: 10 },
      { version: draft.version },
    )
    const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === LIMIT)?.id
    if (!itemId) throw new Error('no item')
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/chair-agreement`,
      { onBehalf: true, note: 'In person' },
      { version: draft.version },
    )
    let current = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/schedule`, {}, { version: current.version })
    await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
    const members: string[] = []
    for (const role of ['director', 'headCredit', 'headFinance'] as const) {
      const member = await pageAs(browser, role)
      members.push(await myId(member))
      await member.context().close()
    }
    current = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/start`, {}, { version: current.version })
    await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: members, mode: 'IN_PERSON' })

    // B2, no vote yet: the vote panel offers to prepare one; recording by hand waits in its disclosure.
    await app.visit(`/meetings/${created.id}`)
    await press(page.getByRole('tab', { name: 'Decisions' }))
    const agendaItem = page.getByRole('navigation', { name: 'Agenda' }).getByRole('button', { name: LIMIT })
    await press(agendaItem)
    const panel = page.getByRole('region', { name: ` — ${LIMIT}` })
    const vote = panel.getByRole('region', { name: /^Vote on item \d+$/ })
    await expect(vote).toContainText('No vote on this item yet.')
    await expect(panel.getByText('Record the decision without a vote')).toBeVisible()
    await checkPageA11y(page)

    // Prepared: the motion, what it becomes if carried; who may vote.
    await press(vote.getByRole('button', { name: 'Prepare a vote' }))
    const prepare = page.getByRole('dialog', { name: /^Prepare a vote — item \d+$/ })
    await prepare
      .getByRole('textbox', { name: /^The motion \(as it will be minuted\)/ })
      .fill('That the committee approves the term loan of BDT 25 million for five years.')
    await choose(page, prepare, 'If carried', 'Approved')
    await checkPageA11y(page)
    await press(prepare.getByRole('button', { name: 'Prepare the vote' }))
    await expect(page.getByText('The vote is prepared. Open it when the committee is ready.')).toBeVisible()
    await expect(vote).toContainText('If carried: Approved')
    await expect(vote).toContainText('3 may vote now.')
    await checkPageA11y(page)

    // Open: "0 of 3 have voted"; the seeded ballots move it on (the panel asks again by itself).
    await press(vote.getByRole('button', { name: 'Open the vote' }))
    await expect(page.getByText('The vote is open. Members can vote now.')).toBeVisible()
    await expect(vote).toContainText('0 of 3 have voted')
    const voteId = await voteOn(api, created.id, itemId)
    await castAs(browser, 'director', voteId, 'FOR')
    await castAs(browser, 'headCredit', voteId, 'AGAINST')
    await expect(vote).toContainText('2 of 3 have voted', { timeout: 20_000 })
    await expect(vote.getByRole('progressbar', { name: 'Voted' })).toHaveAttribute('aria-valuenow', '2')
    await expect(vote).toContainText('Demo Director')
    await expect(vote).toContainText('Waiting (1)')
    await checkPageA11y(page)

    // A vote recorded for Demo Head of Finance, by show of hands, through a step-up.
    await press(vote.getByRole('button', { name: 'Record a vote for someone' }))
    const onBehalf = page.getByRole('dialog', { name: /^Record a vote for someone — item \d+$/ })
    await choose(page, onBehalf, 'Member', 'Demo Head of Finance')
    await onBehalf.getByRole('radio', { name: 'For', exact: true }).check()
    await onBehalf.getByRole('radio', { name: 'By show of hands' }).check()
    await onBehalf.getByRole('textbox', { name: /^Note/ }).fill('Raised his hand; seen by the chair.')
    await checkPageA11y(page)
    await press(onBehalf.getByRole('button', { name: 'Record the vote' }))
    await confirmIfAsked(
      page,
      demoSecret('MEMO_DEMO_TOTP_SECRET'),
      page.getByText('Recorded. Demo Head of Finance has been told.'),
    )
    await expect(vote).toContainText('3 of 3 have voted')

    // Closed: the result with the names, and the decision recorded from it.
    await press(vote.getByRole('button', { name: 'Close the vote' }))
    const close = page.getByRole('dialog', { name: /^Close the vote on item \d+\?$/ })
    await expect(close).toContainText('Everyone who may vote has voted.')
    await checkPageA11y(page)
    await press(close.getByRole('button', { name: 'Close the vote' }))
    await expect(page.getByText('The vote is closed. The result is recorded.')).toBeVisible()
    await expect(vote).toContainText('Carried: 2 for, 1 against, 0 abstained.')
    await expect(vote).toContainText(/For: Demo (Director|Head of Finance) and Demo (Director|Head of Finance)/)
    await expect(vote).toContainText('Against: Demo Head of Credit')

    // B6: the decision's locked block.
    await expect(panel).toContainText('Decided by electronic vote (open ballot)')
    await expect(panel).toContainText('Carried: for 2, against 1.')
    await expect(panel).toContainText('From the vote. It cannot be changed here.')
    await expect(agendaItem).toContainText('Approved — numbered when the meeting ends')
    await checkPageA11y(page)
  })

  test('creates a circular resolution, prepares its motion, circulates it and tracks it', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const title = `E2E circular ${String(Date.now())}`
    const api = new MeetingApi(page)
    const mcc = await committeeId(api, 'MCC')

    // B5, create: from the committee's Meetings tab.
    await app.visit(`/committees/${mcc}?tab=meetings`)
    await press(page.getByRole('button', { name: 'New circular resolution' }))
    const create = page.getByRole('dialog', { name: 'New circular resolution' })
    await expect(create.getByRole('radio', { name: 'Circular resolution' })).toBeChecked()
    await create.getByRole('textbox', { name: /^Title/ }).fill(title)
    await checkPageA11y(page)
    await press(create.getByRole('button', { name: 'Create the draft' }))
    await expect(page.getByText('The draft is created. Add its items, then a motion for each.')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const meetingId = /\/meetings\/([^/?#]+)/.exec(page.url())?.[1]
    if (!meetingId) throw new Error(`not on a circulation: ${page.url()}`)
    await expect(page.getByText('Draft', { exact: true })).toBeVisible()
    const before = page.getByRole('region', { name: 'Before it goes out' })
    await expect(before).toContainText('No items yet. Add them in the agenda builder.')

    // The agenda and its item through the API (the builder is Phase 4's), the chair's agreement recorded for them.
    let draft = await api.send<Draft>(`/meetings/${meetingId}/agenda`, { from: 'TEMPLATE' })
    const section = draft.sections.find((s) => s.title === 'For resolution')
    if (!section) throw new Error('no section')
    draft = await api.send<Draft>(
      `/meetings/${meetingId}/agenda/items`,
      { kind: 'ITEM', sectionId: section.id, title: RESOLUTION, purpose: 'DECISION', minutes: 10 },
      { version: draft.version },
    )
    const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === RESOLUTION)?.id
    if (!itemId) throw new Error('no item')
    await api.send<Draft>(
      `/meetings/${meetingId}/agenda/chair-agreement`,
      { onBehalf: true, note: 'By email' },
      { version: draft.version },
    )
    await page.reload()
    await expect(before).toContainText('1 item, with their papers.')
    await expect(before).toContainText(/has no motion yet\./)
    await checkPageA11y(page)

    // The motion.
    await press(page.getByRole('button', { name: 'Prepare the motion' }))
    const motion = page.getByRole('dialog', { name: /^The motion — item \d+$/ })
    await motion
      .getByRole('textbox', { name: /^The motion \(as it will be minuted\)/ })
      .fill('That the limit be raised by BDT 10 million until 31 March.')
    await choose(page, motion, 'If carried', 'Approved')
    await expect(motion.getByRole('radio', { name: 'No decision: deferred to the next meeting' })).toBeVisible()
    await press(motion.getByRole('button', { name: 'Save the motion' }))
    await expect(before).toContainText('Each item for decision has a motion.')
    await expect(page.getByText('If carried: Approved')).toBeVisible()

    // Circulate.
    await press(page.getByRole('button', { name: 'Circulate', exact: true }))
    const circulate = page.getByRole('dialog', { name: /^Circulate .+\?$/ })
    await expect(circulate).toContainText('Once it is out, the items and motions cannot change.')
    await checkPageA11y(page)
    await press(circulate.getByRole('button', { name: 'Circulate', exact: true }))
    await expect(page.getByText(/is out\. The members who may vote were asked to vote\./)).toBeVisible()
    await expect(page.getByText('Out for votes', { exact: true })).toBeVisible()
    await expect(page.getByText(/^Closes /)).toBeVisible()

    // Tracked: Demo Director's ballot moves it on.
    await expect(page.getByText(/^0 of \d+ have voted$/)).toBeVisible()
    await castAs(browser, 'director', await voteOn(api, meetingId, itemId), 'FOR')
    await expect(page.getByText(/^1 of \d+ have voted$/)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('progressbar', { name: 'Voted' })).toHaveAttribute('aria-valuenow', '1')
    await checkPageA11y(page)

    // Remind now.
    const reminders = page.getByRole('region', { name: 'Reminders' })
    await expect(reminders).toContainText('Nobody has been reminded by hand yet.')
    await press(page.getByRole('button', { name: 'Remind now' }))
    const remind = page.getByRole('dialog', { name: 'Remind those who have not voted?' })
    await expect(remind).toContainText(/have not voted on every item: /)
    await checkPageA11y(page)
    await press(remind.getByRole('button', { name: 'Remind them' }))
    await expect(reminders).toContainText(/people were reminded at /)
  })
})
