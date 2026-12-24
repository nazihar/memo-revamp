import type { Browser, Locator, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { readyPanel } from '../books'
import { bigPdf } from '../committee-pages'
import { meetingCommand, minutesByCirculation, press } from '../cycle'
import { chooseDirectorMode, expectDirectorFrame, places } from '../director'
import { assertNoA11yViolations, expect, test } from '../fixtures'
import { checkPageA11y, committeeId, MeetingApi, type Draft } from '../meetings'
import { pageAs } from '../roles'

/**
 * The Phase 5 exit journey, the board cycle (overview §5, M3; E10 T1, design E10 §2), through the screens by keyboard
 * with axe at each state. Each step is an earlier epic's journey made a step:
 *  1. **E01/E02** The secretary publishes the agenda from the builder; the meeting's Board book panel shows the book
 *     compiled and every reader's watermarked copy made.
 *  2. **E02** Late change: the paper is replaced, the chair agrees to it in the builder when asked, and the secretary
 *     publishes revision 2; "What changed in revision 2" names the item.
 *  3. **E03/E04/E08** Demo Director, in director mode, opens their own copy from Board books, reads "What changed",
 *     highlights a search result, writes a note from the keyboard and shares it with the secretary.
 *  4. **E05/E07** The secretary starts the meeting and records attendance; the chair makes the item current from the
 *     agenda; the secretary prepares and opens an open-ballot vote; the chair votes For after a fresh code; the secretary
 *     closes the vote: carried, and the decision carries the counts.
 *  5. **E06 of Phase 4** Marked as held (the resolution is numbered); the minutes are drafted and approved by circulation.
 *  6. **E06** The record is made; the chair and the secretary sign it (step-up); Details says "Valid, test certificate"
 *     for both and Check signatures passes. The secretary issues the resolution's certified extract and signs it; its
 *     Details say the same.
 *  7. **Audit** The auditor's audit viewer lists each step's entry against the meeting, its book, vote, minutes, record
 *     and extract.
 *
 * **The committee is the Management Credit Committee** (E10 T1 C2, `log/T01.md`): the Board of Directors' chair is the
 * chairman's seat, whose holder has no sign-in and no signing certificate, and the board committees approve their
 * minutes at the next meeting; the MCC's chair (Demo Director) has a test certificate, sits in director mode by choice
 * and approves the minutes by circulation, so every step runs on the demo as seeded. E05's in-meeting journeys use it too.
 *
 * The minutes record is made from its Word document by the document server: on a stack without one (the PR stage's
 * smoke) the record fails and step 6 skips with the reason, as `sign-minutes.spec.ts` does; it runs in full in the
 * nightly's legs with ONLYOFFICE (`E2E_DOCUMENTS=1`), on the local stack and against dev. Everything is the journey's
 * own (a meeting titled with a stamp), so it runs again on drifting data. One worker, in order.
 */
test.describe.configure({ mode: 'serial' })

const TOTP = demoSecret('MEMO_DEMO_TOTP_SECRET')
const ITEM = 'Liquidity plan'
const MOTION = 'That the committee approves the liquidity plan for 2027.'
const NOTE = 'Ask treasury about the stress case'
/** The copies line once every copy is made (E02 T4). */
const MADE_COPIES = /\d+ cop(y|ies) made, each marked with its reader’s name/

interface LateRequests {
  version: number
  requests: { itemId: string; paperId?: string | null }[]
}

interface Meeting {
  id: string
  version: number
  label?: string | null
}

/** What the steps hand on to the next tests. */
const cycle = {
  stamp: String(Date.now()),
  meetingId: '',
  label: '',
  number: '',
  resolutionId: '',
  recordId: '',
  extractId: '',
  /** Whether step 6 signed the record, so step 7 looks for its entries. */
  signed: false,
}

/** A local date-time [minutes] from now in Asia/Dhaka (UTC+06:00 all year), as the meetings API takes it. */
function dhaka(minutes: number): string {
  return new Date(Date.now() + (6 * 60 + minutes) * 60_000).toISOString().slice(0, 16) + ':00'
}

/** The agenda item whose title is [title], on the meeting page. */
function itemCard(page: Page, title: string): Locator {
  return page.locator('li[data-agenda-item]').filter({ has: page.getByRole('heading', { level: 4, name: title }) })
}

/** The meeting's builder, from the meeting page's link. */
async function openBuilder(page: Page): Promise<void> {
  await page.goto(`/meetings/${cycle.meetingId}`)
  await press(page.getByRole('link', { name: 'Agenda builder', exact: true }))
  await expect(page.getByRole('button', { name: `Actions for ${ITEM}` })).toBeVisible({ timeout: 20_000 })
}

/** Publishes revision [n] from the builder, by keyboard, under axe. */
async function publishFromBuilder(page: Page, n: number): Promise<void> {
  await openBuilder(page)
  await press(page.getByRole('button', { name: `Publish revision ${String(n)}` }))
  const publishing = page.getByRole('dialog', { name: `Publish revision ${String(n)} of the agenda` })
  await expect(publishing).toBeVisible()
  // A later revision says in a line what changed.
  if (n > 1) await publishing.getByRole('textbox', { name: 'Note to members' }).fill('Liquidity plan updated')
  await checkPageA11y(page)
  await press(publishing.getByRole('button', { name: 'Publish', exact: true }))
  await expect(page.getByText(`Revision ${String(n)} of the agenda is published.`).first()).toBeAttached()
}

/** The chair agrees in the builder to what waits for them (a late paper, then the agenda), if anything does. */
async function chairAgreesIfAsked(browser: Browser): Promise<void> {
  const chair = await pageAs(browser, 'director')
  try {
    await chair.goto(`/meetings/${cycle.meetingId}`)
    await press(chair.getByRole('link', { name: 'Agenda builder', exact: true }))
    await expect(chair.getByRole('region', { name: 'For decision' })).toContainText(ITEM, { timeout: 20_000 })
    const late = chair.getByRole('region', { name: 'Late papers: your agreement is needed' })
    if (await late.isVisible()) {
      await press(late.getByRole('button', { name: 'Agree to include it' }).first())
      await expect(chair.getByText(/is agreed and will be published as a late paper\./).first()).toBeAttached()
    }
    const agree = chair.getByRole('button', { name: 'Agree the agenda' })
    if (await agree.isVisible()) {
      await checkPageA11y(chair)
      await press(agree)
      await press(
        chair.getByRole('alertdialog', { name: 'Agree the agenda?' }).getByRole('button', { name: 'Agree the agenda' }),
      )
      await expect(chair.getByText('You agreed the agenda.').first()).toBeAttached()
    }
  } finally {
    await chair.context().close()
  }
}

/** Polls the meeting's minutes records until one is READY or FAILED; the READY one's id, or '' when it failed. */
async function recordMade(api: MeetingApi): Promise<string> {
  const records = () => api.get<{ id: string; state: string }[]>(`/meetings/${cycle.meetingId}/minutes/records`)
  await expect
    .poll(async () => (await records()).some((r) => r.state === 'READY' || r.state === 'FAILED'), {
      timeout: 180_000,
      intervals: [2_000],
    })
    .toBe(true)
  return (await records()).find((r) => r.state === 'READY')?.id ?? ''
}

test.describe('the board cycle (Phase 5 exit, E10 T1)', () => {
  test.use({ role: 'secretary', viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 })

  test('publish and compile, a late change, the director reads and shares, a vote in the meeting, held, minutes approved', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(1_200_000)
    const api = new MeetingApi(page)
    let paper = ''

    await test.step('set-up by API: a Management Credit Committee meeting starting now, one item and its paper', async () => {
      const mcc = await committeeId(api, 'MCC')
      const created = await api.send<Meeting>(`/forums/${mcc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E board cycle ${cycle.stamp}`,
        startsAt: dhaka(-10),
        endsAt: dhaka(170),
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Credit Committee Room, Level 9',
      })
      cycle.meetingId = created.id
      let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')
      if (!section) throw new Error('no section For decision')
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title: ITEM, purpose: 'DECISION', minutes: 30 },
        { version: draft.version },
      )
      const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === ITEM)
      if (!item) throw new Error('no item')
      paper = await api.upload(created.id, 'liquidity-plan.pdf', bigPdf(12, 2_000))
      await api.send<Draft>(
        `/meetings/${created.id}/agenda/items/${item.id}/papers`,
        { fileId: paper },
        { version: draft.version },
      )
      // The meeting began ten minutes ago, so the paper is late: the chair (Demo Director) agrees it, and it is in
      // revision 1's book. Without that, revision 1 leaves it out and step 2 would read it as added, not replaced.
      const chair = await pageAs(browser, 'director')
      try {
        const chairApi = new MeetingApi(chair)
        const late = await chairApi.get<LateRequests>(`/meetings/${created.id}/agenda/late-requests`)
        let version = late.version
        for (const request of late.requests) {
          const answered = await chairApi.send<LateRequests>(
            `/meetings/${created.id}/agenda/late-requests/decisions`,
            { agree: true, itemId: request.itemId, paperId: request.paperId ?? null },
            { version },
          )
          version = answered.version
        }
      } finally {
        await chair.context().close()
      }
      draft = await api.get<Draft>(`/meetings/${created.id}/agenda/draft`)
      await api.send<Draft>(
        `/meetings/${created.id}/agenda/chair-agreement`,
        { onBehalf: true, note: 'In person' },
        { version: draft.version },
      )
      const current = await api.get<Meeting>(`/meetings/${created.id}`)
      await api.send(`/meetings/${created.id}/schedule`, {}, { version: current.version })
    })

    await test.step('1. compile and publish: the book compiled and every copy made', async () => {
      await publishFromBuilder(page, 1)
      cycle.label = (await api.get<Meeting>(`/meetings/${cycle.meetingId}`)).label ?? ''
      expect(cycle.label).toMatch(/^MCC \d+\/\d{4}$/)
      await app.visit(`/meetings/${cycle.meetingId}`)
      const panel = await readyPanel(page, 'Board book', /Revision 1 · \d+ pages/)
      await expect(panel).toContainText(MADE_COPIES, { timeout: 180_000 })
      await expect(panel.getByRole('progressbar')).toHaveCount(0)
      await app.checkA11y()
    })

    await test.step('2. late change: the paper replaced, the chair agrees, revision 2 published; what changed', async () => {
      await api.replace(paper, 'liquidity-plan.pdf', bigPdf(13, 2_000))
      await chairAgreesIfAsked(browser)
      await publishFromBuilder(page, 2)
      await app.visit(`/meetings/${cycle.meetingId}`)
      const panel = await readyPanel(page, 'Board book', /Revision 2 · \d+ pages/)
      await expect(panel).toContainText(MADE_COPIES, { timeout: 180_000 })
      await press(panel.getByText('What changed in revision 2'))
      await expect(
        panel.getByRole('listitem').filter({ hasText: new RegExp(`^Item [\\d.]+ · ${ITEM}: paper replaced$`) }),
      ).toHaveCount(1)
      await app.checkA11y()
    })

    await test.step('3. director mode: the own copy, what changed, a highlight and a note shared with the secretary', async () => {
      const director = await pageAs(browser, 'director')
      try {
        await chooseDirectorMode(director, 'ON')
        await director.setViewportSize({ width: 1440, height: 900 })
        await director.goto('/')
        await expectDirectorFrame(director)
        await press(places(director).getByRole('link', { name: 'Board books' }))
        await expect(director.getByRole('heading', { level: 1, name: 'Board books' })).toBeVisible()
        await press(
          director.getByRole('link', { name: `Open the book of Management Credit Committee — ${cycle.label}` }),
        )
        await expect(director).toHaveURL(/[?&]copy=mine(&|$)/)
        const viewer = director
          .getByRole('dialog', { name: /^Board book · / })
          .filter({ has: director.getByRole('button', { name: /^Revision 2, / }) })
        await expect(viewer.getByRole('group', { name: /^Page 1 of \d+$/ })).toContainText(/ · Copy [0-9A-Z]{8}/, {
          timeout: 60_000,
        })
        // The viewer is modal: the frame's places sit behind it, the director scale stays.
        await expect(director.locator('html')).toHaveAttribute('data-mode', 'director')

        // What changed since their copy of revision 1.
        await press(viewer.getByRole('button', { name: 'What changed' }))
        await expect(viewer).toContainText(`${ITEM}: paper replaced`)
        await assertNoA11yViolations(director)

        // A highlight on the paper's last page, found by Search, from the keyboard.
        await viewer.getByRole('region', { name: 'Pages' }).focus()
        await director.keyboard.press('f')
        const search = viewer.getByRole('region', { name: 'Search' })
        await search.getByRole('searchbox', { name: 'Search this book' }).fill('Page 13')
        await director.keyboard.press('Enter')
        const result = search
          .getByRole('list', { name: 'Results' })
          .getByRole('button', { name: /^Page \d+/ })
          .first()
        await press(result)
        await press(search.getByRole('button', { name: 'Highlight this' }))
        await expect(director.getByText(/^Highlight added on page \d+\.$/)).toBeVisible({ timeout: 20_000 })

        // A note from the keyboard on the same page, shared with the secretary.
        const tools = viewer.getByRole('group', { name: 'Mark the page' })
        await press(tools.getByRole('button', { name: 'Note', exact: true }))
        await press(viewer.getByRole('button', { name: 'Add without a mouse' }))
        const fresh = viewer.getByRole('button', {
          name: /^New note at the top right of page \d+\. Arrow keys move it\.$/,
        })
        await expect(fresh).toBeFocused()
        const notePage = /page (\d+)\./.exec((await fresh.getAttribute('aria-label')) ?? '')?.[1] ?? '1'
        await director.keyboard.press('Enter')
        const card = viewer.getByRole('dialog', { name: `Your note · page ${notePage}` })
        await expect(card.getByRole('textbox', { name: 'Your note' })).toBeFocused()
        await director.keyboard.type(NOTE)
        await press(card.getByRole('button', { name: 'Save' }))
        const marker = viewer.getByRole('button', { name: `Your note on page ${notePage}: ${NOTE}` })
        await expect(marker).toBeFocused()
        await press(marker)
        const opened = viewer.getByRole('dialog', { name: `Your note · page ${notePage}` })
        await press(opened.getByRole('button', { name: 'Share' }))
        const share = director.getByRole('dialog', { name: 'Share this note' })
        const who = share.getByRole('group', { name: 'Who can see this note' })
        const secretary = who.getByRole('checkbox', { name: /Company Secretary/ })
        await secretary.focus()
        await director.keyboard.press('Space')
        await expect(secretary).toBeChecked()
        await assertNoA11yViolations(director)
        await press(share.getByRole('button', { name: 'Share', exact: true }))
        await expect(director.getByText(/^Note shared with .+\. They have been told\.$/)).toBeVisible()
        await press(opened.getByRole('button', { name: 'Close the note' }))
        await press(viewer.getByRole('button', { name: 'Back to the meeting' }))
        await expect(viewer).toBeHidden()
      } finally {
        await chooseDirectorMode(director, 'AUTO')
        await director.context().close()
      }

      // The secretary has it among the notes shared with them.
      await expect
        .poll(
          async () => {
            const mine = await api.get<{ copy?: { copyId: string } | null }>(`/meetings/${cycle.meetingId}/book/mine`)
            if (!mine.copy) return false
            const list = await api.get<{ shared?: { body?: { text?: string } }[] }>(
              `/meetings/${cycle.meetingId}/book/annotations?copy=${mine.copy.copyId}`,
            )
            return (list.shared ?? []).some((s) => s.body?.text === NOTE)
          },
          { timeout: 60_000 },
        )
        .toBe(true)
    })

    await test.step('4. the vote: started, attendance, the chair presents, open ballot, the chair votes, closed', async () => {
      await page.goto(`/meetings/${cycle.meetingId}`)
      await meetingCommand(page, 'Start the meeting')
      await press(page.getByRole('dialog').getByRole('button', { name: 'Start the meeting', exact: true }))
      await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')
      const members = page.getByRole('table', { name: 'Members' })
      for (const name of ['Demo Director', 'Demo Head of Credit', 'Demo Head of Finance']) {
        await press(members.getByRole('button', { name: `In person: ${name}` }))
        await expect(page.getByText(`${name} is present in person.`)).toBeVisible()
      }
      await expect(page.getByRole('region', { name: 'Where the meeting stands' })).toContainText(/Quorate — meeting:/)
      await checkPageA11y(page)

      // The chair presents the item from the agenda (E07's strip).
      const chair = await pageAs(browser, 'director')
      try {
        await chair.setViewportSize({ width: 1440, height: 900 })
        await chair.goto(`/meetings/${cycle.meetingId}?tab=agenda`)
        await press(itemCard(chair, ITEM).getByRole('button', { name: /^Make item \d+ the current item$/ }))
        const strip = chair.getByRole('region', { name: 'The item in progress' })
        await expect(strip).toContainText(ITEM)
        await expect(strip).toContainText('Moved by you')
        await checkPageA11y(chair)

        // The secretary prepares and opens an open-ballot vote in the Decisions tab.
        await page.goto(`/meetings/${cycle.meetingId}`)
        await press(page.getByRole('tab', { name: 'Decisions' }))
        const agendaItem = page.getByRole('navigation', { name: 'Agenda' }).getByRole('button', { name: ITEM })
        await press(agendaItem)
        const decision = page.getByRole('region', { name: ` — ${ITEM}` })
        const vote = decision.getByRole('region', { name: /^Vote on item \d+$/ })
        await press(vote.getByRole('button', { name: 'Prepare a vote' }))
        const prepare = page.getByRole('dialog', { name: /^Prepare a vote — item \d+$/ })
        await prepare.getByRole('textbox', { name: /^The motion \(as it will be minuted\)/ }).fill(MOTION)
        await press(prepare.getByRole('combobox', { name: 'If carried' }))
        await press(page.getByRole('option', { name: 'Approved', exact: true }))
        await checkPageA11y(page)
        await press(prepare.getByRole('button', { name: 'Prepare the vote' }))
        await expect(vote).toContainText('If carried: Approved')
        await press(vote.getByRole('button', { name: 'Open the vote' }))
        await expect(page.getByText('The vote is open. Members can vote now.')).toBeVisible()
        await expect(vote).toContainText(/0 of \d+ have voted/)
        await checkPageA11y(page)

        // The chair votes For on the card that came to their page, after a fresh code.
        const card = chair.getByRole('region', { name: /^Vote on item \d+$/ }).filter({ hasText: MOTION })
        await expect(card).toBeVisible({ timeout: 30_000 })
        const here = card.getByRole('button', { name: 'Vote here' })
        if (await here.isVisible()) await press(here)
        await press(card.getByRole('group', { name: 'Your vote' }).getByRole('button', { name: /^Vote For on / }))
        const confirm = chair.getByRole('dialog', { name: 'You are voting For' })
        await expect(confirm).toContainText('You cannot change your vote.')
        await checkPageA11y(chair)
        await press(confirm.getByRole('button', { name: 'Vote For', exact: true }))
        const recorded = chair.getByText('Your vote is recorded: For.')
        await confirmIfAsked(chair, TOTP, recorded)
        await expect(recorded).toBeVisible()
      } finally {
        await chair.context().close()
      }

      // The secretary closes it: carried, and the decision is the vote's.
      const decision = page.getByRole('region', { name: ` — ${ITEM}` })
      const vote = decision.getByRole('region', { name: /^Vote on item \d+$/ })
      await expect(vote).toContainText(/1 of \d+ have voted/, { timeout: 30_000 })
      await press(vote.getByRole('button', { name: 'Close the vote' }))
      const close = page.getByRole('dialog', { name: /^Close the vote on item \d+\?$/ })
      await checkPageA11y(page)
      await press(close.getByRole('button', { name: 'Close the vote' }))
      await expect(page.getByText('The vote is closed. The result is recorded.')).toBeVisible()
      await expect(vote).toContainText('Carried: 1 for, 0 against, 0 abstained.')
      await expect(decision).toContainText('Decided by electronic vote (open ballot)')
      await expect(decision).toContainText('Carried: for 1, against 0.')
      await checkPageA11y(page)
    })

    await test.step('5. held: the resolution numbered; the minutes drafted and approved by circulation', async () => {
      await page.goto(`/meetings/${cycle.meetingId}`)
      await meetingCommand(page, 'Mark as held')
      const held = page.getByRole('dialog', { name: /as held\?$/ })
      await checkPageA11y(page)
      await press(held.getByRole('button', { name: 'Mark as held', exact: true }))
      await expect(held).toBeHidden()
      const mcc = await committeeId(api, 'MCC')
      await expect
        .poll(
          async () => {
            const register = await api.get<{ entries: { id: string; number?: string; meetingId?: string }[] }>(
              `/forums/${mcc}/resolutions?limit=200`,
            )
            const ours = register.entries.find((e) => e.meetingId === cycle.meetingId)
            cycle.resolutionId = ours?.id ?? ''
            cycle.number = ours?.number ?? ''
            return cycle.number
          },
          { timeout: 60_000 },
        )
        .toMatch(/^MCC\/\d{4}\/\d{3}$/)
      await minutesByCirculation(page, browser, { meetingId: cycle.meetingId, answering: 'headFinance' })
    })
  })

  test('6. sign: the minutes by the chair and the secretary, the extract by its issuer; valid, test certificate', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(600_000)
    test.skip(!cycle.meetingId, 'the cycle did not reach its minutes')
    const api = new MeetingApi(page)
    cycle.recordId = await recordMade(api)
    test.skip(!cycle.recordId, 'no document server on this stack: the minutes record could not be made')
    const minutes = `/meetings/${cycle.meetingId}/minutes`

    await test.step('the chair signs the minutes through the step-up', async () => {
      const chair = await pageAs(browser, 'director')
      try {
        await chair.goto(minutes)
        const card = chair.getByRole('region', { name: 'Signatures' })
        const sign = card.getByRole('button', { name: 'Sign the minutes' })
        await expect(sign).toBeVisible({ timeout: 60_000 })
        await press(sign)
        const dialog = chair.getByRole('dialog', { name: 'Sign the minutes record' })
        await expect(dialog).toContainText(
          /You are signing version \d+ of the minutes record \(\d+ pages?, fingerprint/,
        )
        await checkPageA11y(chair)
        await press(dialog.getByRole('button', { name: 'Sign', exact: true }))
        const row = card.getByRole('listitem').filter({ hasText: 'Chair' })
        await confirmIfAsked(chair, TOTP, async () => /Signed |Signing…/.test((await row.textContent()) ?? ''))
        await expect(row).toContainText(/Signed /, { timeout: 120_000 })
      } finally {
        await chair.context().close()
      }
    })

    await test.step('the secretary signs; fully signed; Details valid with a test certificate; Check signatures', async () => {
      await app.visit(minutes)
      const card = page.getByRole('region', { name: 'Signatures' })
      const sign = card.getByRole('button', { name: 'Sign the minutes' })
      await expect(sign).toBeVisible({ timeout: 60_000 })
      await press(sign)
      const dialog = page.getByRole('dialog', { name: 'Sign the minutes record' })
      await press(dialog.getByRole('button', { name: 'Sign', exact: true }))
      const fully = card.getByText('The minutes are fully signed.')
      await confirmIfAsked(
        page,
        TOTP,
        async () => (await fully.isVisible()) || (await card.getByText('Signing…').isVisible()),
      )
      await expect(fully).toBeVisible({ timeout: 120_000 })
      await checkPageA11y(page)
      await press(card.getByRole('button', { name: 'Details' }))
      const sheet = page.getByRole('dialog', { name: 'Signature details' })
      await expect(sheet.getByRole('region', { name: /^Chair: / })).toContainText('Valid, test certificate')
      await expect(sheet.getByRole('region', { name: /^Secretary: / })).toContainText('Valid, test certificate')
      await press(sheet.getByRole('button', { name: 'Check signatures' }))
      await expect(sheet).toContainText(/Checked just now\.|Last checked /, { timeout: 60_000 })
      await expect(sheet.getByRole('region', { name: /^Chair: / })).toContainText('Valid, test certificate')
      await expect(sheet.getByRole('region', { name: /^Secretary: / })).toContainText('Valid, test certificate')
      await checkPageA11y(page)
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    })

    await test.step('the secretary issues the certified extract and signs it; Details valid', async () => {
      expect(cycle.resolutionId, 'the resolution of the item').not.toBe('')
      await app.visit(`/resolutions/${cycle.resolutionId}`)
      await press(page.getByRole('button', { name: 'Issue a certified extract' }))
      const issue = page.getByRole('dialog', { name: 'Issue a certified extract' })
      await expect(issue).toContainText('It will say that the minutes of the meeting are approved.')
      await checkPageA11y(page)
      await press(issue.getByRole('button', { name: 'Confirm with your authenticator' }))
      const made = page.getByRole('link', { name: /^Open the certified extract of / })
      // Without a step-up the extract is made in the background: on dev it is still "being made" for a few seconds.
      const making = page.getByText('The extract is being made. It opens from here when ready.')
      await confirmIfAsked(page, TOTP, made.or(making))
      await expect(made).toBeVisible({ timeout: 120_000 })
      cycle.extractId = /\/extracts\/([^/]+)\/content/.exec((await made.getAttribute('href')) ?? '')?.[1] ?? ''
      const extracts = page.getByRole('region', { name: 'Certified extracts' })
      const sign = extracts.getByRole('button', { name: 'Sign', exact: true }).first()
      await expect(sign).toBeVisible({ timeout: 60_000 })
      await press(sign)
      const dialog = page.getByRole('dialog', { name: 'Sign the certified extract' })
      await expect(dialog).toContainText(`the certified extract of resolution ${cycle.number}`)
      await checkPageA11y(page)
      await press(dialog.getByRole('button', { name: 'Sign', exact: true }))
      const signed = extracts.getByText(/^Signed by /).first()
      await confirmIfAsked(page, TOTP, extracts.getByText(/^(Signed by |Signing…)/).first())
      await expect(signed).toBeVisible({ timeout: 120_000 })
      await press(extracts.getByRole('button', { name: 'Details' }).first())
      const sheet = page.getByRole('dialog', { name: 'Signature details' })
      await expect(sheet).toContainText('Valid, test certificate')
      await checkPageA11y(page)
      await page.keyboard.press('Escape')
      cycle.signed = true
    })
  })

  test('7. audit: each step is in the audit viewer, against the meeting', async ({ browser }) => {
    test.setTimeout(300_000)
    test.skip(!cycle.meetingId, 'the cycle did not run')
    // Each step's entries and what they name: the meeting (on it, or in its details: a book, copy, note, vote, the
    // minutes), else the record or the extract a signature is for. Step 6's only when it ran (a stack without the
    // document server skips it).
    const steps: [number, string, string][] = [
      [1, 'meeting.agenda.published', cycle.meetingId],
      [1, 'book.compiled', cycle.meetingId],
      [1, 'book.copies.issued', cycle.meetingId],
      [2, 'meeting.late.agreed', cycle.meetingId],
      [3, 'book.copy.opened', cycle.meetingId],
      [3, 'book.annotation.shared', cycle.meetingId],
      [4, 'meeting.started', cycle.meetingId],
      [4, 'meeting.attendance.recorded', cycle.meetingId],
      [4, 'vote.closed', cycle.meetingId],
      [5, 'meeting.ended', cycle.meetingId],
      [5, 'minutes.resolution.numbered', cycle.meetingId],
      [5, 'meeting.minutes_approved', cycle.meetingId],
      ...(cycle.signed
        ? ([
            [6, 'minutes.record.created', cycle.meetingId],
            [6, 'signature.request.completed', cycle.recordId],
            [6, 'minutes.extract.issued', cycle.meetingId],
            [6, 'signature.request.completed', cycle.extractId],
          ] as [number, string, string][])
        : []),
    ]
    const auditor = await pageAs(browser, 'auditor')
    try {
      await auditor.setViewportSize({ width: 1440, height: 900 })
      const api = new MeetingApi(auditor)
      const from = new Date(Number(cycle.stamp) - 60_000).toISOString()
      for (const [step, action, id] of steps) {
        expect(id, `step ${String(step)}: what ${action} names`).not.toBe('')
        // The viewer lists the step's entry…
        await auditor.goto('/admin/audit')
        const filters = auditor.getByRole('search', { name: 'Filter the entries' })
        await filters.getByRole('searchbox', { name: 'Search actions' }).fill(action)
        await expect(
          auditor.getByRole('row').filter({ hasText: action }).first(),
          `step ${String(step)}: an audit entry ${action}`,
        ).toBeVisible({ timeout: 30_000 })
        // …and one of them is this cycle's.
        const page = await api.get<{ items: object[] }>(
          `/admin/audit?action=${encodeURIComponent(action)}&from=${encodeURIComponent(from)}&limit=200`,
        )
        expect(
          page.items.some((e) => JSON.stringify(e).includes(id)),
          `step ${String(step)}: an entry ${action} against the meeting`,
        ).toBe(true)
      }
      await assertNoA11yViolations(auditor)
    } finally {
      await auditor.context().close()
    }
  })
})
