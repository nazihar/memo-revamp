import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { StatusPill } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { usePhone } from '@/lib/use-media-query'

/*
 * The committee pages' shared look in the gallery (redesign E09 T1, design §3): the room's reading size, the quorum
 * line, the action pills, a long form in a side sheet (a bottom sheet on phones), a menu opened from words ("Triage ▾")
 * and a list whose phone cards read as lines. Made-up data; Record only waits a moment.
 */

const m = defineMessages({
  title: { id: 'patterns.room', defaultMessage: 'Committee room' },
  lead: {
    id: 'patterns.room.lead',
    defaultMessage:
      'The meeting, attendance, decisions and minutes pages read in one column at 17 px (16 on phones), with 44 px buttons. Long forms open in a side sheet and short ones in a centred dialog; on phones both are bottom sheets.',
  },
  item: { id: 'patterns.room.item', defaultMessage: 'Item 3 · Term loan for Delta Textiles Ltd' },
  itemText: {
    id: 'patterns.room.itemText',
    defaultMessage:
      'The committee is asked to approve a term loan of BDT 12 million over five years, secured on the factory and its machinery. The head of credit recommends it with two conditions.',
  },
  quorum: { id: 'patterns.room.quorum', defaultMessage: 'Quorate — 5 of 7 present, 4 needed.' },
  actions: { id: 'patterns.room.actions', defaultMessage: 'Actions from the last meeting' },
  dueSoon: { id: 'patterns.room.dueSoon', defaultMessage: 'Due soon' },
  onTrack: { id: 'patterns.room.onTrack', defaultMessage: 'On track' },
  record: { id: 'patterns.room.record', defaultMessage: 'Record a declaration' },
  recordDescription: {
    id: 'patterns.room.record.description',
    defaultMessage: 'For a member who declared an interest at the meeting. The register keeps it.',
  },
  member: { id: 'patterns.room.member', defaultMessage: 'Member' },
  interest: { id: 'patterns.room.interest', defaultMessage: 'The interest' },
  submit: { id: 'patterns.room.submit', defaultMessage: 'Record' },
  recorded: { id: 'patterns.room.recorded', defaultMessage: 'Recorded.' },
  paper: { id: 'patterns.room.paper', defaultMessage: 'P-2026-014 · Office lease renewal' },
  triage: { id: 'patterns.room.triage', defaultMessage: 'Triage' },
  accept: { id: 'patterns.room.accept', defaultMessage: 'Accept' },
  defer: { id: 'patterns.room.defer', defaultMessage: 'Defer' },
  return: { id: 'patterns.room.return', defaultMessage: 'Return' },
  decline: { id: 'patterns.room.decline', defaultMessage: 'Decline' },
  committees: { id: 'patterns.room.committees', defaultMessage: 'Committees' },
  colName: { id: 'patterns.room.col.name', defaultMessage: 'Committee' },
  colCode: { id: 'patterns.room.col.code', defaultMessage: 'Code' },
  colType: { id: 'patterns.room.col.type', defaultMessage: 'Type' },
  colChair: { id: 'patterns.room.col.chair', defaultMessage: 'Chair' },
  colMembers: { id: 'patterns.room.col.members', defaultMessage: 'Members' },
})

const pm = defineMessages<{
  triageOf: { reference: string }
  chair: { name: string }
  members: { count: number }
  chosen: { action: string }
}>({
  triageOf: { id: 'patterns.room.triageOf', defaultMessage: 'Triage {reference}' },
  chair: { id: 'patterns.room.chair', defaultMessage: 'Chair: {name}' },
  members: { id: 'patterns.room.members', defaultMessage: '{count, plural, one {# member} other {# members}}' },
  chosen: { id: 'patterns.room.chosen', defaultMessage: 'Chosen: {action}' },
})

interface Committee {
  id: string
  name: string
  code: string
  type: string
  chair: string
  members: number
}

/** Made-up committees (data, not UI text). */
const COMMITTEES: Committee[] = [
  {
    id: 'alco',
    name: 'Asset Liability Committee',
    code: 'ALCO',
    type: 'Management',
    chair: 'Amina Rahman',
    members: 9,
  },
  {
    id: 'mcc',
    name: 'Management Credit Committee',
    code: 'MCC',
    type: 'Management',
    chair: 'Kenji Watanabe',
    members: 6,
  },
  { id: 'brc', name: 'Board Risk Committee', code: 'BRC', type: 'Board', chair: 'Leila Haddad', members: 5 },
]

const MEMBERS = [
  { value: 'amina', label: 'Amina Rahman' },
  { value: 'kenji', label: 'Kenji Watanabe' },
]

function RecordSheet({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { member: 'amina', interest: '' } })
  return (
    <FormDialog
      form={form}
      side
      large
      title={intl.formatMessage(m.record)}
      description={intl.formatMessage(m.recordDescription)}
      submitLabel={intl.formatMessage(m.submit)}
      saved={intl.formatMessage(m.recorded)}
      onSubmit={async () => {
        await Promise.resolve()
        return undefined
      }}
      onClose={onClose}
    >
      <form.AppField name="member">
        {(field) => <field.SelectField label={intl.formatMessage(m.member)} options={MEMBERS} />}
      </form.AppField>
      <form.AppField name="interest" validators={{ onDynamic: required }}>
        {(field) => <field.TextareaField label={intl.formatMessage(m.interest)} required rows={4} />}
      </form.AppField>
    </FormDialog>
  )
}

export function CommitteeRoomSection() {
  const intl = useIntl()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  const phone = usePhone()
  const [recording, setRecording] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const reference = 'P-2026-014'
  const columns: DataTableColumn<Committee>[] = [
    { id: 'name', accessorKey: 'name', header: t(m.colName), phone: 'title' },
    { id: 'code', accessorKey: 'code', header: t(m.colCode), phone: { line: 1 } },
    { id: 'type', accessorKey: 'type', header: t(m.colType), phone: { line: 1 } },
    {
      id: 'chair',
      header: t(m.colChair),
      phone: { line: 2 },
      // On a card the line says what the name is; the table's header says it on desktop.
      cell: ({ row }) => (phone ? intl.formatMessage(pm.chair, { name: row.original.chair }) : row.original.chair),
    },
    {
      id: 'members',
      header: t(m.colMembers),
      phone: { line: 2 },
      cell: ({ row }) => intl.formatMessage(pm.members, { count: row.original.members }),
    },
  ]
  const triage = [m.accept, m.defer, m.return, m.decline]

  return (
    <section aria-labelledby="patterns-room" className="flex flex-col gap-4">
      <h2 id="patterns-room" className="text-base font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>

      <article aria-labelledby="patterns-room-item" className="flex max-w-3xl flex-col gap-3 rounded-lg border p-4">
        <h3 id="patterns-room-item" className="text-lg font-semibold">
          {t(m.item)}
        </h3>
        <p className="text-room">{t(m.itemText)}</p>
        <p className="flex items-center gap-2 text-room text-status-ok-fg">
          <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
          {t(m.quorum)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-room">{t(m.actions)}</span>
          <StatusPill tone="amber" size="lg">
            {t(m.dueSoon)}
          </StatusPill>
          <StatusPill tone="green" size="lg">
            {t(m.onTrack)}
          </StatusPill>
        </div>
        <div>
          <Button
            variant="outline"
            size="room"
            onClick={() => {
              setRecording(true)
            }}
          >
            {t(m.record)}
          </Button>
        </div>
      </article>

      <div className="flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <span>{t(m.paper)}</span>
        <ResponsiveMenu text={t(m.triage)} label={intl.formatMessage(pm.triageOf, { reference })}>
          {triage.map((action) => (
            <ResponsiveMenuItem
              key={action.id}
              onSelect={() => {
                setChosen(t(action))
              }}
            >
              {t(action)}
            </ResponsiveMenuItem>
          ))}
        </ResponsiveMenu>
        <p role="status" className="basis-full text-muted-foreground empty:hidden">
          {chosen === undefined ? '' : intl.formatMessage(pm.chosen, { action: chosen })}
        </p>
      </div>

      <DataTable caption={t(m.committees)} columns={columns} rows={COMMITTEES} getRowId={(c) => c.id} />

      {recording ? (
        <RecordSheet
          onClose={() => {
            setRecording(false)
          }}
        />
      ) : null}
    </section>
  )
}
