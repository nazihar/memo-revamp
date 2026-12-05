import { Download, FileText, Lock } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import type { LegacyMemoView, LegacyOriginalView, MemoView } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { lm, lmv } from '../legacy-messages'
import { statusLabels } from '../memo-messages'
import {
  currentValue,
  DATES,
  day,
  fieldLabels,
  isCorrected,
  personText,
  shortHash,
  size,
  type LegacyField,
} from './legacy-values'

/*
 * The parts of an imported memo's page (redesign E05 T19, design §11, the `Imported` board): the main original and
 * Legacy details with their corrections on the Overview, the originals' tab, History, and the right column's legacy
 * approvals and the record. Everything here reads the import as given; the dialogs that add to it are `LegacyDialogs`.
 */

/** A card with a heading that names its region, as the memo page's cards. */
export function LegacyCard({
  title,
  lead,
  className,
  children,
}: {
  title: string
  lead?: string
  className?: string
  children?: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-3 rounded-lg border bg-card p-4', className)}>
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-sm font-semibold">
          {title}
        </h2>
        {lead ? <p className="text-[0.8125rem] text-muted-foreground">{lead}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** The file's address for download (the originals stream through the backend, AGENTS.md §2). */
function contentUrl(original: LegacyOriginalView): string {
  return `/api/v1/files/${original.fileId ?? ''}/versions/${original.versionId ?? ''}/content`
}

function DownloadButton({ original }: { original: LegacyOriginalView }) {
  const intl = useIntl()
  return (
    <Button
      variant="ghost"
      size="icon"
      render={
        <a
          href={contentUrl(original)}
          download
          aria-label={intl.formatMessage(lmv.download, { title: original.title ?? '' })}
        />
      }
    >
      <Download aria-hidden="true" />
    </Button>
  )
}

/** TIFF originals have no preview: download only. */
function previewable(original: LegacyOriginalView): boolean {
  return original.mediaType !== 'image/tiff'
}

/** The Overview's first card: the main original, with its size and hash, and Open. */
export function MainOriginal({ legacy, onOpen }: { legacy: LegacyMemoView; onOpen: (o: LegacyOriginalView) => void }) {
  const intl = useIntl()
  const main = legacy.originals.find((o) => o.role === 'MAIN')
  if (!main) return null
  const title = main.title ?? ''
  const meta = [
    size(intl, main.sizeBytes),
    main.sha256 ? intl.formatMessage(lmv.hash, { hash: shortHash(main.sha256) }) : '',
  ].filter(Boolean)
  return (
    <section
      aria-label={intl.formatMessage(lm.main)}
      className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
      >
        {main.restricted ? <Lock className="size-4" /> : <FileText className="size-4" />}
      </span>
      <div className="flex min-w-0 flex-[1_1_14rem] flex-col">
        <span className="truncate text-sm font-medium">
          {main.restricted
            ? intl.formatMessage(lm.restricted)
            : intl.formatMessage(lmv.mainOriginal as MessageDescriptor, { title: <bdi>{title}</bdi> })}
        </span>
        {meta.length > 0 ? <span className="text-xs text-muted-foreground">{meta.join(' · ')}</span> : null}
      </div>
      {main.restricted ? null : (
        <div className="flex items-center gap-1">
          {previewable(main) ? (
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(lmv.open, { title })}
              onClick={() => {
                onOpen(main)
              }}
            >
              {intl.formatMessage(lm.open)}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">{intl.formatMessage(lm.noPreview)}</span>
          )}
          <DownloadButton original={main} />
        </div>
      )}
    </section>
  )
}

/** Legacy details as given, each value with its legacy wording where ours differs, and "Corrected" where one was added. */
export function LegacyDetails({ view, legacy }: { view: MemoView; legacy: LegacyMemoView }) {
  const intl = useIntl()
  const asGiven = (value: string, given: string | null | undefined) =>
    given && given !== value ? intl.formatMessage(lmv.asGiven, { value, given }) : value
  const decided = currentValue(view, legacy, 'DECIDED_ON')
  const closed = currentValue(view, legacy, 'CLOSED_ON')
  const rows: { label: MessageDescriptor; value: ReactNode; field?: LegacyField }[] = [
    { label: lm.type, value: asGiven(view.type.name, currentValue(view, legacy, 'LEGACY_TYPE')), field: 'LEGACY_TYPE' },
    {
      label: lm.classification,
      value: asGiven(view.classification.name, legacy.classification),
      field: 'CLASSIFICATION',
    },
    {
      label: lm.unit,
      value: asGiven(view.originUnit?.name ?? '', currentValue(view, legacy, 'LEGACY_UNIT')),
      field: 'LEGACY_UNIT',
    },
    { label: lm.raisedOn, value: day(intl, currentValue(view, legacy, 'RAISED_ON')), field: 'RAISED_ON' },
    ...(decided ? [{ label: lm.decidedOn, value: day(intl, decided), field: 'DECIDED_ON' as const }] : []),
    ...(closed ? [{ label: lm.closedOn, value: day(intl, closed), field: 'CLOSED_ON' as const }] : []),
    { label: lm.status, value: asGiven(intl.formatMessage(statusLabels[view.status]), legacy.status) },
    { label: lm.legacyNumber, value: <bdi dir="ltr">{legacy.legacyNumber}</bdi> },
    {
      label: lm.initiator,
      value: personText(intl, { ...legacy.initiator, name: currentValue(view, legacy, 'INITIATOR_NAME') }),
      field: 'INITIATOR_NAME',
    },
  ]
  return (
    <LegacyCard title={intl.formatMessage(lm.details)}>
      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
        {rows.map(({ label, value, field }) => (
          <div key={label.id} className="contents">
            <dt className="text-muted-foreground">{intl.formatMessage(label)}</dt>
            <dd className="flex flex-wrap items-center gap-2 break-words">
              <span>{value}</span>
              {field && isCorrected(legacy, field) ? (
                <Badge tone="warn" icon={null}>
                  {intl.formatMessage(lm.correctedMark)}
                </Badge>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </LegacyCard>
  )
}

/** The corrections added since the import, oldest first; none, no card. */
export function LegacyCorrections({ legacy }: { legacy: LegacyMemoView }) {
  const intl = useIntl()
  if (legacy.corrections.length === 0) return null
  const value = (field: LegacyField, text: string | null | undefined) => (
    <bdi dir={DATES.has(field) ? 'ltr' : undefined} className={DATES.has(field) ? 'whitespace-nowrap' : undefined}>
      {text ?? ''}
    </bdi>
  )
  return (
    <LegacyCard
      title={intl.formatMessage(lmv.corrections, { count: legacy.corrections.length })}
      lead={intl.formatMessage(lm.correctionsLead)}
    >
      <ul className="flex flex-col gap-2 text-sm">
        {legacy.corrections.map((c, i) => (
          <li key={`${c.correctedAt}-${String(i)}`}>
            {intl.formatMessage(lmv.correction as MessageDescriptor, {
              date: intl.formatDate(c.correctedAt, { dateStyle: 'medium' }),
              field: intl.formatMessage(fieldLabels[c.field]),
              before: value(c.field, c.before),
              after: value(c.field, c.after),
              reason: <bdi>{c.reason}</bdi>,
              by: c.correctedBy.name,
            })}
          </li>
        ))}
      </ul>
    </LegacyCard>
  )
}

/** The Original documents tab: Main and Annex rows; TIFF download only; an original above the reader's clearance named only as restricted. */
export function LegacyOriginals({
  legacy,
  onOpen,
}: {
  legacy: LegacyMemoView
  onOpen: (o: LegacyOriginalView) => void
}) {
  const intl = useIntl()
  if (legacy.originals.length === 0) {
    return <p className="text-sm text-muted-foreground">{intl.formatMessage(lm.originalsNone)}</p>
  }
  return (
    <section aria-label={intl.formatMessage(lm.originals)} className="rounded-lg border bg-card">
      <ul className="flex flex-col divide-y">
        {legacy.originals.map((o) => (
          <OriginalRow key={o.id} original={o} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

function OriginalRow({ original, onOpen }: { original: LegacyOriginalView; onOpen: (o: LegacyOriginalView) => void }) {
  const intl = useIntl()
  const role = intl.formatMessage(original.role === 'MAIN' ? lm.main : lm.annex)
  if (original.restricted) {
    return (
      <li className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
        <span className="w-16 shrink-0 text-xs text-muted-foreground">{role}</span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          {intl.formatMessage(lm.restricted)}
        </span>
        {original.classification ? <Badge tone="warn">{original.classification.name}</Badge> : null}
      </li>
    )
  }
  const title = original.title ?? ''
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm" data-testid="legacy-original">
      <span className="w-16 shrink-0 text-xs text-muted-foreground">{role}</span>
      <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
        <span className="truncate font-medium">
          <bdi>{title}</bdi>
        </span>
        <span className="text-xs text-muted-foreground">{size(intl, original.sizeBytes)}</span>
      </span>
      {original.classification ? <Badge tone="warn">{original.classification.name}</Badge> : null}
      <span className="flex items-center gap-1">
        {previewable(original) ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={intl.formatMessage(lmv.open, { title })}
            onClick={() => {
              onOpen(original)
            }}
          >
            {intl.formatMessage(lm.open)}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{intl.formatMessage(lm.noPreview)}</span>
        )}
        <DownloadButton original={original} />
      </span>
    </li>
  )
}

/** The right column's first card: the earlier system's approvals, in order, as imported. */
export function LegacyApprovals({ legacy }: { legacy: LegacyMemoView }) {
  const intl = useIntl()
  return (
    <LegacyCard title={intl.formatMessage(lm.approvalsTitle)} lead={intl.formatMessage(lm.approvalsLead)}>
      {legacy.approvals.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(lm.approvalsNone)}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {legacy.approvals.map((a) => {
            const name = a.person.user
              ? intl.formatMessage(lmv.linkedPerson, { name: a.person.name, user: a.person.user.name })
              : a.person.name
            const date = day(intl, a.decidedOn)
            return (
              <li key={a.ordinal} className="flex gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[0.6875rem] font-semibold tabular-nums"
                >
                  {intl.formatNumber(a.ordinal)}
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {intl.formatMessage(lmv.approvalWho, { name, decision: a.decision })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {a.position ? intl.formatMessage(lmv.approvalWhere, { position: a.position, date }) : date}
                  </span>
                  {a.remark ? <q className="whitespace-pre-line text-[0.8125rem]">{a.remark}</q> : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </LegacyCard>
  )
}

/** The record: an imported memo has no final record PDF; its originals are the record. */
export function LegacyRecord() {
  const intl = useIntl()
  return (
    <LegacyCard title={intl.formatMessage(lm.record)}>
      <p className="text-sm">{intl.formatMessage(lm.noFinalRecord)}</p>
    </LegacyCard>
  )
}

/** History: the corrections, newest first, then the import itself. */
export function LegacyHistory({ legacy }: { legacy: LegacyMemoView }) {
  const intl = useIntl()
  const when = (at: string) => intl.formatDate(at, { dateStyle: 'medium' })
  const shown = (field: LegacyField, text: string | null | undefined) =>
    DATES.has(field) ? day(intl, text) : (text ?? '')
  const events = [
    ...[...legacy.corrections].reverse().map((c, i) => ({
      key: `c${String(i)}`,
      at: when(c.correctedAt),
      who: c.correctedBy.name,
      what: intl.formatMessage(lmv.historyCorrected, {
        field: intl.formatMessage(fieldLabels[c.field]),
        before: shown(c.field, c.before),
        after: shown(c.field, c.after),
      }),
    })),
    {
      key: 'import',
      at: when(legacy.importedAt),
      who: intl.formatMessage(lm.historyImport),
      what: intl.formatMessage(lmv.historyImported, {
        source: legacy.sourceCode,
        row: legacy.rowNumber,
        count: legacy.originals.length,
      }),
    },
  ]
  return (
    <ol className="flex flex-col divide-y rounded-lg border bg-card">
      {events.map((e) => (
        <li key={e.key} className="flex flex-wrap gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
          <span className="w-28 shrink-0 text-muted-foreground tabular-nums">{e.at}</span>
          <span className="min-w-0 flex-[1_1_16rem]">
            <span className="font-medium">{e.who}</span> {e.what}
          </span>
        </li>
      ))}
    </ol>
  )
}
