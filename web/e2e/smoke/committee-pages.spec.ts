import type { Browser, Locator, Page } from '@playwright/test'
import { dhaka } from '../actions'
import { as, at, isPhone, WIDTHS } from '../committee-pages'
import { assertNoA11yViolations, expect, test } from '../fixtures'
import { expectVisibleFocus, focused, lookOf, LOOKS, sideways, type Stop, stopsInMain } from '../focus'
import { pdf } from '../legacy'
import { committeeId, dayFromNow, MeetingApi, myId, type Draft } from '../meetings'
import { pageAs } from '../roles'

/**
 * The committee pages at 1280 and 390 px (redesign E09, design §3.3 and §10, test plan): each page opens under the real
 * CSP (the fixture fails the test on a violation) and passes axe (`app.visit`; `app.checkA11y` with a dialog, sheet or
 * menu open), by role (`as` in `../committee-pages`). T1 made the helpers and the gallery's Committee room; each E09
 * screen task appends a block for its pages. Append, don't reorder.
 */

// E09 T1: the gallery's Committee room, the committee pages' shared look.
for (const width of WIDTHS) {
  test.describe(`the committee room in the gallery at ${String(width)} px`, () => {
    test.use(at(width))

    test('the room size, the quorum line, cards as lines, the Triage menu and a long form in a side sheet', async ({
      app,
      page,
    }) => {
      await app.visit('/patterns')
      const room = page.getByRole('region', { name: 'Committee room' })
      await room.scrollIntoViewIfNeeded()
      // 17 px from 640 px, 16 on phones; the quorum in words, not by colour alone.
      await expect(room.getByText(/^The committee is asked/)).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')
      await expect(room.getByText('Quorate — 5 of 7 present, 4 needed.')).toBeVisible()
      await expect(room.getByText('Due soon', { exact: true })).toBeVisible()

      if (isPhone(width)) {
        // A card's numbered lines: "ALCO · Management", then "Chair: Amina Rahman · 9 members".
        const card = room.getByRole('list', { name: 'Committees' }).getByRole('listitem').first()
        await expect(card.locator('[data-row-title]')).toHaveText('Asset Liability Committee')
        await expect(card.locator('[data-phone-line="1"] > *')).toHaveText(['ALCO', 'Management'])
        await expect(card.locator('[data-phone-line="2"] > *')).toHaveText(['Chair: Amina Rahman', '9 members'])
      } else {
        const table = room.getByRole('table', { name: 'Committees' })
        await expect(table.getByRole('columnheader')).toHaveText(['Committee', 'Code', 'Type', 'Chair', 'Members'])
      }

      // The menu from words: a menu named by its trigger on desktop, a bottom sheet titled by it on phones.
      const triage = room.getByRole('button', { name: 'Triage P-2026-014' })
      await expect(triage).toHaveText('Triage')
      await triage.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: 'Triage P-2026-014' })
        : page.getByRole('menu', { name: 'Triage P-2026-014' })
      await expect(menu).toBeVisible()
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(triage).toBeFocused()

      // A long form: a side sheet at the end on desktop, a bottom sheet on phones.
      await room.getByRole('button', { name: 'Record a declaration' }).click()
      const sheet = page.getByRole('dialog', { name: 'Record a declaration' })
      await expect(sheet).toBeVisible()
      if (!isPhone(width)) {
        // At the end side: the right in English.
        const box = await sheet.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(width, 0)
        expect(box?.width).toBeLessThan(width)
      }
      await app.checkA11y()
      await sheet.getByRole('textbox', { name: /The interest/ }).fill('Director of the borrower’s parent company')
      await sheet.getByRole('button', { name: 'Record' }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByText('Recorded.')).toBeVisible()
    })
  })
}

/**
 * A PDF of [pages] pages, each saying "Page n" and carrying [padding] bytes of comment in its content stream, so the file
 * is large enough for PDF.js to read it in ranges (more than two 64 KiB chunks).
 */
function bigPdf(pages: number, padding: number): Buffer {
  const objects: string[] = ['<</Type/Catalog/Pages 2 0 R>>']
  const kids = Array.from({ length: pages }, (_, i) => `${String(4 + i)} 0 R`).join(' ')
  objects.push(`<</Type/Pages/Kids[${kids}]/Count ${String(pages)}>>`)
  objects.push('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>')
  // The page dictionaries together, then the contents: PDF.js reads every page's dictionary as it opens a file.
  for (let i = 0; i < pages; i += 1) {
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${String(4 + pages + i)} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
    )
  }
  for (let i = 0; i < pages; i += 1) {
    const content = `%${'x'.repeat(padding)}\nBT /F1 28 Tf 72 760 Td (Page ${String(i + 1)}) Tj ET`
    objects.push(`<</Length ${String(content.length)}>>\nstream\n${content}\nendstream`)
  }
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, i) => {
    offsets.push(body.length)
    body += `${String(i + 1)} 0 obj\n${object}\nendobj\n`
  })
  const xref = body.length
  body +=
    `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<</Size ${String(objects.length + 1)}/Root 1 0 R>>\nstartxref\n${String(xref)}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

// E09 T3: the document viewer on a paper of the agenda: a 40-page paper read in ranges, "n / m", the keys, the zoom on
// desktop, Back and Escape back to the paper's button, no download or print; axe and the CSP fixture (the text layer).
for (const width of WIDTHS) {
  test.describe(`the document viewer at ${String(width)} px`, () => {
    test.use({ ...at(width), role: 'director' })

    test('a 40-page paper opens on page 1, reads in ranges, moves by pages and zooms, and closes back to its button', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(180_000)
      // The secretary publishes a Board Risk Committee agenda with the paper, through the API.
      const secretary = await pageAs(browser, 'secretary')
      const api = new MeetingApi(secretary)
      const brc = await committeeId(api, 'BRC')
      const day = dayFromNow(28)
      const meeting = await api.send<{ id: string }>(`/forums/${brc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E viewer ${String(width)} ${String(Date.now())}`,
        startsAt: `${day}T10:00:00`,
        endsAt: `${day}T12:00:00`,
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Board Room, Level 12',
      })
      let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')
      if (!section) throw new Error('no For decision section')
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section.id, title: 'Liquidity plan', purpose: 'DECISION', minutes: 30 },
        { version: draft.version },
      )
      const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Liquidity plan')
      if (!item) throw new Error('no item')
      const bytes = bigPdf(40, 40_000)
      const file = await api.upload(meeting.id, 'liquidity-plan.pdf', bytes)
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
        { fileId: file },
        {
          version: draft.version,
        },
      )
      draft = await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/chair-agreement`,
        { onBehalf: true, note: 'By email' },
        { version: draft.version },
      )
      const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
      await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
      await api.send(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
      await secretary.context().close()

      // The director opens the paper from the agenda.
      const reads: (string | null)[] = []
      page.on('request', (request) => {
        if (/\/papers\/[^/]+\/content/.test(request.url())) reads.push(request.headers().range ?? null)
      })
      await app.visit(`/meetings/${meeting.id}`)
      const open = page.getByRole('button', { name: /^liquidity-plan\.pdf/ })
      await open.focus()
      await open.press('Enter')
      const viewer = page.getByRole('dialog', { name: 'liquidity-plan.pdf' })
      await expect(viewer.getByRole('group', { name: 'Page 1 of 40' }).locator('canvas')).toBeVisible({
        timeout: 30_000,
      })
      await expect(viewer.getByText('1 / 40', { exact: true })).toBeVisible()
      await expect(page).toHaveURL(/[?&]paper=/)
      // The text layer: page 1's words can be read and selected.
      await expect(viewer.getByRole('group', { name: 'Page 1 of 40' })).toContainText('Page 1')
      // Ranges, not the whole file: only the chunks the pages in view need.
      await expect.poll(() => reads.filter((r) => r?.startsWith('bytes=')).length).toBeGreaterThan(0)
      expect(reads.length).toBeLessThan(Math.ceil(bytes.length / 65_536))
      // No canvases far from the view.
      expect(await viewer.locator('canvas').count()).toBeLessThanOrEqual(8)
      await expect(viewer.getByRole('button', { name: /download|print/i })).toHaveCount(0)
      await expect(viewer.getByRole('link')).toHaveCount(0)
      await assertNoA11yViolations(page)

      // The keys: to the last page and back, said on request.
      const pages = viewer.getByRole('region', { name: 'Pages' })
      await expect(pages).toBeFocused()
      await page.keyboard.press('End')
      await expect(viewer.getByText('40 / 40', { exact: true })).toBeVisible()
      await expect(viewer.getByRole('group', { name: 'Page 40 of 40' })).toContainText('Page 40', { timeout: 30_000 })
      await page.keyboard.press('PageUp')
      await expect(viewer.getByText('39 / 40', { exact: true })).toBeVisible()
      await page.keyboard.press('Home')
      await expect(viewer.getByText('1 / 40', { exact: true })).toBeVisible()
      await page.keyboard.press('PageDown')
      await expect(viewer.getByText('2 / 40', { exact: true })).toBeVisible()

      // The zoom: + makes the pages wider than the window fits, 0 fits them again; on desktop the buttons too.
      const first = viewer.getByRole('group', { name: 'Page 1 of 40' })
      const fitted = (await first.boundingBox())?.width ?? 0
      await page.keyboard.type('+')
      await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeGreaterThan(fitted)
      await page.keyboard.type('0')
      await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeCloseTo(fitted, 0)
      if (isPhone(width)) {
        await expect(viewer.getByRole('button', { name: 'Zoom in' })).toHaveCount(0)
      } else {
        await viewer.getByRole('button', { name: 'Zoom out' }).click()
        await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeLessThan(fitted)
        await expect(viewer.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'false')
        await viewer.getByRole('button', { name: 'Fit width' }).click()
        await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeCloseTo(fitted, 0)
      }
      // Nothing scrolls sideways at the fitted width.
      expect(await pages.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)

      // Escape is Back: the viewer closes and the paper's button has the focus again.
      await page.keyboard.press('Escape')
      await expect(viewer).toBeHidden()
      await expect(open).toBeFocused()
      // Back to the agenda does the same.
      await open.press('Enter')
      await viewer.getByRole('button', { name: 'Back to the agenda' }).click()
      await expect(viewer).toBeHidden()
      await expect(open).toBeFocused()
    })
  })
}

// E09 T8: the agenda builder (design §4.5), for the MCC secretary, on a draft meeting four weeks ahead made through the
// API with the committee's standard agenda and one item. Desktop: a drag handle and a ⋯ menu per row. Phones: one
// column, no drag, every move in the ⋯ menu as a bottom sheet titled by the row. The item sheet's Who can see this has
// no "from the next release" line (E09-D15).
for (const width of WIDTHS) {
  test.describe(`the agenda builder at ${String(width)} px`, () => {
    test.use({ role: as.secretary, ...at(width) })

    test('the way back above the title, the status box, the rows with their menus, and the item sheet', async ({
      app,
      page,
    }) => {
      const item = `E2E agenda builder ${String(width)} ${String(Date.now())}`
      const api = new MeetingApi(page)
      const mcc = await committeeId(api, 'MCC')
      const meeting = await api.send<{ id: string }>(`/forums/${mcc}/meetings`, {
        kind: 'ORDINARY',
        title: `E2E agenda builder ${String(width)}`,
        startsAt: dhaka(28 * 24 * 60),
        endsAt: dhaka(28 * 24 * 60 + 90),
        timeZone: 'Asia/Dhaka',
        mode: 'IN_PERSON',
        location: 'Credit Committee Room, Level 9',
      })
      const draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
      const section = draft.sections.find((s) => s.title === 'For decision')?.id
      if (!section) throw new Error('no section For decision')
      await api.send<Draft>(
        `/meetings/${meeting.id}/agenda/items`,
        { kind: 'ITEM', sectionId: section, title: item, purpose: 'DECISION', minutes: 20 },
        { version: draft.version },
      )

      await app.visit(`/meetings/${meeting.id}/agenda`)
      const back = page.getByRole('link', { name: 'Back to the meeting' })
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toHaveText(/^Agenda: /)
      // Above the title (E03, Rules §5).
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await title.boundingBox())?.y ?? 0)
      await expect(page.getByText('Draft · not published yet')).toBeVisible()
      const row = page.getByRole('list', { name: 'For decision' }).getByRole('listitem').filter({ hasText: item })
      await expect(row).toContainText('20 min')
      // The page never scrolls sideways.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)

      const drag = page.getByRole('button', { name: `Drag to move: ${item}` })
      const actions = page.getByRole('button', { name: `Actions for ${item}` })
      if (isPhone(width)) {
        await expect(drag).toHaveCount(0)
        await expect(page.getByRole('button', { name: /^Drag to move: / })).toHaveCount(0)
      } else {
        await expect(drag).toBeVisible()
      }
      await actions.click()
      const menu = isPhone(width)
        ? page.getByRole('dialog', { name: `Actions for ${item}` })
        : page.getByRole('menu', { name: `Actions for ${item}` })
      await expect(menu).toBeVisible()
      const command = isPhone(width) ? 'button' : 'menuitem'
      for (const name of ['Move up', 'Move to position…']) await expect(menu.getByRole(command, { name })).toBeVisible()
      await app.checkA11y()
      await menu.getByRole(command, { name: 'Who can see this…' }).click()

      const sheet = page.getByRole('dialog', { name: `· ${item}` })
      await expect(sheet.getByRole('radio', { name: 'Only these people' })).toBeVisible()
      await expect(sheet.getByText(/from the next release/)).toHaveCount(0)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    })
  })
}

// E09 T10: an action and the action taken report (design §4.6). A direct action of the Board Risk Committee for Demo
// Director, sent through the API by the company secretary, as `committee-actions.spec` does.
interface SentAction {
  id: string
  version: number
}

/** A new direct action of BRC owned by Demo Director, sent to them; [secretary] is the company secretary's page. */
async function sentAction(secretary: Page, ownerId: string, title: string): Promise<string> {
  const api = new MeetingApi(secretary)
  const brc = await committeeId(api, 'BRC')
  const draft = await api.send<SentAction>(`/forums/${brc}/actions`, {
    title,
    sourceNote: 'Chair’s instruction (end-to-end test)',
    owner: { kind: 'PERSON', userId: ownerId },
    dueDate: dayFromNow(30),
  })
  await api.send<SentAction>(`/actions/${draft.id}/issue`, undefined, { version: draft.version })
  return draft.id
}

/** A long form: a side sheet at the end on desktop (the right in English), a tall bottom sheet on phones. */
async function expectLongForm(sheet: Locator, width: number) {
  await expect(sheet).toBeVisible()
  const box = await sheet.boundingBox()
  if (isPhone(width)) {
    expect(box?.width).toBeCloseTo(width, 0)
  } else {
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(width, 0)
    expect(box?.width).toBeLessThan(width)
  }
}

for (const width of WIDTHS) {
  test.describe(`an action and the action taken report at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as its owner', () => {
      test.use({ role: as.chair })

      test('“What you can do” heads the owner’s buttons; Post an update and Mark as done are long forms', async ({
        app,
        page,
        browser,
      }) => {
        test.setTimeout(120_000)
        const title = `E2E action page ${String(width)} ${String(Date.now())}`
        const secretary = await pageAs(browser, as.secretary)
        const id = await sentAction(secretary, await myId(page), title)
        await secretary.context().close()

        await app.visit(`/actions/${id}`)
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
        await expect(page.getByText(/^BRC A\d+\/\d{4} · Board Risk Committee$/)).toBeVisible()
        const next = page.getByRole('region', { name: 'What you can do' })
        await expect(next.getByRole('heading', { level: 2, name: 'What you can do' })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: 'Timeline' })).toBeVisible()

        for (const name of ['Post an update', 'Mark as done']) {
          const opener = next.getByRole('button', { name })
          await opener.click()
          const sheet = page.getByRole('dialog', { name })
          await expectLongForm(sheet, width)
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
          await expect(opener).toBeFocused()
        }
      })
    })

    test.describe('as the committee’s secretary', () => {
      test.use({ role: as.secretary })

      test('Record an update is a long form; the report has the way back, its sections in words and the key', async ({
        app,
        page,
        browser,
      }) => {
        test.setTimeout(120_000)
        const title = `E2E action officer ${String(width)} ${String(Date.now())}`
        const owner = await pageAs(browser, as.chair)
        const ownerId = await myId(owner)
        await owner.context().close()
        const id = await sentAction(page, ownerId, title)

        await app.visit(`/actions/${id}`)
        const officer = page.getByRole('region', { name: 'For the committee’s officers' })
        const record = officer.getByRole('button', { name: 'Record an update for the owner' })
        await record.click()
        const sheet = page.getByRole('dialog', { name: /^Record an update for / })
        await expectLongForm(sheet, width)
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        // Change the owner stays a centred dialog (one person and a reason).
        await officer.getByRole('button', { name: 'Change the owner' }).click()
        const changeOwner = page.getByRole('dialog', { name: 'Change the owner' })
        await expect(changeOwner).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(changeOwner).toBeHidden()

        // The demo's quarterly risk review: the report reads in words, the way back above its title.
        const api = new MeetingApi(page)
        const brc = await committeeId(api, 'BRC')
        const meetings = await api.get<{ items: { id: string; title: string }[] } | { id: string; title: string }[]>(
          `/forums/${brc}/meetings`,
        )
        const review = (Array.isArray(meetings) ? meetings : meetings.items).find(
          (m) => m.title === 'Quarterly risk review',
        )
        if (!review) throw new Error('no quarterly risk review')
        await app.visit(`/meetings/${review.id}/action-report`)
        const heading = page.getByRole('heading', { level: 1, name: /^Action taken report — / })
        await expect(heading).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        await expect(back).toHaveAttribute('href', `/meetings/${review.id}`)
        const [backBox, headingBox] = [await back.boundingBox(), await heading.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0)
        await expect(page.getByRole('heading', { level: 2, name: /^1\. / })).toBeVisible()
        const key = page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: 'Key' }) })
        await expect(key.getByText('Overdue or off track')).toBeVisible()
        await expect(page.locator('[data-rag]').first()).toHaveText(/\S/)
      })
    })
  })
}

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
  const box = await dialog.boundingBox()
  if (isPhone(width)) {
    expect(box?.width).toBeCloseTo(width, 0)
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
      // The room's reading size on the panel: 17 px from 640 px, 16 on phones.
      await expect(panel).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')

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

      await page.getByRole('button', { name: 'Record a declaration…' }).click()
      const record = page.getByRole('dialog', { name: 'Record a declaration of interest' })
      await expectLongForm(record, width)
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(record).toBeHidden()

      // Actions from the meeting: one card of rows, with Add an action for the meeting (the action form a side sheet).
      const actions = page.getByRole('region', { name: 'Actions from this meeting' })
      await actions.getByRole('button', { name: 'Add an action for the meeting' }).click()
      const form = page.getByRole('dialog', { name: /^New action/ })
      await expectLongForm(form, width)
      await page.keyboard.press('Escape')
      await expect(form).toBeHidden()
    })
  })
}

// E09 T5: the meeting page and My meetings (design §4.2). The company secretary sets up a Management Credit Committee
// meeting through the API (a published agenda with one item and its paper); Demo Head of Finance, a member, reads it.
/**
 * A scheduled MCC meeting [days] from now with a published agenda: one item with a paper. Its id, and its full name
 * ("Management Credit Committee — MCC 13/2026") once scheduling has numbered it.
 */
async function publishedMccMeeting(
  browser: Browser,
  title: string,
  days: number,
): Promise<{ id: string; name: string }> {
  const secretary = await pageAs(browser, as.secretary)
  const api = new MeetingApi(secretary)
  const mcc = await committeeId(api, 'MCC')
  const day = dayFromNow(days)
  const meeting = await api.send<{ id: string; version: number }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: `${day}T09:00:00`,
    endsAt: `${day}T10:30:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Board room, 7th floor',
  })
  let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections[0]
  if (!section) throw new Error('the MCC agenda has no section')
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Credit line renewal', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const itemId = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Credit line renewal')?.id
  if (!itemId) throw new Error('no item')
  const paper = await api.upload(meeting.id, 'credit-line.pdf', pdf('Credit line renewal'))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${itemId}/papers`,
    { fileId: paper },
    {
      version: draft.version,
    },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send<unknown>(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  // Scheduling numbers the meeting ("MCC 13/2026"); the meeting itself says so.
  const scheduled = await api.get<{ label: string | null }>(`/meetings/${meeting.id}`)
  await secretary.context().close()
  return { id: meeting.id, name: `Management Credit Committee — ${scheduled.label ?? title}` }
}

/** The meeting page's buttons smaller than 44 by 44 CSS pixels (Rules §11, decision 7; `smallTargets`). */
async function smallTargets(page: Page): Promise<string[]> {
  const small: string[] = []
  for (const target of await page.locator('main section').getByRole('button').all()) {
    if (!(await target.isVisible())) continue
    const box = await target.boundingBox()
    if (box && (box.height < 44 || box.width < 44)) {
      small.push(
        `${(await target.getAttribute('aria-label')) ?? (await target.innerText())}: ${String(box.width)}×${String(box.height)}`,
      )
    }
  }
  return small
}

for (const width of WIDTHS) {
  test.describe(`the meeting page and My meetings at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.member })

    test('a member reads one column: Will you attend, the agenda, a paper in the viewer; My meetings lists it', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      const title = `E2E room ${String(width)} ${String(Date.now())}`
      const meeting = await publishedMccMeeting(browser, title, 30)

      await app.visit(`/meetings/${meeting.id}`)
      const heading = page.getByRole('heading', { level: 1, name: meeting.name })
      await expect(heading).toBeVisible()
      // "Back to the committee" above the title; one column at the room's size; no officer's tab for a member.
      const back = page.getByRole('link', { name: 'Back to Management Credit Committee' })
      expect((await back.boundingBox())?.y ?? 0).toBeLessThan((await heading.boundingBox())?.y ?? 0)
      await expect(page.getByText(/Dhaka time$/).first()).toHaveCSS('font-size', isPhone(width) ? '16px' : '17px')
      await expect(page.getByRole('region', { name: 'Will you attend?' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: 'Agenda' })).toBeVisible()
      await expect(page.getByRole('tablist')).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'About this meeting' })).toContainText('Ordinary')
      expect(await smallTargets(page)).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)

      // A paper opens the viewer with "Back to the agenda", and the paper is in the address.
      const paper = page.getByRole('button', { name: /^credit-line\.pdf/ })
      await paper.click()
      await expect(page).toHaveURL(/[?&]paper=/)
      const back2 = page.getByRole('button', { name: 'Back to the agenda' })
      await expect(back2).toBeVisible({ timeout: 30_000 })
      await app.checkA11y()
      await back2.click()
      await expect(page).not.toHaveURL(/[?&]paper=/)
      await expect(paper).toBeFocused()

      // My meetings: the meeting under Coming up, with the answer asked for.
      await app.visit('/me/meetings')
      const coming = page.getByRole('region', { name: 'Coming up' })
      const card = coming.getByRole('article', { name: `${meeting.name} · In person` })
      await expect(card).toBeVisible()
      await expect(card.getByRole('link', { name: /^Open the meeting / })).toBeVisible()
    })
  })
}

for (const width of WIDTHS) {
  test.describe(`the meeting page for its secretary at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('the officers’ tabs: underlined on desktop, pills on a phone; the ⋯ menu by state', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      const title = `E2E room officers ${String(width)} ${String(Date.now())}`
      const meeting = await publishedMccMeeting(browser, title, 31)

      await app.visit(`/meetings/${meeting.id}`)
      const tabs = page.getByRole('tablist', { name: 'Parts of the meeting page' })
      await expect(tabs).toHaveAttribute('data-look', isPhone(width) ? 'pills' : 'underline')
      await expect(tabs.getByRole('tab')).toHaveText(['Agenda', 'Invitations and replies', 'Declarations'])
      expect(await smallTargets(page)).toEqual([])
      const menu = page.getByRole('button', { name: `Actions for ${meeting.name}` })
      await menu.click()
      const items = isPhone(width)
        ? page.getByRole('dialog', { name: `Actions for ${meeting.name}` })
        : page.getByRole('menu', { name: `Actions for ${meeting.name}` })
      await expect(items).toContainText('Start the meeting…')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    })
  })
}

// E09 T9: the minutes. A meeting of the Management Credit Committee that has minutes (the demo's "Monthly credit
// review", approved by circulation, on a fresh stack; another held one on an older stack), as its secretary and as a
// member.
async function heldMeetingOfMcc(api: MeetingApi): Promise<string> {
  const mcc = await committeeId(api, 'MCC')
  const page = await api.get<{ items: { id: string; title?: string | null; status: string }[] }>(
    `/forums/${mcc}/meetings?status=MINUTES_APPROVED&status=HELD`,
  )
  const meeting = page.items.find((m) => m.title === 'Monthly credit review') ?? page.items[0]
  if (!meeting) throw new Error('no held meeting of MCC')
  return meeting.id
}

for (const width of WIDTHS) {
  test.describe(`the minutes at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the secretary', () => {
      test.use({ role: as.secretary })

      test('Back above the title, the steps and the parts as cards at the room size', async ({ app, page }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        const title = page.getByRole('heading', { level: 1, name: /^Minutes — Management Credit Committee/ })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        await expect(back).toHaveAttribute('href', `/meetings/${meetingId}`)
        const [backBox, titleBox] = [await back.boundingBox(), await title.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0)
        // The steps: a row on desktop, one under another on phones.
        const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('listitem')
        await expect(steps).toHaveCount(5)
        const [first, second] = [await steps.nth(0).boundingBox(), await steps.nth(1).boundingBox()]
        if (isPhone(width)) expect(second?.y ?? 0).toBeGreaterThan(first?.y ?? 0)
        else expect(second?.y).toBe(first?.y)
        // 17 px from 640 px, 16 on phones; the room's buttons are 44 px.
        await expect(title.locator('xpath=ancestor::section[1]')).toHaveCSS(
          'font-size',
          isPhone(width) ? '16px' : '17px',
        )
        for (const button of await page.getByRole('main').getByRole('button').all()) {
          expect((await button.boundingBox())?.height ?? 44).toBeGreaterThanOrEqual(44)
        }
        await app.checkA11y()
      })
    })

    test.describe('as a member', () => {
      test.use({ role: as.member })

      test('the minutes to read, or the title and the meeting’s state with the sentence under them', async ({
        app,
        page,
      }) => {
        const meetingId = await heldMeetingOfMcc(new MeetingApi(page))
        await app.visit(`/meetings/${meetingId}/minutes`)
        await expect(
          page.getByRole('heading', { level: 1, name: /^Minutes — Management Credit Committee/ }),
        ).toBeVisible()
        await expect(
          page.getByRole('navigation', { name: 'Steps' }).or(page.getByText('This copy is not available to you.')),
        ).toBeVisible()
        await app.checkA11y()
      })
    })
  })
}

// E09 T4: Committees, a committee, a paper and My committees (design §4.1). The demo's Management Credit Committee.
for (const width of WIDTHS) {
  test.describe(`committees, a committee, a paper and My committees at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the administrator', () => {
      test.use({ role: as.admin })

      test('Committees as a table or cards; New committee a long form; the committee’s ⋯ menu', async ({
        app,
        page,
      }) => {
        await app.visit('/committees')
        await expect(page.getByRole('heading', { level: 1, name: 'Committees' })).toBeVisible()
        if (isPhone(width)) {
          const card = page
            .getByRole('list', { name: 'Committees you may see' })
            .getByRole('listitem')
            .filter({ has: page.getByRole('link', { name: 'Management Credit Committee', exact: true }) })
          await expect(card.locator('[data-phone-line="1"] > *').first()).toHaveText('MCC')
          await expect(card.locator('[data-phone-line="2"] > *').first()).toHaveText(/^Chair: /)
          await expect(card.locator('[data-phone-line="2"] > *').nth(1)).toHaveText(/ members?$/)
        } else {
          const table = page.getByRole('table', { name: 'Committees you may see' })
          await expect(table.getByRole('columnheader')).toHaveText([
            'Name',
            'Code',
            'Type',
            'Chair',
            'Members',
            'Status',
          ])
        }

        const add = page.getByRole('button', { name: 'New committee' })
        await add.click()
        const sheet = page.getByRole('dialog', { name: 'New committee' })
        await expectLongForm(sheet, width)
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(sheet).toBeHidden()
        await expect(add).toBeFocused()

        await page.getByRole('link', { name: 'Management Credit Committee', exact: true }).click()
        const heading = page.getByRole('heading', { level: 1, name: 'Management Credit Committee (MCC)' })
        await expect(heading).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to Committees' })
        const [backBox, headingBox] = [await back.boundingBox(), await heading.boundingBox()]
        expect(backBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0)
        await expect(page.getByRole('tablist', { name: 'Parts of the committee page' })).toHaveAttribute(
          'data-look',
          isPhone(width) ? 'pills' : 'underline',
        )
        await page.getByRole('button', { name: 'More actions' }).click()
        const menu = isPhone(width)
          ? page.getByRole('dialog', { name: 'More actions' })
          : page.getByRole('menu', { name: 'More actions' })
        await expect(menu).toBeVisible()
        await expect(menu.getByText('Dissolve')).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(menu).toBeHidden()
      })
    })

    test.describe('as the committee’s secretary', () => {
      test.use({ role: as.secretary })

      test('members as cards on phones, the papers with their Triage menu, a paper’s page and the meetings', async ({
        app,
        page,
      }) => {
        test.setTimeout(120_000)
        const api = new MeetingApi(page)
        const mcc = await committeeId(api, 'MCC')
        await app.visit(`/committees/${mcc}`)
        await expect(page.getByRole('heading', { level: 1, name: 'Management Credit Committee (MCC)' })).toBeVisible()
        if (isPhone(width)) {
          const members = page.getByRole('list', { name: /^Members on / })
          await expect(members.locator('[data-phone-line="1"]').first()).toBeVisible()
        } else {
          await expect(page.getByRole('table', { name: /^Members on / })).toBeVisible()
        }

        await page.getByRole('tab', { name: /^Submissions/ }).click()
        await expect(page).toHaveURL(/[?&]tab=submissions\b/)
        await expect(page.getByRole('button', { name: /^Waiting/, pressed: true })).toBeVisible()
        await app.checkA11y()
        const triage = page.getByRole('button', { name: /^Triage / }).first()
        if (await triage.isVisible()) {
          await expect(triage).toHaveText('Triage')
          await triage.click()
          const name = (await triage.getAttribute('aria-label')) ?? ''
          const menu = isPhone(width) ? page.getByRole('dialog', { name }) : page.getByRole('menu', { name })
          await expect(menu).toBeVisible()
          await app.checkA11y()
          await page.keyboard.press('Escape')
          await expect(menu).toBeHidden()
        }

        // A paper of the committee: the way back above the title, its timeline.
        const papers = await api.get<{ id: string }[]>(`/forums/${mcc}/submissions`)
        const first = papers[0]
        if (first) {
          await app.visit(`/committees/${mcc}/submissions/${first.id}`)
          const title = page.getByRole('heading', { level: 1, name: 'Paper for Management Credit Committee' })
          await expect(title).toBeVisible()
          const back = page.getByRole('link', { name: 'Back to Management Credit Committee' })
          const [backBox, titleBox] = [await back.boundingBox(), await title.boundingBox()]
          expect(backBox?.y ?? 0).toBeLessThan(titleBox?.y ?? 0)
          await expect(page.getByRole('list', { name: 'What has happened to the paper' })).toBeVisible()
          await app.checkA11y()
          await back.click()
          await expect(page.getByRole('tab', { name: /^Submissions/, selected: true })).toBeVisible()
        }

        await page.getByRole('tab', { name: 'Meetings' }).click()
        const lists = page.getByRole('tablist', { name: 'Which meetings' })
        await expect(lists.getByRole('tab')).toHaveText(['Upcoming', 'Past', 'Cancelled'])
        await expect(page.getByRole('button', { name: 'Schedule a meeting' })).toBeVisible()
        await app.checkA11y()
      })
    })

    test.describe('as a member', () => {
      test.use({ role: as.member })

      test('My committees: a card per membership, opening the committee', async ({ app, page }) => {
        await app.visit('/me/committees')
        await expect(page.getByRole('heading', { level: 1, name: 'My committees' })).toBeVisible()
        const card = page.getByRole('article', { name: 'Management Credit Committee' })
        await expect(card).toBeVisible()
        await expect(card.getByText(/· (votes|does not vote)/)).toBeVisible()
        await expect(card.getByRole('link', { name: 'Open Management Credit Committee' })).toBeVisible()
      })
    })
  })
}

// E09 T11: a resolution, the decisions and declarations registers, and committee analytics (design §4.6, §4.7), with
// the demo's held meetings and numbered resolutions.

/** The colour `--series-1` resolves to on this page (light or dark), as the browser writes a computed colour. */
async function seriesOne(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--series-1)'
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  })
}

/** [above] is drawn higher on the page than [below]. */
async function expectAbove(above: Locator, below: Locator) {
  const [a, b] = [await above.boundingBox(), await below.boundingBox()]
  expect(a?.y ?? 0).toBeLessThan(b?.y ?? 0)
}

for (const width of WIDTHS) {
  test.describe(`the registers and committee analytics at ${String(width)} px`, () => {
    test.use(at(width))

    test.describe('as the company secretary', () => {
      test.use({ role: as.secretary })

      test('analytics: cards on phones, bars in the first series colour, “All committee analytics” at the top', async ({
        app,
        page,
      }) => {
        await app.visit('/analytics/committees')
        const credit = page.getByRole('figure', { name: 'Management Credit Committee' })
        await expect(credit).toBeVisible()
        if (isPhone(width)) {
          await expect(credit.getByRole('table')).toHaveCount(0)
          const cards = credit.getByRole('list', { name: 'Management Credit Committee' }).getByRole('listitem')
          await expect(cards).toHaveCount(6)
          await expect(cards.first()).toContainText('Attendance')
        } else {
          await expect(credit.getByRole('table', { name: 'Management Credit Committee' })).toBeVisible()
        }
        const fill = credit.locator('[data-bar] .memo-bar').first()
        if ((await fill.count()) > 0) await expect(fill).toHaveCSS('background-color', await seriesOne(page))

        await credit.getByRole('link', { name: 'Committee detail' }).click()
        // The detail is one larger read over the period: give it the time a loaded stack takes.
        const heading = page.getByRole('heading', { level: 1, name: 'Management Credit Committee' })
        await expect(heading).toBeVisible({ timeout: 20_000 })
        await expect(page.getByRole('link', { name: 'All committee analytics' })).toBeVisible()
        await expect(page.getByRole('figure', { name: 'Papers on time' })).toBeVisible()
        await app.checkA11y()

        await page.getByRole('link', { name: 'Attendance per member' }).first().click()
        const caption = 'Management Credit Committee — attendance'
        await expect(page.getByRole('heading', { level: 1, name: caption })).toBeVisible()
        if (isPhone(width)) {
          await expect(page.getByRole('list', { name: caption })).toBeVisible()
          await expect(page.getByRole('combobox', { name: 'Order' })).toBeVisible()
        } else {
          await expect(page.getByRole('table', { name: caption })).toBeVisible()
        }
        await app.checkA11y()
      })

      test('the decisions register has Export in its header; a resolution has its one way back above the title', async ({
        app,
        page,
      }) => {
        await app.visit('/decisions')
        const exportButton = page.getByRole('button', { name: 'Export…' })
        await expect(exportButton).toBeVisible()
        await expectAbove(exportButton, page.getByRole('search', { name: 'Decisions' }))
        await expect(page.getByRole('heading', { level: 2, name: /^(Showing|No decisions)/ })).toBeVisible()

        const resolution = page.locator('a[href^="/resolutions/"]').first()
        await expect(resolution).toBeVisible()
        const href = await resolution.getAttribute('href')
        await app.visit(href ?? '/decisions')
        const title = page.getByRole('heading', { level: 1, name: /^Resolution / })
        await expect(title).toBeVisible()
        const back = page.getByRole('link', { name: 'Back to the meeting' })
        if ((await back.count()) > 0) await expectAbove(back, title)
        await expect(page.getByText(/^(Minutes|Memo)$/).first()).toBeVisible()
      })
    })

    test.describe('as the organisation administrator', () => {
      test.use({ role: as.admin })

      test('the declarations register: cards titled “{member} · {state}” on phones, a table on desktop', async ({
        app,
        page,
      }) => {
        await app.visit('/declarations')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Register of declarations of interest' }),
        ).toBeVisible()
        await expect(
          page.getByRole('search', { name: 'Filters' }).getByRole('button', { name: 'Search', exact: true }),
        ).toBeVisible()
        const caption = 'Declarations of interest, newest first'
        const empty = page.getByText('No declarations match these filters.')
        if (isPhone(width)) {
          const list = page.getByRole('list', { name: caption })
          await expect(list.or(empty).first()).toBeVisible()
          await expect(page.getByRole('table')).toHaveCount(0)
          if ((await list.count()) > 0) {
            await expect(list.locator('[data-row-title]').first()).toHaveText(
              /^.+ · (Leaving the room|Waiting for a decision|Taking part|Withdrawn)$/,
            )
          }
        } else {
          await expect(page.getByRole('table', { name: caption }).or(empty).first()).toBeVisible()
        }
      })
    })
  })
}

// E09 T6: attendance, invitations and the quorum on the meeting page, for its secretary.

/** The buttons in [scope] smaller than 44 by 44 CSS pixels (the attendance page's targets, Rules §11). */
async function smallIn(scope: Locator): Promise<string[]> {
  const small: string[] = []
  for (const target of await scope.getByRole('button').all()) {
    if (!(await target.isVisible())) continue
    const box = await target.boundingBox()
    if (box && (box.height < 44 || box.width < 44)) {
      small.push(
        `${(await target.getAttribute('aria-label')) ?? (await target.innerText())}: ${String(box.width)}×${String(box.height)}`,
      )
    }
  }
  return small
}

/** An MCC meeting that began 20 minutes ago in Dhaka, with a published agenda, still scheduled; its id. */
async function mccMeetingNow(page: Page, title: string): Promise<{ id: string; version: number }> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  const created = await api.send<{ id: string; version: number }>(`/forums/${mcc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: dhaka(-20),
    endsAt: dhaka(100),
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Credit Committee Room, Level 9',
  })
  let draft = await api.send<Draft>(`/meetings/${created.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections[0]
  if (!section) throw new Error('the MCC agenda has no section')
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Credit line renewal', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${created.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'In person' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${created.id}`)
  await api.send<unknown>(`/meetings/${created.id}/schedule`, {}, { version: current.version })
  await api.send<Draft>(`/meetings/${created.id}/agenda/publish`, {}, { version: draft.version })
  return api.get<{ id: string; version: number }>(`/meetings/${created.id}`)
}

for (const width of WIDTHS) {
  test.describe(`attendance, invitations and the quorum at ${String(width)} px`, () => {
    test.use({ ...at(width), role: as.secretary })

    test('the replies and the register as a table or cards, one-press arrivals, the quorum banner, 44 px targets', async ({
      app,
      page,
    }) => {
      test.setTimeout(240_000)
      const phone = isPhone(width)
      const meeting = await mccMeetingNow(page, `E2E attendance room ${String(width)} ${String(Date.now())}`)
      const member = 'Demo Head of Finance'

      // Invitations and replies: a table in a card on desktop, one card per person on a phone.
      await app.visit(`/meetings/${meeting.id}?tab=replies`)
      const replies = page.getByRole('tabpanel', { name: 'Invitations and replies' })
      await expect(replies.getByText(/^Replies:/)).toBeVisible()
      if (phone) {
        await expect(replies.getByRole('list', { name: 'Invitations and replies' })).toBeVisible()
        await expect(replies.getByRole('table')).toHaveCount(0)
      } else {
        await expect(replies.getByRole('table', { name: 'Invitations and replies' })).toBeVisible()
      }
      expect(await smallIn(replies)).toEqual([])
      const actions = replies.getByRole('button', { name: `Actions for ${member}` })
      await actions.click()
      const sheet = phone
        ? page.getByRole('dialog', { name: `Actions for ${member}` })
        : page.getByRole('menu', { name: `Actions for ${member}` })
      await expect(sheet).toContainText('Record an answer…')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()

      // The meeting starts: the register is the tab the secretary lands on, with the live quorum above the tabs.
      await new MeetingApi(page).send<unknown>(`/meetings/${meeting.id}/start`, {}, { version: meeting.version })
      await app.visit(`/meetings/${meeting.id}`)
      await expect(page.getByRole('tab', { name: 'Attendance' })).toHaveAttribute('aria-selected', 'true')
      const register = page.getByRole('tabpanel', { name: 'Attendance' })
      await expect(register.getByRole('heading', { name: /^Attendance — MCC \d+\/\d{4}$/ })).toBeVisible()
      const banner = page.getByRole('region', { name: 'Quorum' })
      await expect(banner).toContainText('Not quorate — the meeting is waiting for quorum')
      await expect(banner).toContainText('No decision can be recorded until quorum is restored.')
      const members = phone
        ? register.getByRole('list', { name: 'Members' })
        : register.getByRole('table', { name: 'Members' })
      await expect(members).toBeVisible()
      if (phone) await expect(register.getByRole('table')).toHaveCount(0)

      // One press records an arrival; the person's buttons become Left.
      await members.getByRole('button', { name: `In person: ${member}` }).click()
      await expect(page.getByText(`${member} is present in person.`)).toBeAttached()
      await expect(members.getByRole('button', { name: `Left: ${member}` })).toBeVisible()
      await expect(members.getByText(/^In person since /).first()).toBeVisible()
      expect(await smallIn(banner)).toEqual([])
      expect(await smallIn(register)).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)
      await app.checkA11y()

      // The row's ⋯: a menu on desktop, a bottom sheet titled by it on a phone.
      const more = members.getByRole('button', { name: `More for ${member}` })
      await more.click()
      const menu = phone
        ? page.getByRole('dialog', { name: `More for ${member}` })
        : page.getByRole('menu', { name: `More for ${member}` })
      await expect(menu).toContainText('Left at another time…')
      await app.checkA11y()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(more).toBeFocused()
    })
  })
}

/**
 * E09 T13, the close: every committee page at 390, 800, 1280 and 1440 px in light, dark, Arabic and dark Arabic, each
 * visit under axe and the CSP fixture (`app.visit`) with no sideways scroll (WCAG 1.4.10); then the keyboard order
 * through the pages and the document viewer in English and Arabic, and 400 % zoom (1280 px at 400 % is 320 × 256 CSS
 * px) on the same pages: each focused control named, outlined and not covered (WCAG 2.4.7, 2.4.11). The addresses are
 * the demo's own, found through the API (the Management Credit Committee, its held "Monthly credit review", the Board
 * Risk Committee's "Quarterly risk review" and its actions).
 */
interface Look {
  name: string
  theme: string
  locale: string
}
const DARK_ARABIC: Look = { name: 'dark Arabic', theme: 'dark', locale: 'ar' }

async function expectLook(page: Page, look: Look, where: string) {
  await expect(page.locator('html'), where).toHaveAttribute('dir', look.locale === 'ar' ? 'rtl' : 'ltr')
  if (look.theme === 'dark') await expect(page.locator('html'), where).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 }).first(), where).toBeVisible({ timeout: 20_000 })
  expect(await sideways(page), `${where} scrolls sideways`).toBe(0)
}

type Group = 'meetings' | 'registers' | 'admin' | 'member'

/** The pages of [group] for the role that sees them (see `T13_ROLES`), found through the API as that role. */
async function addressesOf(page: Page, group: Group): Promise<string[]> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  switch (group) {
    case 'meetings': {
      const held = await heldMeetingOfMcc(api)
      const brc = await committeeId(api, 'BRC')
      const brcMeetings = await api.get<{ items: { id: string; title?: string | null }[] }>(`/forums/${brc}/meetings`)
      const review = brcMeetings.items.find((m) => m.title === 'Quarterly risk review')
      const upcoming = await api.get<{ items: { id: string }[] }>(
        `/forums/${mcc}/meetings?status=DRAFT&status=SCHEDULED`,
      )
      const papers = await api.get<{ id: string }[]>(`/forums/${mcc}/submissions`)
      return [
        '/committees',
        `/committees/${mcc}`,
        ...(papers[0] ? [`/committees/${mcc}/submissions/${papers[0].id}`] : []),
        '/me/committees',
        '/me/meetings',
        `/meetings/${held}`,
        `/meetings/${held}/minutes`,
        ...(upcoming.items[0] ? [`/meetings/${upcoming.items[0].id}/agenda`] : []),
        ...(review ? [`/meetings/${review.id}/action-report`] : []),
      ]
    }
    case 'registers': {
      const brc = await committeeId(api, 'BRC')
      const resolutions = await api.get<{ entries: { id: string }[] }>(`/forums/${mcc}/resolutions`)
      const actions = await api.get<{ items: { id: string }[] }>(`/forums/${brc}/actions`)
      const members = await api.get<{ person?: { id: string } | null; role: string }[]>(`/forums/${mcc}/members`)
      const member = members.find((m) => m.role === 'MEMBER' && m.person)?.person
      return [
        '/decisions',
        ...(resolutions.entries[0] ? [`/resolutions/${resolutions.entries[0].id}`] : []),
        ...(actions.items[0] ? [`/actions/${actions.items[0].id}`] : []),
        '/analytics/committees',
        `/analytics/committees/${mcc}`,
        `/analytics/committees/${mcc}/attendance`,
        ...(member ? [`/analytics/committees/${mcc}/attendance/${member.id}`] : []),
      ]
    }
    case 'admin': {
      const types = await api.get<{ id: string; code: string }[]>('/admin/forum-types')
      return ['/admin/committee-types', ...(types[0] ? [`/admin/committee-types/${types[0].id}`] : []), '/declarations']
    }
    case 'member': {
      const held = await heldMeetingOfMcc(api)
      return ['/me/committees', '/me/meetings', `/meetings/${held}`, `/meetings/${held}/minutes`]
    }
  }
}

const T13_ROLES = {
  meetings: as.secretary,
  registers: as.secretary,
  admin: as.admin,
  member: as.member,
} as const satisfies Record<Group, string>

function everyCommitteePage(width: number, look: Look) {
  test.describe(`${String(width)} px, ${look.name}`, () => {
    for (const group of Object.keys(T13_ROLES) as Group[]) {
      test.describe(group, () => {
        test.use({ role: T13_ROLES[group] })

        test(`the ${group} pages`, async ({ app, page }) => {
          test.setTimeout(240_000)
          await page.setViewportSize({ width, height: isPhone(width) ? 844 : 900 })
          await lookOf(page, look.theme, look.locale)
          for (const address of await addressesOf(page, group)) {
            await app.visit(address)
            await expectLook(page, look, address)
          }
        })
      })
    }
  })
}

// The PR stage runs three combinations (a phone in light English, a tablet in dark Arabic, a wide screen in light
// English); the full matrix, every width in every look, runs with E2E_FULL_MATRIX=1 (each combination takes two to
// three minutes, too long for the PR shards), as E07 T12's administration pages.
test.describe('every committee page, three combinations (T13)', () => {
  const [LIGHT] = LOOKS
  everyCommitteePage(390, LIGHT)
  everyCommitteePage(800, DARK_ARABIC)
  everyCommitteePage(1440, LIGHT)
})

test.describe('every committee page at every width in every look (T13, E2E_FULL_MATRIX=1)', () => {
  test.skip(!process.env.E2E_FULL_MATRIX, 'The full matrix runs with E2E_FULL_MATRIX=1.')
  for (const width of [390, 800, 1280, 1440]) {
    for (const look of [...LOOKS, DARK_ARABIC]) everyCommitteePage(width, look)
  }
})

/** The stops of an open dialog, from its first control: Tab until the focus comes round again, up to [max]. */
async function stopsInDialog(page: Page, max = 12): Promise<Stop[]> {
  const stops: Stop[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    // The modal's focus guards (empty spans at its edges) pass the focus on as they get it: wait for that.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-base-ui-focus-guard') ?? false))
      .toBe(false)
    const stop = await focused(page)
    if (!stop || stops.some((s) => s.name === stop.name && s.role === stop.role)) break
    stops.push(stop)
  }
  return stops
}

/** A Board Risk Committee meeting four weeks ahead, scheduled with its agenda published and a three-page paper. */
async function meetingWithPaper(browser: Browser, title: string): Promise<string> {
  const secretary = await pageAs(browser, as.secretary)
  const api = new MeetingApi(secretary)
  const brc = await committeeId(api, 'BRC')
  const day = dayFromNow(28)
  const meeting = await api.send<{ id: string }>(`/forums/${brc}/meetings`, {
    kind: 'ORDINARY',
    title,
    startsAt: `${day}T10:00:00`,
    endsAt: `${day}T12:00:00`,
    timeZone: 'Asia/Dhaka',
    mode: 'IN_PERSON',
    location: 'Board Room, Level 12',
  })
  let draft = await api.send<Draft>(`/meetings/${meeting.id}/agenda`, { from: 'TEMPLATE' })
  const section = draft.sections.find((s) => s.title === 'For decision')
  if (!section) throw new Error('no For decision section')
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items`,
    { kind: 'ITEM', sectionId: section.id, title: 'Capital plan', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Capital plan')
  if (!item) throw new Error('no item')
  const file = await api.upload(meeting.id, 'capital-plan.pdf', bigPdf(3, 100))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
    { fileId: file },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  await api.send(`/meetings/${meeting.id}/agenda/publish`, {}, { version: draft.version })
  await secretary.context().close()
  return meeting.id
}

/** The pages the keyboard and 400 % passes cover: a list, a page with tabs, a register, analytics, a type's editor. */
const KEYBOARD_GROUPS: Group[] = ['meetings', 'registers', 'admin']

const viewerWords = {
  en: { pages: 'Pages', back: 'Back to the agenda' },
  ar: { pages: 'الصفحات', back: 'العودة إلى جدول الأعمال' },
} as const

test.describe('the committee pages by keyboard and at 400 % zoom (T13)', () => {
  for (const locale of ['en', 'ar'] as const) {
    for (const zoom of [false, true]) {
      const viewport = zoom ? { width: 320, height: 256 } : { width: 1280, height: 800 }
      const how = zoom ? 'at 400 % zoom' : 'by keyboard'
      for (const group of KEYBOARD_GROUPS) {
        test.describe(`${group} ${how} (${locale})`, () => {
          test.use({ role: T13_ROLES[group], viewport })

          test(`each stop named, outlined and uncovered${zoom ? '; nothing scrolls sideways' : ''}`, async ({
            app,
            page,
          }) => {
            test.setTimeout(300_000)
            await lookOf(page, 'light', locale)
            for (const address of await addressesOf(page, group)) {
              await app.visit(address)
              if (zoom) expect(await sideways(page), `${address} scrolls sideways`).toBe(0)
              expectVisibleFocus(await stopsInMain(page, 80), 1)
              if (zoom) expect(await sideways(page), `${address} scrolls sideways once tabbed through`).toBe(0)
            }
          })
        })
      }

      test.describe(`the document viewer ${how} (${locale})`, () => {
        test.use({ role: as.chair, viewport })

        test('Back, the zoom and the pages: each stop outlined and in view; the pages fit the width', async ({
          app,
          page,
          browser,
        }) => {
          test.setTimeout(180_000)
          const id = await meetingWithPaper(browser, `E2E viewer T13 ${locale} ${String(zoom)} ${String(Date.now())}`)
          await lookOf(page, 'light', locale)
          await app.visit(`/meetings/${id}`)
          const open = page.getByRole('button', { name: /^capital-plan\.pdf/ })
          await open.focus()
          await open.press('Enter')
          const viewer = page.getByRole('dialog', { name: 'capital-plan.pdf' })
          await expect(viewer.locator('canvas').first()).toBeVisible({ timeout: 30_000 })
          await assertNoA11yViolations(page)
          const words = viewerWords[locale]
          const pages = viewer.getByRole('region', { name: words.pages })
          await expect(pages).toBeFocused()
          expectVisibleFocus(await stopsInDialog(page), 2)
          expect(await sideways(page), 'the viewer scrolls sideways').toBe(0)
          expect(await pages.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
          await expect(viewer.getByRole('button', { name: words.back })).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(viewer).toBeHidden()
          await expect(open).toBeFocused()
        })
      })
    }
  }
})
