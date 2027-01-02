import type { Locator, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../auth'
import { assertNoA11yViolations, expect, test } from '../fixtures'
import { nextMeetingPublished } from '../cycle'
import { checkPageA11y, committeeId, MeetingApi, type Draft } from '../meetings'
import { chooseLanguage } from '../preferences'
import { pageAs } from '../roles'

/**
 * The E06 minutes journey (T11, flows AD–AG) on a Management Credit Committee meeting (approved by circulation) the
 * company secretary prepares and holds through the API, with two items for discussion (no memo, so no decision is
 * needed before the draft goes to the chair):
 * - the secretary makes the draft from the committee's template and sends it to the chair;
 * - the chair (Demo Director) sends it back with a comment, which the secretary reads on the minutes page;
 * - sent again, the chair agrees and the minutes are circulated; Demo Head of Credit says "No comments";
 * - the secretary ends the comment period early, and the chair approves the minutes with their authenticator.
 * The editor (ONLYOFFICE) is not opened, and the member's Read opens the document viewer on a copy the smoke stack cannot
 * make (it has no document server): the viewer says so (the nightly stack has one; the record is covered by the
 * backend's tests).
 * axe finds nothing serious on the secretary's page, the chair's review and the approval, in English and in Arabic.
 */
interface Meeting {
  id: string
  version: number
  label?: string | null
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

/** Reads the minutes page again until [text] shows, each visit waiting a moment for the page to load what it reads. */
async function until(page: Page, path: string, text: string | RegExp) {
  await expect
    .poll(
      async () => {
        await page.goto(path)
        // isVisible() does not wait: give the page (and its comments) time to load after each visit.
        return page
          .getByText(text)
          .first()
          .waitFor({ timeout: 5_000 })
          .then(
            () => true,
            () => false,
          )
      },
      { timeout: 60_000, intervals: [2_000] },
    )
    .toBe(true)
}

test.describe('drafting, reviewing, circulating and approving the minutes', () => {
  test.use({ role: 'secretary' })

  test('the secretary drafts, the chair sends back then agrees, a member has no comments, the chair approves', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(300_000)
    const title = `E2E minutes ${String(Date.now())}`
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
    const section = draft.sections.find((s) => s.title === 'For decision')?.id
    if (!section) throw new Error('no section For decision')
    for (const name of ['Portfolio review', 'Recovery update']) {
      draft = await api.send<Draft>(
        `/meetings/${created.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section, title: name, purpose: 'DISCUSSION', minutes: 20 },
        { version: draft.version },
      )
    }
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
    current = await api.get<Meeting>(`/meetings/${created.id}`)
    await api.send(`/meetings/${created.id}/end`, {}, { version: current.version })
    const minutes = `/meetings/${created.id}/minutes`
    await nextMeetingPublished(page, created.id)

    // The secretary makes the draft: "Open the minutes" in the meeting page's header once the meeting is held.
    await app.visit(`/meetings/${created.id}`)
    await press(page.getByRole('toolbar', { name: 'Meeting actions' }).getByRole('link', { name: 'Open the minutes' }))
    await expect(page.getByRole('heading', { level: 1, name: /^Minutes of / })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Steps' })).toContainText('Comment period ended')
    await press(page.getByRole('button', { name: 'Make the draft' }))
    await expect(page.getByRole('region', { name: 'The draft' })).toContainText('Version', { timeout: 60_000 })
    // The steps wait until the draft's blocks are checked (the page polls meanwhile).
    await expect(page.getByRole('button', { name: 'Send to the chair' })).toBeEnabled({ timeout: 60_000 })
    await checkPageA11y(page)
    await press(page.getByRole('button', { name: 'Send to the chair' }))
    await press(
      page.getByRole('dialog', { name: 'Send the draft to the chair?' }).getByRole('button', { name: 'Send' }),
    )
    await expect(page.getByRole('region', { name: 'Where the minutes stand' })).toContainText(
      'With Demo Director for review',
    )

    // The chair sends it back with a comment.
    const chair = await pageAs(browser, 'director')
    await chair.goto(minutes)
    const review = chair.getByRole('region', { name: 'Your review' })
    await expect(review).toBeVisible()
    await checkPageA11y(chair)
    await review.getByRole('textbox', { name: /Comments to the secretary/ }).fill('Add the recovery figures')
    await press(review.getByRole('button', { name: 'Send back with comments' }))
    await chair.waitForURL((url) => url.pathname === `/meetings/${created.id}`)

    // The secretary reads the comment and sends the draft again; the chair agrees and it is circulated.
    await page.goto(minutes)
    await expect(page.getByText('Demo Director sent the draft back', { exact: false })).toBeVisible()
    await expect(page.getByText('“Add the recovery figures”')).toBeVisible()
    await press(page.getByRole('button', { name: 'Send to the chair' }))
    await press(
      page.getByRole('dialog', { name: 'Send the draft to the chair?' }).getByRole('button', { name: 'Send' }),
    )
    // The chair's page is read once the draft is with them (it failed locally once, read before the send landed).
    await expect(page.getByRole('region', { name: 'Where the minutes stand' })).toContainText(/^With .+ for review/)
    await chair.goto(minutes)
    await press(chair.getByRole('region', { name: 'Your review' }).getByRole('button', { name: 'Ready to circulate' }))
    await press(chair.getByRole('alertdialog').getByRole('button', { name: 'Ready to circulate' }))
    await expect(chair.getByText('You agreed the draft. It is now circulated for comments.')).toBeVisible()

    // A member says "No comments".
    const member = await pageAs(browser, 'headCredit')
    await member.goto(minutes)
    const actions = member.getByRole('toolbar', { name: 'Minutes actions' })
    const standing = member.getByRole('region', { name: 'Where the minutes stand' })
    await expect(standing).toContainText(/Send any comments by /)
    // Reads the minutes in the document viewer (redesign E09 T3): their copy, or, where the copy cannot be made (the
    // smoke stack has no document server), the viewer saying so in the copy's words. Escape is Back to the minutes.
    const read = actions.getByRole('button', { name: 'Read the minutes' })
    await press(read)
    const viewer = member.getByRole('dialog', { name: /^Draft minutes of Management Credit Committee/ })
    await expect(viewer.getByRole('button', { name: 'Back to the minutes' })).toBeVisible()
    await expect(
      viewer
        .getByRole('group', { name: /^Page 1 of \d+$/ })
        .or(viewer.getByText('The copy is being made. It opens by itself when it is ready.'))
        .or(viewer.getByText('The copy could not be shown. Try again later.'))
        .or(viewer.getByText('The record could not be made; the secretary has been told.')),
    ).toBeVisible({ timeout: 30_000 })
    await expect(viewer.getByRole('button', { name: /download|print/i })).toHaveCount(0)
    await assertNoA11yViolations(member)
    await member.keyboard.press('Escape')
    await expect(viewer).toBeHidden()
    await expect(read).toBeFocused()
    await press(actions.getByRole('button', { name: 'No comments' }))
    await press(
      member
        .getByRole('dialog', { name: 'Tell the secretary you have no comments on these minutes?' })
        .getByRole('button', { name: 'No comments' }),
    )
    await expect(standing).toContainText('You told the secretary you have no comments.')
    await member.context().close()

    // The secretary sees the answer and ends the comment period early.
    await until(page, minutes, 'No comments: Demo Head of Credit')
    await checkPageA11y(page)
    await press(page.getByRole('button', { name: 'More actions for the minutes' }))
    await page.getByRole('menuitem', { name: 'End the comment period now', exact: true }).press('Enter')
    const end = page.getByRole('dialog', { name: 'End the comment period now?' })
    await end.getByRole('textbox', { name: /Reason/ }).fill('The chair asked to approve today')
    await press(end.getByRole('button', { name: 'End the comment period' }))
    await expect(page.getByRole('region', { name: 'Where the minutes stand' })).toContainText(
      'Waiting for Demo Director to approve',
    )

    // The chair approves with their authenticator; in Arabic the approval reads right to left without findings.
    await chair.goto(minutes)
    const approve = chair.getByRole('toolbar', { name: 'Minutes actions' })
    await expect(chair.getByRole('region', { name: 'Where the minutes stand' })).toContainText(
      'When you approve, the minutes are locked and kept as the permanent record.',
    )
    await checkPageA11y(chair)
    await chooseLanguage(chair, 'العربية')
    await expect(chair.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(chair.getByRole('button', { name: 'اعتماد المحضر' })).toBeVisible()
    await checkPageA11y(chair)
    await chooseLanguage(chair, 'English')
    await press(approve.getByRole('button', { name: 'Approve the minutes' }))
    // What the approval places on the signing line is shown first (ADR-0084).
    const approving = chair.getByRole('dialog', { name: /^Approve the minutes of / })
    const placed = approving.getByRole('region', { name: 'What goes on the minutes' })
    await expect(placed).toContainText('Demo Director')
    await expect(placed).toContainText('The date and time are added when you approve')
    await checkPageA11y(chair)
    await press(approving.getByRole('button', { name: 'Approve the minutes' }))
    await confirmIfAsked(chair, demoSecret('MEMO_DEMO_TOTP_SECRET'), chair.getByText(/^Approved on /))
    await expect(chair.getByText(/^Approved on /)).toBeVisible()
    await expect(chair.getByRole('heading', { name: 'The record' })).toBeVisible()
    await chair.context().close()
  })
})
