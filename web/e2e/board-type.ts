import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from '@playwright/test'
import { confirmIfAsked, demoSecret, withLock } from './auth'
import { expect } from './fixtures'
import { MeetingApi } from './meetings'
import { pageAs } from './roles'

/**
 * The demo's Board committee type (Phase 5 E03 T6): only the Board of Directors uses it (`DemoForums`), and no other
 * journey creates its meetings, so the board book journeys hold it **read only** for members while they run (the book
 * policy on the committee type, E03 T2; `withBoardReadOnly`). `e03-t6-book-policy` changes it through the editor and
 * `e03-t6-search-print` opens a Board of Directors meeting's book under it; the last of them to end puts back the policy
 * found before.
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

/** The Board type's published book policy. */
async function publishedBook(api: MeetingApi): Promise<{ type: TypeRow; book: TypeVersion['book'] }> {
  const type = await boardType(api)
  const published = await api.get<TypeVersion>(
    `/admin/forum-types/${type.id}/versions/${String(type.publishedVersion)}`,
  )
  return { type, book: published.book }
}

/**
 * Publishes [book] as the Board type's book policy: a draft with it, submitted by the administrator and published by the
 * second one.
 */
async function publishBook(browser: Browser, api: MeetingApi, typeId: string, book: TypeVersion['book']) {
  const draft = await boardDraft(api, browser)
  const base = `/admin/forum-types/${typeId}/versions/${String(draft.number)}`
  const settings = Object.fromEntries(SETTINGS.map((key) => [key, draft[key]]))
  const saved = await api.send<TypeVersion>(base, { ...settings, book }, { method: 'PUT', version: draft.revision })
  await api.send(`${base}/submit`, {}, { version: saved.revision })
  await publishAsReviewer(browser, typeId, draft.number)
}

/** Where the journeys holding the Board type read only note themselves, and the policy the first of them found. */
const LOCKS = fileURLToPath(new URL('./.auth/locks/', import.meta.url))
const HOLDERS = `${LOCKS}board-read-only/`
const FOUND = `${LOCKS}board-book-found.json`
/** A holder older than this is a worker that died: no journey holds the type this long. */
const STALE_MS = 30 * 60_000

/** The holders still running, stale ones dropped. */
function holders(): string[] {
  mkdirSync(HOLDERS, { recursive: true })
  return readdirSync(HOLDERS).filter((name) => {
    if (Date.now() - statSync(`${HOLDERS}${name}`).mtimeMs <= STALE_MS) return true
    rmSync(`${HOLDERS}${name}`, { force: true })
    return false
  })
}

/**
 * Runs [fn] with the Board type's published book policy read only for members (the idle minutes kept), and puts back
 * the policy found before (the demo's Print, with its minutes) when the last journey holding it ends, pass or fail, so
 * the demo's Board of Directors books are not left read only wherever the journeys run. Journeys holding it at the same
 * time share it; the type is changed under one lock at a time.
 */
export async function withBoardReadOnly<T>(browser: Browser, fn: () => Promise<T>): Promise<T> {
  const me = `${String(process.pid)}-${randomUUID()}`
  await withLock('board-type', async () => {
    const admin = await pageAs(browser, 'tenantAdmin')
    const api = new MeetingApi(admin)
    const { type, book } = await publishedBook(api)
    // Found read only with no journey holding it: left so by a run before this helper, so the demo's own Print is noted.
    if (!existsSync(FOUND) && (book.members !== 'READ_ONLY' || holders().length === 0)) {
      writeFileSync(FOUND, JSON.stringify(book.members === 'READ_ONLY' ? { ...book, members: 'PRINT' } : book))
    }
    if (book.members !== 'READ_ONLY') await publishBook(browser, api, type.id, { ...book, members: 'READ_ONLY' })
    mkdirSync(HOLDERS, { recursive: true })
    writeFileSync(`${HOLDERS}${me}`, '')
    await admin.context().close()
  })
  try {
    return await fn()
  } finally {
    await withLock('board-type', async () => {
      rmSync(`${HOLDERS}${me}`, { force: true })
      if (holders().length > 0 || !existsSync(FOUND)) return
      const found = JSON.parse(readFileSync(FOUND, 'utf8')) as TypeVersion['book']
      const admin = await pageAs(browser, 'tenantAdmin')
      const api = new MeetingApi(admin)
      const { type, book } = await publishedBook(api)
      if (book.members !== found.members || book.idleMinutes !== found.idleMinutes) {
        await publishBook(browser, api, type.id, found)
      }
      rmSync(FOUND, { force: true })
      await admin.context().close()
    })
  }
}
