import type { Browser, Locator, Page } from '@playwright/test'
import { dhaka } from './actions'
import { confirmIfAsked, demoSecret } from './auth'
import { chooseOption } from './choose'
import { openMemoAction } from './decide'
import { addApprover, fillDetails, saveApprovers, uploadWordFile } from './draft'
import { expect } from './fixtures'
import {
  agendaRow,
  checkPageA11y,
  dayFromNow,
  leaveMemoDocumentOut,
  MeetingApi,
  openAgendaItem,
  publishAgenda,
  type Draft,
} from './meetings'
import { chooseMemoType } from './memo-type'
import { pageAs } from './roles'

/**
 * The legs of the Phase 4 exit journey (`committee-cycle.spec`, E08 T8) as screens, each what an earlier epic's journey
 * does through the UI, made into one step the cycle can chain: the memo's committee panel (E02), the agenda builder
 * (E03), "Will you attend?" and declaring an interest (E04, E05), the register at the meeting (E05), the decision panel
 * (E06), the minutes' path by circulation (E06), the memo's route (Phase 2), the register of decisions (E08). Everything
 * here is done through the screens; nothing is prepared through the API.
 */

/** The memo's status badge. */
export function memoStatus(page: Page, text: string): Locator {
  return page.locator('[data-tone]', { hasText: text })
}

/** Opens [button]'s dialog on the memo at [memoUrl] and confirms it (with a step-up if asked), as `memo.spec` does. */
export async function memoAction(page: Page, memoUrl: string, button: string): Promise<void> {
  await page.goto(memoUrl)
  await openMemoAction(page, button)
  await page.getByRole('dialog').getByRole('button', { name: button }).click()
  await confirmIfAsked(page, demoSecret('MEMO_DEMO_TOTP_SECRET'), page.getByText('Done.'))
  await expect(page.getByText('Done.')).toBeVisible()
}

/** Uploads a Word document as the draft's document (the document step's "Upload your own Word file"). */
export async function uploadDocument(page: Page, text: string): Promise<void> {
  await uploadWordFile(page, text)
}

/** Names [approver] (typed [search], picked by [name]) as the memo's only approver and saves the route. */
export async function routeTo(page: Page, search: string, name: RegExp): Promise<void> {
  await addApprover(page, search, name)
  await saveApprovers(page)
}

/** The memo's committee panel. */
export function committeePanel(page: Page): Locator {
  return page.getByRole('region', { name: 'Committees' })
}

/**
 * E02 (`committee-escalation.spec`): Demo User's credit proposal of BDT [amount] for [customer], above the demo's BDT 10
 * million threshold, submitted and recommended at the credit desk by Demo Head of Credit; the route then waits for the
 * Management Credit Committee and the memo says so. [page] is the initiator's; the memo's address and number.
 */
export async function creditMemoToCommittee(
  page: Page,
  browser: Browser,
  { subject, customer, amount }: { subject: string; customer: string; amount: number },
): Promise<{ memoUrl: string; memoNumber: string }> {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'Credit proposal')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await fillDetails(page, async (details) => {
    await details.getByRole('textbox', { name: /Customer/ }).fill(customer)
    await details.getByRole('textbox', { name: /Facility amount/ }).fill(String(amount))
    await details.getByRole('radio', { name: 'Term loan' }).check()
  })
  await uploadDocument(page, `Term loan of BDT ${String(amount)} for ${customer}`)
  await memoAction(page, memoUrl, 'Submit')
  // Credit proposals are numbered on submit in their own series (a substring: the header isolates it).
  const numbered = page.getByText(/CR\/\d{4}-\d{2}\/\d{4}/).first()
  await expect(numbered).toBeVisible()
  const memoNumber = /CR\/\d{4}-\d{2}\/\d{4}/.exec((await numbered.textContent()) ?? '')?.[0] ?? ''
  expect(memoNumber).not.toBe('')

  const head = await pageAs(browser, 'headCredit')
  await memoAction(head, memoUrl, 'Recommend')
  await head.context().close()
  await page.goto(memoUrl)
  await expect(memoStatus(page, 'In review')).toBeVisible()
  await expect(page.getByText('With the Management Credit Committee', { exact: true }).first()).toBeVisible()
  await expect(committeePanel(page).getByText('Waiting for triage')).toBeVisible()
  await checkPageA11y(page)
  return { memoUrl, memoNumber }
}

/**
 * The Triage menu of the paper [subject] on the committee's Papers tab: "Triage ▾", named after the memo's number
 * ("Triage CR/2026-27/0042", redesign E09 T4), so the row is found by the subject.
 */
export function triageMenu(page: Page, subject: string): Locator {
  return page
    .getByRole('row')
    .filter({ hasText: subject })
    .getByRole('button', { name: /^Triage / })
}

/** E02 (flow M): the secretary accepts the paper [subject] from the committee's Papers tab, by keyboard. */
export async function acceptPaper(secretary: Page, committee: string, subject: string): Promise<void> {
  await secretary.goto('/committees')
  await secretary.getByRole('link', { name: committee }).click()
  await secretary.getByRole('tab', { name: /^Papers/ }).press('Enter')
  const triage = triageMenu(secretary, subject)
  await triage.focus()
  await triage.press('Enter')
  await secretary.getByRole('menuitem', { name: 'Accept', exact: true }).press('Enter')
  const dialog = secretary.getByRole('dialog', { name: 'Accept the paper' })
  await expect(dialog.getByText(/The memo keeps waiting for the committee’s decision/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
  await expect(secretary.getByText('Paper accepted.')).toBeVisible()
  await expect(triage).toHaveCount(0)
}

/** Whether the stack converts documents (ONLYOFFICE: nightly's documents stack and dev; not the PR smoke stack). */
export async function convertsDocuments(page: Page): Promise<boolean> {
  const editing = await page.request.get('/api/v1/files/editing')
  return editing.ok() && ((await editing.json()) as { enabled: boolean }).enabled
}

/**
 * E03 (`meeting-agenda.spec`, flows N and O): from the committee's Meetings tab, the secretary schedules [title] for now
 * (it started ten minutes ago, Dhaka time, for three hours: the invitations go out), opens the agenda builder, starts
 * the agenda from the committee's standard agenda and places the accepted paper [subject] from the tray. Placed after
 * the paper deadline, the item waits for the chair. Without a document converter the memo's Word document has no PDF for
 * members and would refuse the publication, so the secretary leaves it out of the pack (it stays with the memo). The
 * meeting's id and the builder's address.
 */
export async function scheduleNowAndPlace(
  page: Page,
  { committee, title, subject }: { committee: string; title: string; subject: string },
): Promise<{ meetingId: string; builder: string }> {
  const starts = dhaka(-10)
  const ends = dhaka(170)
  await page.goto('/committees')
  await page.getByRole('link', { name: committee }).click()
  await page.getByRole('tab', { name: 'Meetings' }).press('Enter')
  // A page of its own (owner feedback 2026-12-19); Schedule opens the new meeting's page.
  await page.getByRole('link', { name: 'Schedule a meeting' }).click()
  const sheet = page.getByRole('region', { name: 'Schedule a meeting', exact: true })
  await sheet.getByRole('textbox', { name: /^Title/ }).fill(title)
  await sheet.getByLabel(/^Date/).fill(starts.slice(0, 10))
  await sheet.getByLabel(/^From/).fill(starts.slice(11, 16))
  await sheet.getByLabel(/^To/).fill(ends.slice(11, 16))
  if (ends.slice(0, 10) !== starts.slice(0, 10)) {
    await sheet.getByRole('checkbox', { name: 'Ends on another day' }).check()
    await sheet.getByRole('textbox', { name: /^Ends on$/ }).fill(ends.slice(0, 10))
  }
  // The times are Dhaka's: the zone is chosen by city, whatever the organisation's (dev was on UTC before E06 T12).
  await chooseOption(sheet.getByRole('combobox', { name: /^Time zone/ }), /Dhaka/, {
    label: 'Search time zones',
    text: 'Dhaka',
  })
  await sheet.getByRole('radio', { name: 'In person' }).check()
  await sheet.getByRole('textbox', { name: /^Where/ }).fill('Credit Committee Room, Level 9')
  await checkPageA11y(page)
  await sheet.getByRole('button', { name: 'Schedule' }).click()
  await expect(page.getByText('Meeting scheduled. The members can see it now.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  const meetingId = new URL(page.url()).pathname.split('/').pop() ?? ''
  await page.getByRole('link', { name: 'Agenda builder', exact: true }).click()
  const builder = page.url()

  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(agendaRow(page, 'Welcome and apologies')).toBeVisible()
  const place = page
    .getByRole('listitem')
    .filter({ hasText: subject })
    .getByRole('button', { name: /^Add to agenda: / })
  await place.focus()
  await place.press('Enter')
  // Placed after the paper deadline: the builder says it goes to the chair first.
  const late = page.getByRole('dialog', { name: /^Add .+ to the agenda$/ })
  await expect(late).toContainText('This goes to the chair for agreement first')
  await late.getByRole('button', { name: 'Add to agenda' }).click()
  await expect(agendaRow(page, subject)).toBeVisible()
  await expect(page.getByText(/waiting for the chair/).first()).toBeVisible()
  await checkPageA11y(page)

  if (!(await convertsDocuments(page))) {
    // The memo's document is the item's one paper.
    const panel = await openAgendaItem(page, subject)
    await leaveMemoDocumentOut(page, panel)
    await panel.getByRole('button', { name: 'Close the item' }).press('Enter')
    await expect(panel).toBeHidden()
  }
  return { meetingId, builder }
}

/**
 * E03 (flows Q1 and Q2): the chair agrees to include the late item [subject] and agrees the agenda in the builder; the
 * secretary publishes the agenda.
 */
export async function chairAgreesAndPublish(
  page: Page,
  browser: Browser,
  { builder, subject }: { builder: string; subject: string },
): Promise<void> {
  const chair = await pageAs(browser, 'director')
  await chair.goto(builder)
  const late = chair.getByRole('region', { name: 'Late papers: your agreement is needed' })
  await expect(late).toContainText(subject)
  await late.getByRole('button', { name: 'Agree to include it' }).click()
  await expect(chair.getByText(`${subject} is agreed and will be published as a late paper.`).first()).toBeAttached()
  await chair.getByRole('button', { name: 'Agree the agenda' }).click()
  await chair
    .getByRole('alertdialog', { name: 'Agree the agenda?' })
    .getByRole('button', { name: 'Agree the agenda' })
    .click()
  await expect(chair.getByText('You agreed the agenda.').first()).toBeAttached()
  await chair.context().close()

  await page.goto(builder)
  await publishAgenda(page, { check: () => checkPageA11y(page) })
}

/** E05 (`meeting-replies.spec`, flow V): the member on [page] answers "Will you attend?" with "Yes, in person". */
export async function answerYesInPerson(page: Page, meetingId: string): Promise<void> {
  await page.goto(`/meetings/${meetingId}`)
  const card = page.getByRole('region', { name: 'Where the meeting stands' })
  const yes = card.getByRole('group', { name: 'Will you attend?' }).getByRole('button', { name: 'Yes, in person' })
  await yes.focus()
  await yes.press('Enter')
  await expect(card.getByRole('status')).toHaveText('Your answer is saved.')
  await expect(card.getByText(/^You said: Yes, in person/)).toBeVisible()
}

/** E04 (`declarations.spec`, flow S): the member on [page] declares [interest] on [item], leaving the room for it. */
export async function declareInterest(page: Page, meetingId: string, item: string, interest: string): Promise<void> {
  await page.goto(`/meetings/${meetingId}`)
  // "Declare an interest: {number} {item}" (names are matched as substrings).
  const declare = page
    .getByRole('button', { name: 'Declare an interest: ' })
    .and(page.getByRole('button', { name: item }))
  await declare.focus()
  await declare.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Declare an interest — ' })
  await expect(
    sheet.getByRole('radio', { name: /I will leave the room for this item\. \(recommended\)/ }),
  ).toBeChecked()
  await sheet.getByRole('textbox', { name: 'What is your interest?' }).fill(interest)
  await checkPageA11y(page)
  await sheet.getByRole('button', { name: 'Declare', exact: true }).press('Enter')
  await expect(
    page.getByText('Thank you. The secretary and the chair have been told. You will not see this item’s papers.'),
  ).toBeVisible()
  // The item's line says so in a badge (the `Meeting` boards, 2026-12-17).
  const line = page.getByRole('heading', { level: 4, name: item })
  await expect(page.getByRole('listitem').filter({ has: line }).first()).toContainText('You declared an interest')
}

/**
 * The table row whose row header is [name], or starts with it on a line of its own (Invitations and replies puts the
 * person's role under the name, 2026-12-17).
 */
export function rowOf(scope: Page | Locator, name: string): Locator {
  const page = 'page' in scope ? scope.page() : scope
  const header = page
    .getByRole('rowheader', { name, exact: true })
    .or(page.getByRole('rowheader').filter({ has: page.getByText(name, { exact: true }) }))
  return scope.getByRole('row').filter({ has: header })
}

/**
 * Presses [target] with the keyboard, once it is enabled: `focus` and `press` don't wait for that, and a key sent to a
 * disabled button is lost (Approve the minutes waits for the approver's signature to load, PR #435).
 */
export async function press(target: Locator): Promise<void> {
  await expect(target).toBeEnabled({ timeout: 30_000 })
  await target.focus()
  await target.press('Enter')
}

/**
 * The meeting page's command [command]: the step that moves the meeting on ("Start the meeting", "Mark as held") is a
 * button of its "Meeting actions" toolbar; the others are in that toolbar's ⋯ menu ("More actions for {meeting}").
 */
export async function meetingCommand(page: Page, command: string): Promise<void> {
  const tools = page.getByRole('toolbar', { name: 'Meeting actions' })
  // The toolbar first: counting its buttons before the page has loaded finds none (in a meeting it has no ⋯ menu).
  await expect(tools.getByRole('button').first()).toBeVisible({ timeout: 30_000 })
  const step = tools.getByRole('button', { name: command, exact: true })
  if ((await step.count()) > 0) {
    await press(step)
    return
  }
  await press(tools.getByRole('button', { name: /^More actions for / }))
  await page.getByRole('menuitem', { name: command, exact: true }).press('Enter')
}

/** Reads [path] again until [text] shows, each visit waiting a moment for the page to load (`minutes-approval.spec`). */
export async function readUntil(page: Page, path: string, text: string | RegExp): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.goto(path)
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

/**
 * The committee's next meeting, its agenda published with "Minutes of the previous meeting" (through the API, as the
 * secretary on [page]). Circulated minutes go onto it at once and stay there. Without one they go onto the next agenda
 * that any test publishes for the committee, which moves the minutes on under whoever is working on them.
 */
export async function nextMeetingPublished(page: Page, heldId: string): Promise<void> {
  const api = new MeetingApi(page)
  const { forumId } = await api.get<{ forumId: string }>(`/meetings/${heldId}`)
  const day = dayFromNow(60)
  const next = await api.send<{ id: string; version: number }>(`/forums/${forumId}/meetings`, {
    kind: 'ORDINARY',
    title: `E2E next meeting ${String(Date.now())}`,
    startsAt: `${day}T14:00:00`,
    endsAt: `${day}T16:00:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Credit Committee Room, Level 9',
  })
  let draft = await api.send<Draft>(`/meetings/${next.id}/agenda`, { from: 'TEMPLATE' })
  draft = await api.send<Draft>(
    `/meetings/${next.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  await api.send(`/meetings/${next.id}/schedule`, {}, { version: next.version })
  await api.send<Draft>(`/meetings/${next.id}/agenda/publish`, {}, { version: draft.version })
}

/**
 * E06 (`minutes-approval.spec`, flows AD–AG) for a committee whose minutes are approved by circulation: the secretary
 * makes the draft from the meeting page and sends it to the chair (Demo Director), who agrees it, so it is circulated;
 * [answering] says "No comments"; the secretary ends the comment period early and the chair approves the minutes with
 * their authenticator.
 */
export async function minutesByCirculation(
  page: Page,
  browser: Browser,
  { meetingId, answering }: { meetingId: string; answering: 'headFinance' | 'headCredit' },
): Promise<void> {
  const minutes = `/meetings/${meetingId}/minutes`
  await nextMeetingPublished(page, meetingId)
  await page.goto(`/meetings/${meetingId}`)
  await press(page.getByRole('toolbar', { name: 'Meeting actions' }).getByRole('link', { name: 'Open the minutes' }))
  await expect(page.getByRole('heading', { level: 1, name: /^Minutes of / })).toBeVisible()
  await press(page.getByRole('button', { name: 'Make the draft' }))
  await expect(page.getByRole('region', { name: 'The draft' })).toContainText('Version', { timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Send to the chair' })).toBeEnabled({ timeout: 60_000 })
  await checkPageA11y(page)
  await press(page.getByRole('button', { name: 'Send to the chair' }))
  await press(page.getByRole('dialog', { name: 'Send the draft to the chair?' }).getByRole('button', { name: 'Send' }))
  await expect(page.getByRole('region', { name: 'Where the minutes stand' })).toContainText(
    'With Demo Director for review',
  )

  const chair = await pageAs(browser, 'director')
  await chair.goto(minutes)
  await press(chair.getByRole('region', { name: 'Your review' }).getByRole('button', { name: 'Ready to circulate' }))
  await press(chair.getByRole('alertdialog').getByRole('button', { name: 'Ready to circulate' }))
  await expect(chair.getByText('You agreed the draft. It is now circulated for comments.')).toBeVisible()

  const member = await pageAs(browser, answering)
  await member.goto(minutes)
  const actions = member.getByRole('toolbar', { name: 'Minutes actions' })
  const standing = member.getByRole('region', { name: 'Where the minutes stand' })
  await expect(standing).toContainText(/Send any comments by /)
  await press(actions.getByRole('button', { name: 'No comments' }))
  await press(
    member
      .getByRole('dialog', { name: 'Tell the secretary you have no comments on these minutes?' })
      .getByRole('button', { name: 'No comments' }),
  )
  await expect(standing).toContainText('You told the secretary you have no comments.')
  await member.context().close()

  const name = answering === 'headFinance' ? 'Demo Head of Finance' : 'Demo Head of Credit'
  await readUntil(page, minutes, `No comments: ${name}`)
  await press(page.getByRole('button', { name: 'More actions for the minutes' }))
  await page.getByRole('menuitem', { name: 'End the comment period now', exact: true }).press('Enter')
  const end = page.getByRole('dialog', { name: 'End the comment period now?' })
  await end.getByRole('textbox', { name: /Reason/ }).fill('The chair asked to approve today')
  await press(end.getByRole('button', { name: 'End the comment period' }))
  await expect(page.getByRole('region', { name: 'Where the minutes stand' })).toContainText(
    'Waiting for Demo Director to approve',
  )

  await chair.goto(minutes)
  const approve = chair.getByRole('toolbar', { name: 'Minutes actions' })
  await checkPageA11y(chair)
  const approveMinutes = async () => {
    const answer = chair.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/minutes/confirm'),
    )
    await press(approve.getByRole('button', { name: 'Approve the minutes' }))
    await press(
      chair
        .getByRole('dialog', { name: /^Approve the minutes of / })
        .getByRole('button', { name: 'Approve the minutes' }),
    )
    return (await answer).status()
  }
  // Another journey that publishes this committee's next agenda links these minutes to it ("Minutes of the previous
  // meeting"), which changes them: when that falls between the chair's reading and approving, the approval is refused and
  // the page says so (PR #419: declarations.spec beside board-cycle.spec). The chair then reads them again and approves.
  if ((await approveMinutes()) === 412) {
    await expect(chair.getByText('Someone changed the minutes meanwhile.').first()).toBeVisible()
    await chair.reload()
    expect(await approveMinutes()).not.toBe(412)
  }
  await confirmIfAsked(chair, demoSecret('MEMO_DEMO_TOTP_SECRET'), chair.getByText(/^Approved on /))
  await expect(chair.getByText(/^Approved on /)).toBeVisible()
  await chair.context().close()
}

/**
 * E08 (flow AS): the register of decisions finds [expected] (a row's title) when [query] (a resolution or memo number)
 * is searched, as the person on [page]; the row.
 */
export async function findInRegister(page: Page, query: string, expected: string): Promise<Locator> {
  await page.goto('/decisions')
  const register = page.getByRole('search', { name: 'Search and filter decisions' })
  // The words search once they rest (2026-12-17: the Inbox's toolbar); the line over the table says what was found.
  await register.getByRole('searchbox', { name: 'Search decisions' }).fill(query)
  await expect(page.getByText(/^[\d,]+ decisions? · best match first$/)).toBeVisible()
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: expected }) })
  await expect(row).toHaveCount(1)
  return row
}
