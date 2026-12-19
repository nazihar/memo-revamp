import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { compareMemoFileVersionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { VersionText } from '@/api/generated/types.gen'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import type { DiffSpan } from './version-diff'
import { useDiff } from './use-diff'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const m = defineMessages({
  title: { id: 'memo.compare.title', defaultMessage: 'Compare versions' },
  from: { id: 'memo.compare.from', defaultMessage: 'Older version' },
  to: { id: 'memo.compare.to', defaultMessage: 'Newer version' },
  searchVersions: { id: 'memo.compare.search', defaultMessage: 'Search versions' },
  noVersions: { id: 'memo.compare.none', defaultMessage: 'No versions found.' },
  working: { id: 'memo.compare.working', defaultMessage: 'Comparing…' },
  noText: {
    id: 'memo.compare.noText',
    defaultMessage: 'The text of this version is not available yet, or cannot be read from this kind of file.',
  },
  tooDifferent: {
    id: 'memo.compare.tooDifferent',
    defaultMessage: 'These versions are too different to mark the changes; both texts are shown side by side.',
  },
  truncated: { id: 'memo.compare.truncated', defaultMessage: 'Only the beginning of a very long text is compared.' },
  legend: {
    id: 'memo.compare.legend',
    defaultMessage: 'Removed text is struck through in the older version; added text is underlined in the newer one.',
  },
})

const counts = defineMessages<{ changes: { count: number }; version: { number: number; name: string; who: string } }>({
  changes: {
    id: 'memo.compare.changes',
    defaultMessage: '{count, plural, =0 {No changes} one {# change} other {# changes}}',
  },
  version: { id: 'memo.compare.version', defaultMessage: 'Version {number} · {name} · {who}' },
})

function Spans({ spans, side }: { spans: DiffSpan[] | null; side: 'left' | 'right' }) {
  if (!spans) return null
  return (
    <>
      {spans.map((s, i) =>
        s.changed ? (
          side === 'left' ? (
            <del key={i} className="bg-status-danger-bg text-status-danger-fg">
              {s.text}
            </del>
          ) : (
            <ins key={i} className="bg-status-ok-bg text-status-ok-fg">
              {s.text}
            </ins>
          )
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  )
}

/**
 * Two versions of a document side by side (design E02 §3; restyled to the `MemoDialogs` board, redesign E05 T17): removed text struck through on the left, added text underlined
 * on the right, each version named with who uploaded it. The server serves the texts; the browser compares them.
 */
export function CompareVersions({
  memoId,
  fileId,
  versions,
  from: initialFrom,
  onClose,
}: {
  memoId: string
  fileId: string
  versions: number
  /** The older version it opens on; the one before the newest when left out ("Since you last looked" passes its own). */
  from?: number
  onClose: () => void
}) {
  const intl = useIntl()
  const [from, setFrom] = useState(initialFrom ?? Math.max(1, versions - 1))
  const [to, setTo] = useState(versions)
  const compared = useQuery(compareMemoFileVersionsOptions({ path: { id: memoId, fileId }, query: { from, to } }))
  const older = compared.data?.from
  const newer = compared.data?.to
  const diff = useDiff(older?.text ?? undefined, newer?.text ?? undefined)
  const numbers = Array.from({ length: versions }, (_, i) => i + 1)
  const label = (v: VersionText | undefined) =>
    v ? intl.formatMessage(counts.version, { number: v.number, name: v.name, who: v.uploadedBy?.name ?? '' }) : ''

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(m.title)}
      size="preview"
    >
      <div className="flex flex-wrap items-end gap-4">
        <Field label={intl.formatMessage(m.from)} className="w-40">
          {(p) => (
            <ComboboxSelect
              {...p}
              value={String(from)}
              onValueChange={(next) => {
                if (next) setFrom(Number(next))
              }}
              options={numbers.map((n) => ({ value: String(n), label: String(n) }))}
              searchLabel={intl.formatMessage(m.searchVersions)}
              emptyText={intl.formatMessage(m.noVersions)}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(m.to)} className="w-40">
          {(p) => (
            <ComboboxSelect
              {...p}
              value={String(to)}
              onValueChange={(next) => {
                if (next) setTo(Number(next))
              }}
              options={numbers.map((n) => ({ value: String(n), label: String(n) }))}
              searchLabel={intl.formatMessage(m.searchVersions)}
              emptyText={intl.formatMessage(m.noVersions)}
            />
          )}
        </Field>
      </div>
      {older && newer && (older.state !== 'DONE' || newer.state !== 'DONE') ? (
        <p role="status" className="mt-4 rounded-md bg-muted/40 px-3 py-2.5 text-sm">
          {intl.formatMessage(m.noText)}
        </p>
      ) : null}
      {diff ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p role="status" className="text-sm font-medium">
              {diff.compared
                ? intl.formatMessage(counts.changes, { count: diff.changes })
                : intl.formatMessage(m.tooDifferent)}
            </p>
            <p className="text-xs text-muted-foreground">{intl.formatMessage(m.legend)}</p>
          </div>
          {older?.truncated || newer?.truncated ? (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(m.truncated)}</p>
          ) : null}
          {/* The kit's Table parts in a card of its own, as every hand-made table (owner feedback 2026-12-19). */}
          <div className="mt-3 overflow-hidden rounded-lg border bg-card">
            <Table className="table-fixed" aria-label={intl.formatMessage(m.title)}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="whitespace-normal">
                    {label(older)}
                  </TableHead>
                  <TableHead scope="col" className="whitespace-normal">
                    {label(newer)}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {diff.rows.map((row, i) => (
                  <TableRow key={i} className={row.changed ? 'bg-hover/40 hover:bg-hover/40' : 'hover:bg-transparent'}>
                    <TableCell className="border-e align-top leading-6 break-words whitespace-pre-wrap">
                      <Spans spans={row.left} side="left" />
                    </TableCell>
                    <TableCell className="align-top leading-6 break-words whitespace-pre-wrap">
                      <Spans spans={row.right} side="right" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : older?.text != null && newer?.text != null ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {intl.formatMessage(m.working)}
        </p>
      ) : null}
    </Dialog>
  )
}
