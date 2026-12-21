import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret, withLock } from './auth'
import { expect } from './fixtures'
import { MeetingApi } from './meetings'
import { pageAs } from './roles'

/**
 * The demo's Board committee type (Phase 5 E03 T6): only the Board of Directors uses it (`DemoForums`), and no other
 * journey creates its meetings, so the board book journeys keep it **read only** for members (the book policy on the
 * committee type, E03 T2). `e03-t6-book-policy` changes it through the editor and `e03-t6-search-print` opens a Board of
 * Directors meeting's book under it; both leave it read only, whichever runs first.
 */
export const BOARD_TYPE = 'BOARD'

/** The committee type as the list answers it (only what the journeys read). */
export interface TypeRow {
  id: string
  code: string
  publishedVersion?: number | null
  openVersion?: number | null
  openState?: string
}

/** A committee type version as the API answers it: the settings the editor sends back, and its state. */
export interface TypeVersion extends Record<string, unknown> {
  number: number
  revision: number
  state: string
  book: { members: 'READ_ONLY' | 'PRINT' | 'PRINT_AND_DOWNLOAD'; idleMinutes: number }
}

/** What `PUT …/versions/{n}` takes: the version's own settings (`ForumTypeSettingsRequest`). */
const SETTINGS = [
  'name',
  'description',
  'defaultClassificationId',
  'retention',
  'memberAttributes',
  'quorum',
  'outcomes',
  'termPolicy',
  'submissionPolicy',
  'agenda',
  'meetings',
  'minutes',
  'actions',
  'voting',
  'book',
] as const

/** The Board type, as the administrator's list has it. */
export async function boardType(api: MeetingApi): Promise<TypeRow> {
  const type = (await api.get<TypeRow[]>('/admin/forum-types')).find((t) => t.code === BOARD_TYPE)
  if (!type) throw new Error('no Board committee type')
  return type
}

/**
 * The Board type's version open for change, as a draft: one left by an earlier run is reused, one left in review is
 * sent back by the second administrator, and otherwise a new draft is started from the published version.
 */
export async function boardDraft(api: MeetingApi, browser: Browser): Promise<TypeVersion> {
  const type = await boardType(api)
  const base = `/admin/forum-types/${type.id}/versions`
  if (type.openVersion != null && type.openState === 'IN_REVIEW') {
    const reviewer = await pageAs(browser, 'reviewer')
    await new MeetingApi(reviewer).send(`${base}/${String(type.openVersion)}/send-back`, {
      remark: 'Left in review by an earlier run.',
    })
    await reviewer.context().close()
  }
  if (type.openVersion != null) return api.get<TypeVersion>(`${base}/${String(type.openVersion)}`)
  return api.send<TypeVersion>(base, {})
}

/**
 * Version [number] of the Board type approved and published by the second administrator, with a step-up if asked;
 * [before] looks at the version in review first.
 */
export async function publishAsReviewer(
  browser: Browser,
  typeId: string,
  number: number,
  before?: (reviewer: Page) => Promise<void>,
): Promise<void> {
  const reviewer = await pageAs(browser, 'reviewer')
  await reviewer.goto(`/admin/committee-types/${typeId}?version=${String(number)}`)
  if (before) await before(reviewer)
  await reviewer.getByRole('button', { name: 'Approve and publish' }).click()
  await reviewer
    .getByRole('dialog', { name: `Publish version ${String(number)}?` })
    .getByRole('button', { name: 'Approve and publish' })
    .click()
  const published = reviewer.getByRole('combobox', { name: 'Version' }).filter({ hasText: /Published/ })
  await confirmIfAsked(reviewer, demoSecret('MEMO_DEMO_TOTP_SECRET'), published)
  await expect(published).toHaveText(`Version ${String(number)} · Published`)
  await reviewer.context().close()
}

/**
 * Makes the Board type's published book policy read only for members, if it is not: a draft with `READ_ONLY` (the idle
 * minutes kept), submitted by the administrator and published by the second one. One journey at a time.
 */
export async function boardReadOnly(browser: Browser): Promise<void> {
  await withLock('board-type', async () => {
    const admin: Page = await pageAs(browser, 'tenantAdmin')
    const api = new MeetingApi(admin)
    const type = await boardType(api)
    const published = await api.get<TypeVersion>(
      `/admin/forum-types/${type.id}/versions/${String(type.publishedVersion)}`,
    )
    if (published.book.members !== 'READ_ONLY') {
      const draft = await boardDraft(api, browser)
      const base = `/admin/forum-types/${type.id}/versions/${String(draft.number)}`
      const settings = Object.fromEntries(SETTINGS.map((key) => [key, draft[key]]))
      const saved = await api.send<TypeVersion>(
        base,
        { ...settings, book: { ...draft.book, members: 'READ_ONLY' } },
        { method: 'PUT', version: draft.revision },
      )
      await api.send(`${base}/submit`, {}, { version: saved.revision })
      await publishAsReviewer(browser, type.id, draft.number)
    }
    await admin.context().close()
  })
}
