import type { ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Dialog } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { actionText } from './audit-actions'
import { NOBODY, useAuditChanges, type AuditEntryDetails } from './audit-entry'
import { fieldWords } from './audit-words'

const m = defineMessages({
  when: { id: 'auditActions.panel.when', defaultMessage: 'Time' },
  who: { id: 'auditActions.panel.who', defaultMessage: 'Who' },
  actingFor: { id: 'auditActions.panel.actingFor', defaultMessage: 'Acting for' },
  object: { id: 'auditActions.panel.object', defaultMessage: 'Object' },
  ip: { id: 'auditActions.panel.ip', defaultMessage: 'Network address' },
  device: { id: 'auditActions.panel.device', defaultMessage: 'Browser or app' },
  changed: { id: 'auditActions.panel.changed', defaultMessage: 'What changed' },
  field: { id: 'auditActions.panel.field', defaultMessage: 'Field' },
  before: { id: 'auditActions.panel.before', defaultMessage: 'Before' },
  after: { id: 'auditActions.panel.after', defaultMessage: 'After' },
  noChange: { id: 'auditActions.panel.noChange', defaultMessage: 'No fields were recorded with this entry.' },
  recorded: { id: 'auditActions.panel.recorded', defaultMessage: 'As recorded' },
  code: { id: 'auditActions.panel.code', defaultMessage: 'Action code' },
  objectType: { id: 'auditActions.panel.objectType', defaultMessage: 'Object type' },
  objectId: { id: 'auditActions.panel.objectId', defaultMessage: 'Object id' },
  entry: { id: 'auditActions.panel.entry', defaultMessage: 'Entry number' },
})

function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {rows
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

/**
 * One audit entry in a side panel (feature updates, items 20 and 21): who, when and what in words, each field before and
 * after, and, under "As recorded", the codes and ids. It replaces the table that opened inside the row and squeezed the
 * list's columns.
 */
export function AuditEntryPanel({
  entry,
  who,
  object,
  people = NOBODY,
  onClose,
}: {
  entry: AuditEntryDetails
  who: ReactNode
  object: ReactNode
  people?: Readonly<Record<string, string>>
  onClose: () => void
}) {
  const intl = useIntl()
  const changes = useAuditChanges(people)(entry)
  const code = (value: string | null | undefined) =>
    value ? (
      <code dir="ltr" className="font-mono text-xs break-all">
        {value}
      </code>
    ) : null
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      side="end"
      title={actionText(intl, entry.action)}
    >
      {/* Text only: on a phone the panel scrolls, and the arrow keys need something in it to hold the focus. */}
      <div role="group" aria-label={actionText(intl, entry.action)} tabIndex={0} className="flex flex-col gap-6">
        <Facts
          rows={[
            [
              intl.formatMessage(m.when),
              intl.formatDate(entry.occurredAt, { dateStyle: 'medium', timeStyle: 'medium' }),
            ],
            [intl.formatMessage(m.who), who],
            [intl.formatMessage(m.actingFor), entry.actingAsId ? (people[entry.actingAsId] ?? entry.actingAsId) : null],
            [intl.formatMessage(m.object), object],
            [intl.formatMessage(m.ip), entry.clientIp ? <bdi dir="ltr">{entry.clientIp}</bdi> : null],
            [intl.formatMessage(m.device), entry.clientUserAgent ? <bdi dir="ltr">{entry.clientUserAgent}</bdi> : null],
          ]}
        />
        <section aria-labelledby="audit-changed" className="flex flex-col gap-2">
          <h3 id="audit-changed" className="text-sm font-semibold">
            {intl.formatMessage(m.changed)}
          </h3>
          {changes.length === 0 ? (
            <p className="text-sm text-muted-foreground">{intl.formatMessage(m.noChange)}</p>
          ) : (
            <div className="rounded-md border">
              <Table aria-labelledby="audit-changed" className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8">{intl.formatMessage(m.field)}</TableHead>
                    <TableHead className="h-8">{intl.formatMessage(m.before)}</TableHead>
                    <TableHead className="h-8">{intl.formatMessage(m.after)}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {changes.map((c) => (
                    <TableRow key={c.field} className="align-top">
                      <TableRowHead className="py-2 font-normal break-words whitespace-normal">
                        {fieldWords(c.field)}
                      </TableRowHead>
                      <TableCell className="py-2 break-words whitespace-normal text-muted-foreground">
                        {c.before}
                      </TableCell>
                      <TableCell className="py-2 break-words whitespace-normal">{c.after}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
        <section aria-labelledby="audit-recorded" className="flex flex-col gap-2">
          <h3 id="audit-recorded" className="text-sm font-semibold">
            {intl.formatMessage(m.recorded)}
          </h3>
          <Facts
            rows={[
              [intl.formatMessage(m.code), code(entry.action)],
              [intl.formatMessage(m.objectType), code(entry.objectType)],
              [intl.formatMessage(m.objectId), code(entry.objectId)],
              [intl.formatMessage(m.entry), code(String(entry.seq))],
            ]}
          />
        </section>
      </div>
    </Dialog>
  )
}
