import type { Browser, Locator, Page } from '@playwright/test'
import { dhaka } from '../../actions'
import { as, at, expectLongForm, isPhone, WIDTHS } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { pageWidth } from '../../focus'
import { committeeId, MeetingApi, myId, type Draft } from '../../meetings'
import { pageAs } from '../../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task has a spec file of its own in this folder.
 */

// E09 T7: decisions, declarations and actions at the meeting (design §4.4). A Management Credit Committee meeting the
// company secretary prepares through the API, as `meeting-decisions.spec` does: an item for decision and one for
// noting, published (Demo Head of Finance asks the chair about the second), started with three members present, the
// first item's decision recorded.
const T7_LIMIT = 'Working capital limit, Meghna Agro'
const T7_REPORT = 'Watch list movements, October'

/** The meeting's id, in progress, with [T7_LIMIT] decided and a declaration on [T7_REPORT] waiting for the chair. */
async function meetingWithDecision(page: Page, browser: Browser, title: string): Promise<string> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  const created = await api.send<{ id: string }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: dhaka(-20),
    endsAt: dhaka(100),
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Credit Committee Room, Level 9',
  })
  let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
  const sectionOf = (name: string) => draft.sections.find((s) => s.title === name)?.id ?? ''
  for (const [section, name, purpose] of [
    ['For decision', T7_LIMIT, 'DECISION'],
    ['For noting', T7_REPORT, 'INFORMATION'],
  ] as const) {
    draft = await api.send<Draft>(
      `/meetings/${created.id}/agenda/items`,
      { kind: 'ITEM', sectionId: sectionOf(section), title: name, purpose, minutes: 10 },
      { version: draft.version },
    )
  }
  const itemOf = (name: string) => draft.sections.flatMap((s) => s.items).find((i) => i.title === name)?.id ?? ''
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'In person' },
    { version: draft.version },
  )
  let current = await api.get<{ version: number }>(`/meetings/${created.id}`)
  await api.send(`/meetings/${created.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })

  const members: string[] = []
  for (const role of [as.chair, 'headCredit', as.member] as const) {
    const member = await pageAs(browser, role)
    members.push(await myId(member))
    if (role === as.member) {
      await new MeetingApi(member).send(`/meetings/${created.id}/items/${itemOf(T7_REPORT)}/declarations`, {
        nature: 'My brother-in-law sits on the borrower’s board.',
        intent: 'ASK_CHAIR',
      })
    }
    await member.context().close()
  }
  current = await api.get<{ version: number }>(`/meetings/${created.id}`)
  await api.send(`/meetings/${created.id}/start`, {}, { version: current.version })
  await api.send(`/meetings/${created.id}/attendance/arrivals`, { userIds: members, mode: 'IN_PERSON' })
  await api.send(
    `/meetings/${created.id}/items/${itemOf(T7_LIMIT)}/decision`,
    { outcome: 'APPROVED', text: 'It was RESOLVED that the working capital limit be renewed for a year.' },
    { method: 'PUT' },
  )
  return created.id
}

/** A short form: a centred dialog on desktop (clear of both edges), a bottom sheet on phones. */
async function expectShortForm(dialog: Locator, width: number, wide: number) {
  await expect(dialog).toBeVisible()
  // Measured once it has come to rest: it opens with a zoom (owner feedback 2026-12-19).
  const across = await pageWidth(dialog.page())
  await expect.poll(async () => (await dialog.boundingBox())?.width).toBeCloseTo(isPhone(width) ? across : wide, 0)
  const box = await dialog.boundingBox()
  if (isPhone(width)) {
    expect(box?.width).toBeCloseTo(across, 0)
  } else {
    expect(box?.width).toBeCloseTo(wide, 0)
    expect(box?.x ?? 0).toBeGreaterThan(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(width)
  }
}

for (const width of WIDTHS) {
  test.describe(`decisions, declarations and actions at the meeting at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('Correct is a side sheet with every field, History a dialog; the declarations’ forms by length', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(180_000)
      const id = await meetingWithDecision(page, browser, `E2E decisions room ${String(width)} ${String(Date.now())}`)

      await app.visit(`/meetings/${id}`)
      await page.getByRole('tab', { name: 'Decisions' }).click()
      await page.getByRole('navigation', { name: 'Agenda' }).getByRole('button', { name: T7_LIMIT }).click()
      const panel = page.getByRole('region', { name: ` — ${T7_LIMIT}` })
      await expect(panel.getByText(/^APPROVED/)).toBeVisible()

      // Correct the decision: a side sheet (a tall bottom sheet on phones) with the whole form.
      const correct = panel.getByRole('button', { name: 'Correct', exact: true })
      await correct.click()
      const sheet = page.getByRole('dialog', { name: /^Correct the decision on Item \d+$/ })
      await expectLongForm(sheet, width)
      await expect(sheet.getByRole('radio', { name: 'Approved', exact: true })).toBeChecked()
      await expect(sheet.getByRole('button', { name: /^Record a vote/ })).toBeVisible()
      await expect(sheet.getByLabel(/^Why are you correcting it\?/)).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(correct).toBeFocused()

      // History: a 560 px dialog.
      const history = panel.getByRole('button', { name: 'History', exact: true })
      await history.click()
      const versions = page.getByRole('dialog', { name: /^History of the decision on Item \d+$/ })
      await expectShortForm(versions, width, 560)
      await expect(versions.getByText(/^Recorded .+ by /)).toBeVisible()
      await app.checkA11y()
      await versions.getByRole('button', { name: 'Close' }).click()
      await expect(versions).toBeHidden()
      await expect(history).toBeFocused()

      // The officers' declarations: Record the chair's decision is centred (three fields), Record a declaration a
      // side sheet.
      await page.getByRole('tab', { name: 'Declarations' }).click()
      const item = page.getByRole('region', { name: new RegExp(`^Item \\d+ ${T7_REPORT}$`) })
      await expect(item.getByText('Waiting for a decision')).toBeVisible()
      await item
        .getByRole('button', { name: /^Record the chair’s decision on Demo Head of Finance’s declaration/ })
        .click()
      const ruling = page.getByRole('dialog', { name: /^Record the chair’s decision — Demo Head of Finance, item / })
      await expectShortForm(ruling, width, 560)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(ruling).toBeHidden()

      await page.getByRole('button', { name: 'Record a declaration', exact: true }).click()
      const record = page.getByRole('dialog', { name: 'Record a declaration of interest' })
      await expectLongForm(record, width)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(record).toBeHidden()

      // Actions from the meeting: one card of rows, with Add an action for the meeting (the action form a side sheet),
      // under the decisions (and under the agenda) since the Meeting boards of 2026-12-17.
      await page.getByRole('tab', { name: 'Decisions' }).click()
      const actions = page.getByRole('region', { name: 'Actions from this meeting' })
      await actions.getByRole('button', { name: 'Add an action for the meeting' }).click()
      const form = page.getByRole('dialog', { name: /^New action/ })
      await expectLongForm(form, width)
      await page.keyboard.press('Escape')
      await expect(form).toBeHidden()
    })
  })
}
