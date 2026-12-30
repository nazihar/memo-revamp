import type { Locator } from '@playwright/test'
import { demoSecret, confirmIfAsked } from '../auth'
import { expect, test } from '../fixtures'
import { checkPageA11y, committeeId, MeetingApi, type Draft } from '../meetings'
import { pageAs } from '../roles'

/**
 * The E05 voting journey between meetings (Phase 5 E05 T10), on the demo seed and on circulations the journey makes:
 * - **The seed** (`DemoVotingSeeder`): the Board of Directors' circular resolution, written consent and approval, out for
 *   votes with Demo Board Member's ballot in each. The secretary finds the circular resolution, reads "Out for votes",
 *   its deadline and "1 of 3 have voted"; Demo Director finds all three in "Waiting for you" on Home.
 * - **A written consent and a secret circular ballot**: the secretary makes, through the API, a board written consent
 *   (one item) and a risk committee circular resolution whose motion is a secret ballot (the committee type allows one
 *   since the seed), and circulates both. Demo Director consents from Home with the keyboard ("I consent", the
 *   confirmation, a fresh code when asked), then votes For on the secret one and reads that the vote is recorded and
 *   secret; Home no longer lists either.
 * axe runs at each state. Run against dev too: the seeded circulations are found by title; the rest is the journey's own.
 */
interface Meeting {
  id: string
  version: number
}

interface MeetingPage {
  items: { id: string; title: string }[]
  nextCursor?: string | null
}

const CIRCULAR = 'Circular resolution: interim dividend'
const CONSENT = 'Written consent: statutory auditors'
const APPROVAL = 'Approval: annual report timetable'

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

async function press(target: Locator) {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

/** The id of [forumId]'s circulation titled [title] that is out for votes, from its meetings' pages. */
async function outFor(api: MeetingApi, forumId: string, title: string): Promise<string> {
  let cursor: string | null | undefined
  for (let page = 0; page < 30; page++) {
    const query = `status=SCHEDULED&from=2000-01-01${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    const found = await api.get<MeetingPage>(`/forums/${forumId}/meetings?${query}`)
    const meeting = found.items.find((m) => m.title === title)
    if (meeting) return meeting.id
    cursor = found.nextCursor
    if (!cursor) break
  }
  throw new Error(`no circulation out: ${title}`)
}

/** Creates and circulates, as the secretary, a circulation of [form] on [forumId] with one item and its motion. */
async function circulate(api: MeetingApi, forumId: string, form: string, title: string, item: string, secret = false) {
  const created = await api.send<Meeting>(`/forums/${forumId}/meetings`, {
    kind: 'CIRCULATION',
    form,
    title,
    deadline: dhaka(3 * 24 * 60).slice(0, 10) + 'T17:00:00',
  })
  let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections.find((s) => s.title === 'For resolution')
  if (!section) throw new Error('no section For resolution')
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: item, purpose: 'DECISION', minutes: 10 },
    { version: draft.version },
  )
  const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === item)?.id
  if (!itemId) throw new Error('no item')
  await api.send<Draft>(
    `/meetings/${created.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  await api.send(`/meetings/${created.id}/items/${itemId}/votes`, {
    motionText: `That the board approves ${item}.`,
    carriedOutcome: 'APPROVED',
    secret,
  })
  const current = await api.get<Meeting>(`/meetings/${created.id}`)
  await api.send(`/meetings/${created.id}/circulate`, {}, { version: current.version })
}

test.describe('voting between meetings (journey)', () => {
  test.use({ role: 'director' })

  test('the seeded circulations: tracked by the secretary, waiting on Home for the director', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(180_000)
    const secretary = await pageAs(browser, 'secretary')
    try {
      const api = new MeetingApi(secretary)
      const board = await committeeId(api, 'BOD')
      const id = await outFor(api, board, CIRCULAR)
      await secretary.goto(`/meetings/${id}`)
      await expect(secretary.getByRole('heading', { level: 1, name: CIRCULAR })).toBeVisible()
      await expect(secretary.getByText('Out for votes', { exact: true })).toBeVisible()
      await expect(secretary.getByText(/^Closes /)).toBeVisible()
      await expect(secretary.getByText(/^\d+ of \d+ have voted$/)).toBeVisible()
      await checkPageA11y(secretary)
    } finally {
      await secretary.context().close()
    }

    // Home: the three, while the director has not voted on them (a fresh seed; on dev, until they vote).
    await app.visit('/#home-waiting')
    const waiting = page.getByRole('region', { name: 'Waiting for you' })
    await expect(waiting.getByRole('list')).toBeVisible()
    for (const title of [CIRCULAR, CONSENT, APPROVAL]) {
      const row = waiting.getByRole('listitem').filter({ hasText: title })
      if ((await row.count()) === 0) continue
      await expect(row).toContainText('Vote')
      await expect(row).toContainText(/Clos/)
    }
    await checkPageA11y(page)
  })

  test('a written consent and a secret circular ballot, voted from Home with the keyboard', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const stamp = String(Date.now())
    const consent = `E2E consent ${stamp}`
    const secretTitle = `E2E secret circular ${stamp}`
    const secretary = await pageAs(browser, 'secretary')
    try {
      const api = new MeetingApi(secretary)
      await circulate(api, await committeeId(api, 'BOD'), 'WRITTEN_CONSENT', consent, `Auditors' fees ${stamp}`)
      await circulate(
        api,
        await committeeId(api, 'BRC'),
        'CIRCULAR_RESOLUTION',
        secretTitle,
        `Risk bonus ${stamp}`,
        true,
      )
    } finally {
      await secretary.context().close()
    }

    // The written consent: "Do you consent?", I consent, confirmed.
    await app.visit('/#home-waiting')
    const waiting = page.getByRole('region', { name: 'Waiting for you' })
    const consentRow = waiting.getByRole('listitem').filter({ hasText: consent })
    await expect(consentRow).toContainText('Vote')
    await checkPageA11y(page)
    await press(consentRow.getByRole('link', { name: consent }))
    await expect(page.getByRole('heading', { level: 1, name: consent })).toBeVisible()
    await expect(page.getByText('Do you consent?')).toBeVisible()
    await checkPageA11y(page)
    await press(page.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: 'Vote I consent on ' }))
    const confirmConsent = page.getByRole('dialog', { name: 'You are voting I consent' })
    await expect(confirmConsent).toContainText('You cannot change your vote.')
    await press(confirmConsent.getByRole('button', { name: 'I consent', exact: true }))
    await confirmIfAsked(
      page,
      demoSecret('MEMO_DEMO_TOTP_SECRET'),
      page.getByText(/^Your vote on item \d+ is recorded\.$/),
    )
    await expect(page.getByText('You have voted on every item you may vote on.')).toBeVisible()
    await checkPageA11y(page)

    // The secret circular ballot: sealed, For, recorded without the choice.
    await app.visit('/#home-waiting')
    const secretRow = waiting.getByRole('listitem').filter({ hasText: secretTitle })
    await press(secretRow.getByRole('link', { name: secretTitle }))
    await expect(page.getByRole('heading', { level: 1, name: secretTitle })).toBeVisible()
    await expect(
      page.getByText('Secret ballot: your choice is sealed until the vote closes and is never kept with your name.'),
    ).toBeVisible()
    await checkPageA11y(page)
    await press(page.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: 'Vote For on ' }))
    // A secret ballot's confirmation names the choice once, in the text, never in the title or the button (review L3).
    const confirmSecret = page.getByRole('dialog', { name: 'Confirm your vote' })
    await expect(confirmSecret).toContainText('Your vote: For.')
    await press(confirmSecret.getByRole('button', { name: 'Cast vote', exact: true }))
    await confirmIfAsked(
      page,
      demoSecret('MEMO_DEMO_TOTP_SECRET'),
      page.getByText(/^Your vote on item \d+ is recorded\.$/),
    )
    await expect(page.getByText(/You voted at .+\./)).toBeVisible()
    await expect(page.getByText(/You voted For/)).toHaveCount(0)
    await checkPageA11y(page)

    // Home no longer lists either.
    await app.visit('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: `Vote: ${consent}` })).toHaveCount(0)
    await expect(page.getByRole('link', { name: secretTitle })).toHaveCount(0)
  })
})
