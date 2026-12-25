import type { Browser, Page } from '@playwright/test'
import { memoAction, memoStatus, routeTo, uploadDocument } from '../cycle'
import { openMemoAction } from '../decide'
import { addApprover, draftStep, saveApprovers } from '../draft'
import { expect, test } from '../fixtures'
import { expectVisibleFocus, LOOKS, lookOf, pageWidth, sideways, stopsInMain } from '../focus'
import { chooseMemoType } from '../memo-type'
import { chooseLanguage, chooseTheme } from '../preferences'
import { pageAs } from '../roles'

/**
 * The memo page frame (redesign E05 T7, design §4): the header, the five tabs in the address, the right column, the
 * phone layouts and the missing state, in light, dark and Arabic, with axe and the CSP fixture on every visit. T11–T19
 * append their pages here.
 */

/** A General memo with one approver (the head of credit), submitted; its address. */
async function memoInReview(page: Page, subject: string): Promise<string> {
  await page.goto('/memos/new')
  await chooseMemoType(page, 'General memo')
  await page.getByLabel('Subject').fill(subject)
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  const memoUrl = page.url()
  await uploadDocument(page, subject)
  await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
  await memoAction(page, memoUrl, 'Submit')
  await expect(memoStatus(page, 'In review')).toBeVisible()
  return memoUrl
}

function tabs(page: Page) {
  return page.getByRole('tablist', { name: 'Parts of the memo' })
}

test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('a memo in review: header, tabs in the address, right column; then returned, on a phone', async ({
    app,
    page,
    browser,
  }) => {
    test.setTimeout(150_000)
    const subject = `E2E memo page ${String(Date.now())}`
    const memoUrl = await memoInReview(page, subject)

    // 1280 px: the header, the five tabs, and the right column beside them.
    await app.visit(memoUrl)
    await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to Memos' })).toBeVisible()
    // The initiator's page in review (the Sent board): where it is now above the tabs, the timeline as the Overview,
    // no Watch (they follow it already) and no History tab (the timeline is its history).
    await expect(page.getByRole('region', { name: 'Where it is now' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Steps of this round' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Watch/ })).toHaveCount(0)
    // Each tab with its count where it has one (T17).
    await expect(tabs(page).getByRole('tab')).toHaveText(['Overview', /^Note sheet/, /^Attachments/, /^Linked memos/])
    const aside = page.getByRole('complementary', { name: 'Status and people' })
    const main = await tabs(page).boundingBox()
    const side = await aside.boundingBox()
    expect(side!.x).toBeGreaterThan(main!.x + main!.width - 1)

    // The tab is in the address and survives a reload.
    await tabs(page).getByRole('tab', { name: 'Note sheet' }).click()
    await expect(page).toHaveURL(/[?&]tab=notes/)
    await page.reload()
    await expect(tabs(page).getByRole('tab', { name: 'Note sheet' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('button', { name: 'Write a note' })).toBeVisible()
    await app.checkA11y()

    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('tab', { name: 'سجل الملاحظات' })).toBeVisible()
    await app.checkA11y()
    await chooseLanguage(page, 'English')
    await chooseTheme(page, 'System')

    // 390 px in review: one column, the tabs as pills.
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit(memoUrl)
    await expect(tabs(page)).toHaveAttribute('data-look', 'pills')
    await app.checkA11y()

    // Returned: on a phone, rows that open each part with "Back to the memo".
    const head = await pageAs(browser, 'headCredit')
    await head.goto(memoUrl)
    await openMemoAction(head, 'Return')
    await head
      .getByRole('dialog')
      .getByRole('textbox', { name: /Remark/ })
      .fill('Please add the annex.')
    await head.getByRole('dialog').getByRole('button', { name: 'Return' }).click()
    await expect(head.getByText('Done.')).toBeVisible()
    await head.context().close()

    await app.visit(memoUrl)
    await expect(memoStatus(page, 'Returned')).toBeVisible()
    // Back with its author (the `Returned` board, 2026-12-13): Why it came back quotes the remark, and the tabs stay,
    // as pills on a phone; rows that open each part are for the memos returned to someone else.
    await expect(page.getByRole('region', { name: 'Why it came back' })).toContainText('Please add the annex.')
    await expect(tabs(page)).toHaveAttribute('data-look', 'pills')
    await expect(tabs(page).getByRole('tab')).toHaveText(['Overview', /^Note sheet/, /^Attachments/, /^Linked memos/])
    await expect(page.getByRole('navigation', { name: 'More about this memo' })).toHaveCount(0)
    await app.checkA11y()
    await tabs(page).getByRole('tab', { name: 'Note sheet' }).click()
    await expect(page).toHaveURL(/[?&]tab=notes/)
    await app.checkA11y()
  })

  test('a memo that does not exist reads the same as one the person may not see', async ({ app, page }) => {
    await app.visit('/memos/00000000-0000-7000-8000-000000000000')
    await expect(
      page.getByRole('heading', { level: 1, name: 'This memo does not exist, or you cannot see it.' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to Memos' })).toBeVisible()
    await chooseTheme(page, 'Dark')
    await app.checkA11y()
    await chooseTheme(page, 'System')
  })
})

/**
 * The new memo page (the `NewMemo` board, 2026-12-13): the type and the subject, then what comes next on the draft, in
 * light, dark and Arabic, one column at every width; on the draft, the pencil beside the subject changes it in a dialog.
 */
test.describe('a new memo (T10)', () => {
  test.use({ role: 'user' })

  test('"Required." under Subject with the focus there, what comes next on the draft; the subject changed on the draft', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    await app.visit('/memos/new')
    await expect(page.getByRole('heading', { level: 1, name: 'New memo' })).toBeVisible()
    // A few types are choices, many a list (how many depends on what the stack's tenant has built).
    await expect(
      page.getByRole('radio', { name: /^General memo/ }).or(page.getByRole('combobox', { name: 'Memo type' })),
    ).toBeVisible()
    const next = page.getByRole('region', { name: 'Next, on the draft' })
    await expect(next).toBeVisible()
    await expect(next.getByRole('listitem').last()).toHaveText(/Approvers$/)

    // Nothing typed: the kit's rhythm, the button never disabled.
    await page.getByRole('button', { name: 'Create draft' }).click()
    const subject = page.getByRole('textbox', { name: /Subject/ })
    await expect(page.getByText('Required.')).toBeVisible()
    await expect(subject).toBeFocused()
    await expect(subject).toHaveAttribute('aria-invalid', 'true')
    await app.checkA11y()

    await chooseTheme(page, 'Dark')
    await expect(page.locator('html')).toHaveClass(/dark/)
    await app.checkA11y()
    await chooseLanguage(page, 'العربية')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 2, name: 'بعد ذلك، في المسودة' })).toBeVisible()
    await app.checkA11y()
    await chooseLanguage(page, 'English')
    await chooseTheme(page, 'System')

    // 390 px: one column, what comes next above Create draft.
    await page.setViewportSize({ width: 390, height: 844 })
    await app.visit('/memos/new')
    const below = await page.getByRole('button', { name: 'Create draft' }).boundingBox()
    const above = await next.boundingBox()
    expect(below!.y).toBeGreaterThan(above!.y)
    expect(await sideways(page)).toBe(0)
    await app.checkA11y()

    // A draft, then the pencil beside its subject: a dialog with the subject as it is.
    await page.setViewportSize({ width: 1280, height: 900 })
    const title = `E2E new memo page ${String(Date.now())}`
    await chooseMemoType(page, 'General memo')
    await subject.fill(title)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await page.getByRole('button', { name: 'Change the subject or classification' }).click()
    const dialog = page.getByRole('dialog', { name: 'Change the subject or classification' })
    await expect(dialog.getByRole('textbox', { name: /Subject/ })).toHaveValue(title)
    await app.checkA11y()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  })
})

test.describe('the draft (T18)', () => {
  test.use({ role: 'user' })

  test('numbered steps and the submit panel: Submit opens the step still to do, then submits', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    const title = `E2E draft page ${String(Date.now())}`
    await app.visit('/memos/new')
    await chooseMemoType(page, 'General memo')
    await page.getByRole('textbox', { name: /Subject/ }).fill(title)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const memoUrl = page.url()

    // No tabs on a draft (the `Draft` board, 2026-12-13): the steps, More options closed, and the submit panel.
    await expect(page.getByRole('tablist')).toHaveCount(0)
    const steps = page.getByRole('list', { name: 'Steps' })
    await expect(steps.getByRole('listitem')).toHaveCount(2)
    await expect(draftStep(page, 'Document')).toBeVisible()
    await expect(draftStep(page, 'Approvers')).toBeVisible()
    await expect(page.getByRole('button', { name: /^More options/ })).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('status').filter({ hasText: '2 steps left' })).toBeVisible()
    await expect(page.getByText('Still to do: Document and Approvers.')).toBeVisible()
    await expect(page.getByText('Only you and your co-authors can see this draft.')).toBeVisible()
    await app.checkA11y()

    // Not ready: Submit stays enabled and opens the first step still to do, with the focus on it. The document is
    // that step, open from the start; closed, Submit opens it again.
    await draftStep(page, 'Document')
      .getByLabel(/Upload your own Word file$/)
      .waitFor({ state: 'attached' })
    await draftStep(page, 'Approvers').getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(draftStep(page, 'Document').getByRole('button', { name: 'Add the document' })).toBeVisible()
    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await expect(draftStep(page, 'Document')).toBeFocused()
    await expect(draftStep(page, 'Document').getByLabel(/Upload your own Word file$/)).toBeAttached()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await uploadDocument(page, title)
    await expect(page.getByRole('status').filter({ hasText: '1 step left' })).toBeVisible()
    await addApprover(page, 'Head of Cr', /Demo Head of Credit/)
    // Added, not saved: the unsaved bar.
    await expect(draftStep(page, 'Approvers').getByText('Unsaved changes')).toBeVisible()
    await app.checkA11y()
    await saveApprovers(page)
    await expect(page.getByRole('status').filter({ hasText: 'Ready to submit' })).toBeVisible()
    await expect(page.getByText('Goes to Demo Head of Credit first.')).toBeVisible()

    await memoAction(page, memoUrl, 'Submit')
    await expect(memoStatus(page, 'In review')).toBeVisible()
  })
})

/**
 * The close of E05 (T20): the approver's page in review at 390, 800, 1280 and 1440 px in light, dark and Arabic; the
 * keyboard order through it in English and Arabic; and 400 % zoom (1280 px at 400 % is 320 × 256 CSS px, WCAG 1.4.10)
 * on the approver's page, a returned memo, the draft and the new memo. Each focused control must show its outline and
 * not sit under the top bar or the phone's decision bar (WCAG 2.4.7, 2.4.11).
 */
const words = {
  en: {
    decision: 'Your decision',
    approve: 'Approve',
    tabs: 'Parts of the memo',
    aside: 'Status and people',
    back: 'Back to Memos',
  },
  ar: {
    decision: 'قرارك',
    approve: 'موافقة',
    tabs: 'أجزاء المذكرة',
    aside: 'الحالة والأشخاص',
    back: 'العودة إلى المذكرات',
  },
}

/** One memo in review per worker, with the head of credit as its approver. */
let approverMemo: string | undefined
async function approverMemoUrl(browser: Browser): Promise<string> {
  if (!approverMemo) {
    const initiator = await pageAs(browser, 'user')
    approverMemo = await memoInReview(initiator, `E2E memo page at every width ${String(Date.now())}`)
    await initiator.context().close()
  }
  return approverMemo
}

test.describe('the approver’s page at every width (T20)', () => {
  test.use({ role: 'headCredit' })

  for (const width of [390, 800, 1280, 1440]) {
    for (const look of LOOKS) {
      test(`${String(width)} px, ${look.name}`, async ({ app, page, browser }) => {
        test.setTimeout(120_000)
        const w = words[look.locale]
        const rtl = look.locale === 'ar'
        const memoUrl = await approverMemoUrl(browser)
        await page.setViewportSize({ width, height: 900 })
        await lookOf(page, look.theme, look.locale)
        await app.visit(memoUrl)
        await expect(page.locator('html')).toHaveAttribute('dir', rtl ? 'rtl' : 'ltr')
        if (look.theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
        await expect(page.getByRole('link', { name: w.back })).toBeVisible()
        const decisions = page.getByRole('toolbar', { name: w.decision })
        await expect(decisions.getByRole('button', { name: w.approve })).toBeVisible()
        const tabs = page.getByRole('tablist', { name: w.tabs })
        await expect(tabs).toBeVisible()
        expect(await sideways(page)).toBe(0)

        const tabsBox = (await tabs.boundingBox())!
        if (width < 640) {
          // One column: the tabs as pills, the decisions in a bar along the bottom of the window (the bar may hold a
          // line above the buttons, so the fixed bar is measured, not the toolbar in it).
          await expect(tabs).toHaveAttribute('data-look', 'pills')
          const fixed = (await page.locator('[data-slot="decision-bar"]').boundingBox())!
          expect(Math.round(fixed.y + fixed.height)).toBe(900)
          expect(Math.round(fixed.width)).toBe(await pageWidth(page))
        } else {
          const aside = (await page.getByRole('complementary', { name: w.aside }).boundingBox())!
          if (width >= 1024) {
            // The right column beside the tabs: on the end side, so on the left in Arabic.
            if (rtl) expect(aside.x + aside.width).toBeLessThan(tabsBox.x + 1)
            else expect(aside.x).toBeGreaterThan(tabsBox.x + tabsBox.width - 1)
          } else {
            expect(aside.y).toBeGreaterThan(tabsBox.y + tabsBox.height)
          }
        }
        await app.checkA11y()
      })
    }
  }
})

test.describe('the approver’s page by keyboard (T20)', () => {
  test.use({ role: 'headCredit', viewport: { width: 1280, height: 800 } })

  for (const locale of ['en', 'ar'] as const) {
    test(`the way back, Watch, one stop for the tabs, the part, then the decisions, each with its outline (${locale})`, async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(120_000)
      const w = words[locale]
      const memoUrl = await approverMemoUrl(browser)
      await lookOf(page, 'light', locale)
      await app.visit(memoUrl)
      const stops = await stopsInMain(page)
      expectVisibleFocus(stops)
      expect(stops[0]?.name).toBe(w.back)
      // The tab list is one stop (the chosen tab); the arrow keys move between the tabs.
      expect(stops.filter((s) => s.role === 'tab')).toHaveLength(1)
      // The page in reading order: the main column, then the right column with the decisions.
      const firstAside = stops.findIndex((s) => s.where === 'aside')
      expect(firstAside).toBeGreaterThan(stops.findIndex((s) => s.role === 'tab'))
      expect(stops.slice(firstAside).some((s) => s.name === w.approve)).toBe(true)

      // The arrows move along the tabs in the reading direction, and Enter opens the tab.
      const tabs = page.getByRole('tablist', { name: w.tabs })
      await tabs.getByRole('tab', { selected: true }).focus()
      await page.keyboard.press(locale === 'ar' ? 'ArrowLeft' : 'ArrowRight')
      const second = tabs.getByRole('tab').nth(1)
      await expect(second).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(second).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(/[?&]tab=notes/)
    })
  }
})

test.describe('400 % zoom (T20)', () => {
  test.describe('the approver', () => {
    test.use({ role: 'headCredit', viewport: { width: 320, height: 256 } })

    for (const locale of ['en', 'ar'] as const) {
      test(`the page reflows to 320 px; nothing focused sits under the decision bar (${locale})`, async ({
        app,
        page,
        browser,
      }) => {
        test.setTimeout(120_000)
        const w = words[locale]
        const memoUrl = await approverMemoUrl(browser)
        await lookOf(page, 'light', locale)
        await app.visit(memoUrl)
        await expect(page.getByRole('toolbar', { name: w.decision })).toBeVisible()
        expect(await sideways(page)).toBe(0)
        const stops = await stopsInMain(page)
        expectVisibleFocus(stops)
        expect(stops.at(-1)?.name).toBe(w.approve)
        expect(await sideways(page)).toBe(0)
      })
    }
  })

  test.describe('the initiator', () => {
    test.use({ role: 'user', viewport: { width: 320, height: 256 } })

    test('a returned memo, the draft and the new memo reflow to 320 px, each control focusable in view', async ({
      app,
      page,
      browser,
    }) => {
      test.setTimeout(180_000)
      // The new memo page.
      await app.visit('/memos/new')
      expect(await sideways(page)).toBe(0)
      expectVisibleFocus(await stopsInMain(page))

      // A draft.
      const title = `E2E memo page at 400 % ${String(Date.now())}`
      await chooseMemoType(page, 'General memo')
      await page.getByRole('textbox', { name: /Subject/ }).fill(title)
      await page.getByRole('button', { name: 'Create draft' }).click()
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
      const memoUrl = page.url()
      await app.visit(memoUrl)
      expect(await sideways(page)).toBe(0)
      expectVisibleFocus(await stopsInMain(page))

      // Returned: the rows that open each part.
      await page.setViewportSize({ width: 1280, height: 900 })
      await uploadDocument(page, title)
      await routeTo(page, 'Head of Cr', /Demo Head of Credit/)
      await memoAction(page, memoUrl, 'Submit')
      await expect(memoStatus(page, 'In review')).toBeVisible()
      const head = await pageAs(browser, 'headCredit')
      // The new context takes this describe's 320 px; the head returns it from the desktop's Your decision card.
      await head.setViewportSize({ width: 1280, height: 900 })
      await head.goto(memoUrl)
      await openMemoAction(head, 'Return')
      await head
        .getByRole('dialog')
        .getByRole('textbox', { name: /Remark/ })
        .fill('Please add the annex.')
      await head.getByRole('dialog').getByRole('button', { name: 'Return' }).click()
      await expect(head.getByText('Done.')).toBeVisible()
      await head.context().close()

      await page.setViewportSize({ width: 320, height: 256 })
      await app.visit(memoUrl)
      await expect(page.getByRole('region', { name: 'Why it came back' })).toBeVisible()
      expect(await sideways(page)).toBe(0)
      expectVisibleFocus(await stopsInMain(page))
    })
  })
})
