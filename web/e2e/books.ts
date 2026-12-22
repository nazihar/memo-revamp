import type { Page } from '@playwright/test'
import { bigPdf } from './committee-pages'
import { expect } from './fixtures'
import { committeeId, dayFromNow, MeetingApi, type Draft } from './meetings'

/**
 * The board book journeys' shared steps (Phase 5 E01 T5, E02 T4): a Board Risk Committee meeting with one paper,
 * scheduled and agreed by the chair, and the officers' "Board book" panel once the book is ready.
 */

/** The item's bookmark: its number, then its title (the book's own words, `BookWords.line`). */
export const BOOK_ITEM = /^[\d.]+\. Liquidity plan$/

/**
 * A scheduled Board Risk Committee meeting (or [committee]'s: E03 T6 reads a Board of Directors meeting) with "Liquidity
 * plan" and its 12-page paper (the paper's file id), agreed by the chair.
 */
export async function meetingWithPaper(
  api: MeetingApi,
  title: string,
  committee = 'BRC',
): Promise<{ id: string; draft: Draft; paper: string }> {
  const brc = await committeeId(api, committee)
  const day = dayFromNow(35)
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
    { kind: 'ITEM', sectionId: section.id, title: 'Liquidity plan', purpose: 'DECISION', minutes: 30 },
    { version: draft.version },
  )
  const item = draft.sections.flatMap((s) => s.items).find((i) => i.title === 'Liquidity plan')
  if (!item) throw new Error('no item')
  const paper = await api.upload(meeting.id, 'liquidity-plan.pdf', bigPdf(12, 2_000))
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/items/${item.id}/papers`,
    { fileId: paper },
    { version: draft.version },
  )
  draft = await api.send<Draft>(
    `/meetings/${meeting.id}/agenda/chair-agreement`,
    { onBehalf: true, note: 'By email' },
    { version: draft.version },
  )
  const current = await api.get<{ version: number }>(`/meetings/${meeting.id}`)
  await api.send(`/meetings/${meeting.id}/schedule`, {}, { version: current.version })
  return { id: meeting.id, draft, paper }
}

/** The panel once the book is ready: planned at publication, then compiled by the jobs, asked again every 2 s. */
export async function readyPanel(page: Page, name: string, ready: RegExp) {
  const panel = page.getByRole('region', { name })
  await expect(panel).toBeVisible({ timeout: 20_000 })
  await expect(panel).toContainText(ready, { timeout: 150_000 })
  return panel
}
