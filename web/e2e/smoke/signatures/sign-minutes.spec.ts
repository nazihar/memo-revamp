import type { Page } from '@playwright/test'
import { confirmIfAsked, demoSecret } from '../../auth'
import { as, heldMeetingOfMcc } from '../../committee-pages'
import { expect, test } from '../../fixtures'
import { expectVisibleFocus, lookOf, sideways, stopsInMain } from '../../focus'
import { committeeId, MeetingApi } from '../../meetings'

/**
 * Digital signatures (Phase 5 E06 T5, design E06 §6, test plan T5): the demo signs the Management Credit Committee's
 * held "Monthly credit review" record as its secretary at start-up, the chair (Demo Director) still waiting
 * (`DemoSigningSeeder`, with `MEMO_SIGNING_PROVIDER=software`). The chair signs it through the step-up; the card then
 * shows both signed and the minutes fully signed; the details say "Valid, test certificate"; the signed PDF opens in
 * the viewer. Then the card and an extract's line at 1440 and 390 px in English and Arabic under axe, with the keyboard.
 * One worker, in order: the first test signs. On a stack where the chair has signed already, it checks the result.
 * The record is made from the minutes' Word document by the document server: the PR stage's smoke stack has none, so
 * its record fails ("could not be made") and there is nothing to sign; the tests that need it skip there and run in the
 * nightly, whose stack has ONLYOFFICE (`E2E_DOCUMENTS=1`), and on the local stack.
 */
test.describe.configure({ mode: 'serial' })

const TOTP = demoSecret('MEMO_DEMO_TOTP_SECRET')

async function minutesOf(page: Page): Promise<string> {
  return `/meetings/${await heldMeetingOfMcc(new MeetingApi(page))}/minutes`
}

/** Skips the test when the held meeting's record could not be made (no document server, see above). */
async function skipWithoutRecord(page: Page): Promise<void> {
  const api = new MeetingApi(page)
  const meeting = await heldMeetingOfMcc(api)
  const states = () =>
    api.get<{ state: string }[]>(`/meetings/${meeting}/minutes/records`).then((records) => records.map((r) => r.state))
  // A record still being made ends READY or FAILED within seconds.
  await expect
    .poll(async () => (await states()).some((state) => state === 'READY' || state === 'FAILED'), { timeout: 60_000 })
    .toBe(true)
  test.skip(
    !(await states()).includes('READY'),
    'no document server on this stack: the minutes record could not be made',
  )
}

interface Register {
  entries: { id: string }[]
  periods: string[]
}

/** The resolution of the Management Credit Committee whose certified extract the demo signed (Meghna Foods), any period. */
async function resolutionWithSignedExtract(page: Page): Promise<string | undefined> {
  const api = new MeetingApi(page)
  const mcc = await committeeId(api, 'MCC')
  const latest = await api.get<Register>(`/forums/${mcc}/resolutions`)
  const entries = []
  for (const period of latest.periods) {
    const register = await api.get<Register>(
      `/forums/${mcc}/resolutions?period=${encodeURIComponent(period)}&limit=200`,
    )
    entries.push(...register.entries)
  }
  for (const entry of entries) {
    const extracts = await page.request.get(`/api/v1/resolutions/${entry.id}/extracts`)
    if (!extracts.ok()) continue
    for (const extract of (await extracts.json()) as { id: string; state: string }[]) {
      if (extract.state !== 'READY') continue
      const requests = await api.get<unknown[]>(
        `/signatures/requests?subjectKind=RESOLUTION_EXTRACT&subjectId=${extract.id}`,
      )
      if (requests.length) return entry.id
    }
  }
  return undefined
}

test.describe('the chair signs the minutes', () => {
  test.use({ role: as.chair, viewport: { width: 1440, height: 900 } })

  test('through the step-up; both signed, valid with a test certificate, and the signed PDF opens', async ({
    app,
    page,
  }) => {
    test.setTimeout(180_000)
    await skipWithoutRecord(page)
    await app.visit(await minutesOf(page))
    const card = page.getByRole('region', { name: 'Signatures' })
    await expect(card).toBeVisible({ timeout: 20_000 })
    await expect(card.getByText('Signed with test certificates. Not valid outside this demo.')).toBeVisible()
    const chairRow = card.getByRole('listitem').filter({ hasText: 'Chair' })
    const secretaryRow = card.getByRole('listitem').filter({ hasText: 'Secretary' })
    await expect(secretaryRow).toContainText(/Signed /)

    const sign = card.getByRole('button', { name: 'Sign the minutes' })
    if (await sign.isVisible()) {
      await expect(chairRow).toContainText('Waiting')
      await sign.click()
      const dialog = page.getByRole('dialog', { name: 'Sign the minutes record' })
      await expect(dialog).toContainText(/You are signing version \d+ of the minutes record \(\d+ pages?, fingerprint/)
      // The chair's own certificate (E06 T6, `GET /me/signing-certificate`): the demo's test certificate.
      const mine = dialog.getByRole('region', { name: /Your signing certificate/ })
      await expect(mine).toContainText('Test certificate')
      await expect(mine).toContainText('NOT FOR PRODUCTION')
      await app.checkA11y()
      await dialog.getByRole('button', { name: 'Sign', exact: true }).click()
      const fully = card.getByText('The minutes are fully signed.')
      await confirmIfAsked(
        page,
        TOTP,
        async () => (await fully.isVisible()) || (await chairRow.getByText('Signing…').isVisible()),
      )
      await expect(fully).toBeVisible({ timeout: 90_000 })
    }
    await expect(card.getByText('The minutes are fully signed.')).toBeVisible()
    await expect(chairRow).toContainText(/Signed /)
    await expect(card.getByRole('button', { name: 'Sign the minutes' })).toHaveCount(0)
    await app.checkA11y()

    await card.getByRole('button', { name: 'Details' }).click()
    const sheet = page.getByRole('dialog', { name: 'Signature details' })
    await expect(sheet.getByRole('region', { name: /^Chair: / })).toContainText('Valid, test certificate')
    await expect(sheet.getByRole('region', { name: /^Secretary: / })).toContainText('Valid, test certificate')
    await expect(sheet).toContainText('PAdES B-B (no timestamp)')
    await app.checkA11y()
    await sheet.getByRole('button', { name: 'Open the signed PDF' }).click()
    const viewer = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Back to the minutes' }) })
    await expect(
      viewer
        .getByRole('group', { name: /^Page 1 of \d+$/ })
        .or(viewer.getByText(/^1 \/ \d+$/))
        .first(),
    ).toBeVisible({ timeout: 30_000 })
    await viewer.getByRole('button', { name: 'Back to the minutes' }).click()
    await expect(viewer).toHaveCount(0)
  })
})

for (const look of [
  { width: 1440, locale: 'en', card: 'Signatures', details: 'Details' },
  { width: 390, locale: 'ar', card: 'التوقيعات', details: 'التفاصيل' },
] as const) {
  test.describe(`${String(look.width)} px, ${look.locale === 'ar' ? 'Arabic' : 'English'}`, () => {
    test.use({ viewport: { width: look.width, height: look.width < 640 ? 844 : 900 } })

    test.describe('as the secretary', () => {
      test.use({ role: as.secretary })

      test('the card on the minutes and an extract’s line on its resolution, under axe, no sideways scroll', async ({
        app,
        page,
      }) => {
        test.setTimeout(120_000)
        await skipWithoutRecord(page)
        await lookOf(page, 'light', look.locale)
        await app.visit(await minutesOf(page))
        const card = page.getByRole('region', { name: look.card })
        await expect(card).toBeVisible({ timeout: 20_000 })
        await expect(card.getByRole('listitem')).toHaveCount(2)
        expect(await sideways(page)).toBe(0)
        await card.getByRole('button', { name: look.details }).click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await app.checkA11y()
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)

        const resolution = await resolutionWithSignedExtract(page)
        expect(resolution, 'the demo’s signed extract').toBeDefined()
        await app.visit(`/resolutions/${String(resolution)}`)
        const extracts = page.locator('section[aria-labelledby="resolution-extracts"]')
        await expect(extracts.getByRole('button', { name: look.details }).first()).toBeVisible({ timeout: 20_000 })
        expect(await sideways(page)).toBe(0)
        await app.checkA11y()
      })

      test('the keyboard reaches the card’s actions, each named, outlined and in view', async ({ app, page }) => {
        test.setTimeout(120_000)
        await skipWithoutRecord(page)
        await lookOf(page, 'light', look.locale)
        await app.visit(await minutesOf(page))
        await expect(page.getByRole('region', { name: look.card })).toBeVisible({ timeout: 20_000 })
        const stops = await stopsInMain(page, 80)
        expectVisibleFocus(stops)
        expect(stops.map((s) => s.name)).toContain(look.details)
      })
    })
  })
}
