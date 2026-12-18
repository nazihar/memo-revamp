import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { StructureProblemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { CardFrame } from '@/features/memo/aside/state-card'
import type { Desk } from './use-desk'
import { REFUSAL } from './look'
import { mn, mnv } from './messages'
import { itemName, moment, numbers, workFailure, type Minutes, type MinutesItem, type Stage } from './words'

const WARN = 'flex gap-2 rounded-md bg-status-warn-bg p-3 text-sm text-status-warn-fg'

const LEADS: Record<Exclude<Stage, 'APPROVED'>, keyof typeof mn> = {
  DRAFT: 'draftLeadDraft',
  CHAIR_REVIEW: 'draftLeadReview',
  CIRCULATED: 'draftLeadCirculated',
  AWAITING_CHAIR: 'draftLeadAwaiting',
}

/** A row of a card's facts: the label at the start, the value beside it. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/**
 * "The draft" for the committee's secretaries (flows AD, AF4; the `Minutes` boards, 2026-12-17): its version and who
 * saved it when, and what stands in its way (a recused secretary, a draft that could not be made, items with no
 * decision, a broken item block with "Restore item n", suggested changes left); while drafting, "Fill an item again"
 * and "Make the whole draft again". The steps themselves are in the header.
 */
export function DraftCard({
  page,
  items,
  desk,
  timeZone,
}: {
  page: Minutes
  items: MinutesItem[]
  desk: Desk
  timeZone?: string
}) {
  const intl = useIntl()
  if (page.state === 'APPROVED') return null
  const draft = page.draft
  const failed = page.work?.state === 'FAILED'
  const broken = page.structure.ok === false && page.structure.problems.length > 0
  const marks = page.structure.trackedChanges > 0 || page.structure.comments > 0
  const undecided = page.state === 'DRAFT' && page.undecided.length > 0
  if (!draft && !page.viewerRecused && !failed && !undecided && !broken) return null
  const byId = new Map(items.map((i) => [i.itemId, i]))
  return (
    <CardFrame
      id="minutes-draft"
      title={intl.formatMessage(mn.draftTitle)}
      sub={draft ? intl.formatMessage(mn[LEADS[page.state]]) : undefined}
    >
      {page.viewerRecused ? <p className="text-sm text-text-2">{intl.formatMessage(mn.recusedSecretary)}</p> : null}
      {failed ? (
        <p role="alert" className={`${REFUSAL} text-sm`}>
          {workFailure(intl, page.work?.error)}
        </p>
      ) : null}
      {draft ? (
        <dl className="flex flex-col divide-y divide-border/60 text-sm">
          <Row label={intl.formatMessage(mn.rowVersion)}>{draft.number}</Row>
          <Row label={intl.formatMessage(mn.rowSaved)}>
            {draft.savedBy?.name
              ? intl.formatMessage(mnv.savedBy, {
                  when: moment(intl, draft.savedAt, timeZone),
                  name: draft.savedBy.name,
                })
              : moment(intl, draft.savedAt, timeZone)}
          </Row>
        </dl>
      ) : null}
      {undecided ? (
        <p className={WARN}>
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {intl.formatMessage(mnv.undecided, { count: page.undecided.length, items: numbers(intl, page.undecided) })}
        </p>
      ) : null}
      {broken ? (
        <StructureBanner
          page={page}
          items={byId}
          onRestore={(item) => {
            desk.show({ kind: 'fill', item, restore: true })
          }}
        />
      ) : null}
      {marks ? (
        <p className={WARN}>
          {intl.formatMessage(mnv.marks, {
            changes: page.structure.trackedChanges,
            comments: page.structure.comments,
          })}
        </p>
      ) : null}
      {page.state === 'CIRCULATED' && page.mayEdit ? (
        <p className="border-t pt-3 text-[0.8125rem] text-muted-foreground">{intl.formatMessage(mn.editsUpdate)}</p>
      ) : null}
      {page.state === 'DRAFT' && draft && page.mayGenerate ? <FillItems items={items} desk={desk} /> : null}
    </CardFrame>
  )
}

/** The structure banner (flow AD3), only when something is wrong: each item's problem, "Restore item n" when missing. */
function StructureBanner({
  page,
  items,
  onRestore,
}: {
  page: Minutes
  items: Map<string, MinutesItem>
  onRestore: (item: MinutesItem) => void
}) {
  const intl = useIntl()
  const problems = page.structure.problems
  const canFix = page.mayGenerate
  return (
    <section
      aria-labelledby="minutes-structure"
      className="flex flex-col gap-2 rounded-md border border-status-warn-border bg-status-warn-bg p-3 text-sm text-status-warn-fg"
    >
      <h3 id="minutes-structure" className="flex items-center gap-2 font-semibold">
        <TriangleAlert aria-hidden="true" className="size-4" />
        {intl.formatMessage(mn.structureTitle)}
      </h3>
      <ul className="flex flex-col gap-2">
        {problems.map((p) => (
          <li key={`${p.problem}-${p.itemId ?? p.tag ?? ''}`} className="flex flex-wrap items-center gap-3">
            <span>{problemWords(intl, p)}</span>
            {p.problem === 'MISSING' && p.itemId && canFix ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onRestore(items.get(p.itemId ?? '') ?? { itemId: p.itemId ?? '', number: p.number ?? '?' })
                }}
              >
                {intl.formatMessage(mnv.restore, { number: p.number ?? '?' })}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <p>{intl.formatMessage(mn.structureCopies)}</p>
      {problems.some((p) => p.problem !== 'MISSING') ? <p>{intl.formatMessage(mn.structureRemake)}</p> : null}
    </section>
  )
}

function problemWords(intl: IntlShape, p: StructureProblemResponse): string {
  const number = p.number ?? '?'
  switch (p.problem) {
    case 'MISSING':
      return intl.formatMessage(mnv.structureItem, { number })
    case 'DUPLICATED':
      return intl.formatMessage(mnv.structureDuplicated, { number })
    case 'NESTED':
      return intl.formatMessage(mnv.structureNested, { number })
    case 'UNLOCKED':
      return intl.formatMessage(mnv.structureUnlocked, { number })
    default:
      return intl.formatMessage(mnv.structureUnknown, { tag: p.tag ?? '' })
  }
}

/** "Fill an item again" (flow AD3): each item's block from its decision and notes; or the whole draft again. */
function FillItems({ items, desk }: { items: MinutesItem[]; desk: Desk }) {
  const intl = useIntl()
  return (
    <section aria-labelledby="minutes-fill" className="flex flex-col gap-1 border-t pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id="minutes-fill" className="text-sm font-semibold">
            {intl.formatMessage(mn.itemsTitle)}
          </h3>
          <p className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(mn.itemsLead)}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            desk.show({ kind: 'remake' })
          }}
        >
          {intl.formatMessage(mn.remakeAll)}
        </Button>
      </div>
      <ul className="flex flex-col divide-y divide-border/60 text-sm">
        {items.map((item) => (
          <li key={item.itemId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span dir="auto">{itemName(intl, item)}</span>
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(mnv.fillAgainNamed, { number: item.number })}
              onClick={() => {
                desk.show({ kind: 'fill', item, restore: false })
              }}
            >
              {intl.formatMessage(mn.fillAgain)}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
