import { Plus } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import { ChangesTable } from '@/components/admin/ChangesTable'
import { EditOnly, ReadOnlyFieldset } from '@/components/admin/read-only'
import { SectionLinksNav } from '@/components/admin/SectionLinks'
import { VersionedEditor } from '@/components/admin/VersionedEditor'
import { versionStateLabel, type VersionInfo, type VersionState } from '@/components/admin/version-model'
import type { DataTableColumn } from '@/components/page/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast-context'

/*
 * The admin kit in the gallery (redesign E07 T1): section links, an admin list with its tabs, filter, row menus and
 * empty states, and the versioned-editor shell with read-only mode, on made-up data. The calls only wait a moment.
 */

const m = defineMessages({
  title: { id: 'patterns.adminKit', defaultMessage: 'Administration' },
  lead: {
    id: 'patterns.adminKit.lead',
    defaultMessage:
      'Section links under the top bar, admin lists, and the one editor every versioned setting uses: a draft is saved and submitted, a second administrator publishes it or sends it back.',
  },
  links: { id: 'patterns.adminKit.links', defaultMessage: 'Section links' },
  people: { id: 'patterns.adminKit.people', defaultMessage: 'People and access' },
  users: { id: 'patterns.adminKit.users', defaultMessage: 'Users' },
  roles: { id: 'patterns.adminKit.roles', defaultMessage: 'Roles' },
  classification: { id: 'patterns.adminKit.classification', defaultMessage: 'Classification' },
  list: { id: 'patterns.adminKit.list', defaultMessage: 'Admin list' },
  types: { id: 'patterns.adminKit.types', defaultMessage: 'Memo types' },
  tabAll: { id: 'patterns.adminKit.tab.all', defaultMessage: 'All' },
  tabInUse: { id: 'patterns.adminKit.tab.inUse', defaultMessage: 'In use' },
  tabOff: { id: 'patterns.adminKit.tab.off', defaultMessage: 'Switched off' },
  show: { id: 'patterns.adminKit.show', defaultMessage: 'Show' },
  filter: { id: 'patterns.adminKit.filter', defaultMessage: 'Filter by name or code' },
  filterPlaceholder: { id: 'patterns.adminKit.filter.placeholder', defaultMessage: 'Filter by name or code…' },
  colName: { id: 'patterns.adminKit.col.name', defaultMessage: 'Name' },
  colCode: { id: 'patterns.adminKit.col.code', defaultMessage: 'Code' },
  colStatus: { id: 'patterns.adminKit.col.status', defaultMessage: 'Status' },
  colActions: { id: 'patterns.adminKit.col.actions', defaultMessage: 'Actions' },
  inUse: { id: 'patterns.adminKit.inUse', defaultMessage: 'In use' },
  off: { id: 'patterns.adminKit.offBadge', defaultMessage: 'Switched off' },
  open: { id: 'patterns.adminKit.open', defaultMessage: 'Open' },
  switchOff: { id: 'patterns.adminKit.switchOff', defaultMessage: 'Switch off' },
  switchOffHint: {
    id: 'patterns.adminKit.switchOffHint',
    defaultMessage: 'Memos already written keep it.',
  },
  footer: {
    id: 'patterns.adminKit.footer',
    defaultMessage: 'Every change is reviewed by a second administrator before it applies.',
  },
  emptyList: { id: 'patterns.adminKit.emptyList', defaultMessage: 'Show the list with nothing in it' },
  emptyTitle: { id: 'patterns.adminKit.empty.title', defaultMessage: 'No memo types yet.' },
  emptyDescription: {
    id: 'patterns.adminKit.empty.description',
    defaultMessage: 'Add one for each kind of memo people raise; a second administrator publishes it.',
  },
  newType: { id: 'patterns.adminKit.newType', defaultMessage: 'New memo type' },
  noMatch: { id: 'patterns.adminKit.noMatch', defaultMessage: 'No memo type matches.' },
  noMatchHint: { id: 'patterns.adminKit.noMatch.hint', defaultMessage: 'Try another name or code, or another tab.' },
  editor: { id: 'patterns.adminKit.editor', defaultMessage: 'Versions and review' },
  state: { id: 'patterns.adminKit.state', defaultMessage: 'Version shown' },
  mine: { id: 'patterns.adminKit.mine', defaultMessage: 'I submitted it' },
  manage: { id: 'patterns.adminKit.manage', defaultMessage: 'I may change drafts' },
  tabs: { id: 'patterns.adminKit.tabs', defaultMessage: 'Parts of the memo type' },
  tabSettings: { id: 'patterns.adminKit.tab.settings', defaultMessage: 'Settings' },
  tabChanges: { id: 'patterns.adminKit.tab.changes', defaultMessage: 'Changes' },
  name: { id: 'patterns.adminKit.name', defaultMessage: 'Name' },
  prefix: { id: 'patterns.adminKit.prefix', defaultMessage: 'Reference prefix' },
  units: { id: 'patterns.adminKit.units', defaultMessage: 'Who may raise it' },
  addUnit: { id: 'patterns.adminKit.addUnit', defaultMessage: 'Add a unit' },
  credit: { id: 'patterns.adminKit.credit', defaultMessage: 'Credit proposal' },
  creditRisk: { id: 'patterns.adminKit.creditRisk', defaultMessage: 'Credit Risk with the units below it' },
  person1: { id: 'patterns.adminKit.person1', defaultMessage: 'Shirin Akter' },
  person2: { id: 'patterns.adminKit.person2', defaultMessage: 'Arif Rahman' },
  remark: {
    id: 'patterns.adminKit.remark',
    defaultMessage: 'The amount field needs two decimals. Please add them and send it again.',
  },
  approvers: { id: 'patterns.adminKit.approvers', defaultMessage: 'Approvers' },
  authorChooses: { id: 'patterns.adminKit.authorChooses', defaultMessage: 'The author chooses them' },
  workflowNames: { id: 'patterns.adminKit.workflowNames', defaultMessage: 'The workflow names every step' },
  amountField: { id: 'patterns.adminKit.amountField', defaultMessage: 'Field “Facility amount”' },
})

interface DemoType {
  id: string
  name: string
  code: string
  active: boolean
}

const TYPES: DemoType[] = [
  { id: '1', name: 'Credit proposal', code: 'CR', active: true },
  { id: '2', name: 'Policy change', code: 'POL', active: true },
  { id: '3', name: 'Expense approval', code: 'EXP', active: true },
  { id: '4', name: 'IT change request', code: 'IT', active: true },
  { id: '5', name: 'Risk exception', code: 'RSK', active: true },
  { id: '6', name: 'Staff loan', code: 'SL', active: false },
  { id: '7', name: 'Vendor onboarding', code: 'VND', active: false },
]

function DemoList() {
  const intl = useIntl()
  const toast = useToast()
  const [tab, setTab] = useState('all')
  const [filter, setFilter] = useState('')
  const [nothing, setNothing] = useState(false)
  const all = nothing ? [] : TYPES
  const rows = all.filter(
    (t) => (tab === 'all' || (tab === 'inUse') === t.active) && matchesFilter(filter, t.name, t.code),
  )
  const columns: DataTableColumn<DemoType>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(m.colName),
      cell: ({ row }) => (
        <button
          type="button"
          className="inline-flex min-h-6 items-center text-start font-medium underline-offset-4 hover:underline touch:min-h-11"
          onClick={() => {
            toast.show(row.original.name)
          }}
        >
          {row.original.name}
        </button>
      ),
    },
    {
      id: 'code',
      phone: 'meta',
      header: intl.formatMessage(m.colCode),
      cell: ({ row }) => <code className="font-mono">{row.original.code}</code>,
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(m.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.active ? 'ok' : 'neutral'}>
          {intl.formatMessage(row.original.active ? m.inUse : m.off)}
        </Badge>
      ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.colActions)}</span>,
      cell: ({ row }) => (
        <RowMenu
          name={row.original.name}
          actions={[
            {
              label: intl.formatMessage(m.switchOff),
              hint: intl.formatMessage(m.switchOffHint),
              destructive: true,
              onSelect: () => {
                toast.show(intl.formatMessage(m.switchOff))
              },
            },
            {
              label: intl.formatMessage(m.open),
              onSelect: () => {
                toast.show(row.original.name)
              },
            },
          ]}
        />
      ),
    },
  ]
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{intl.formatMessage(m.list)}</h3>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={nothing} onCheckedChange={setNothing} />
        {intl.formatMessage(m.emptyList)}
      </label>
      <AdminList
        caption={intl.formatMessage(m.types)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        note={intl.formatMessage(m.footer)}
        tabs={{
          label: intl.formatMessage(m.show),
          value: tab,
          onValueChange: setTab,
          items: [
            { value: 'all', label: intl.formatMessage(m.tabAll) },
            { value: 'inUse', label: intl.formatMessage(m.tabInUse), count: all.filter((t) => t.active).length },
            { value: 'off', label: intl.formatMessage(m.tabOff), count: all.filter((t) => !t.active).length },
          ],
        }}
        filter={{
          label: intl.formatMessage(m.filter),
          placeholder: intl.formatMessage(m.filterPlaceholder),
          value: filter,
          onValueChange: setFilter,
        }}
        narrowed={all.length > 0}
        empty={{
          title: intl.formatMessage(m.emptyTitle),
          description: intl.formatMessage(m.emptyDescription),
          action: (
            <Button>
              <Plus aria-hidden="true" />
              {intl.formatMessage(m.newType)}
            </Button>
          ),
        }}
        noMatch={{ title: intl.formatMessage(m.noMatch), description: intl.formatMessage(m.noMatchHint) }}
      />
    </div>
  )
}

/** The demo's settings: greyed while read-only, "Add a unit" only while editable. */
function DemoSettings({ name, onName }: { name: string; onName: (name: string) => void }) {
  const intl = useIntl()
  return (
    <ReadOnlyFieldset className="flex max-w-xl flex-col gap-4">
      <Field label={intl.formatMessage(m.name)}>
        {(p) => (
          <Input
            {...p}
            value={name}
            onChange={(e) => {
              onName(e.target.value)
            }}
          />
        )}
      </Field>
      <Field label={intl.formatMessage(m.prefix)}>{(p) => <Input {...p} value="CR" readOnly />}</Field>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{intl.formatMessage(m.units)}</p>
        <p className="text-sm">{intl.formatMessage(m.creditRisk)}</p>
        <EditOnly>
          <Button variant="outline" className="w-fit">
            <Plus aria-hidden="true" />
            {intl.formatMessage(m.addUnit)}
          </Button>
        </EditOnly>
      </div>
    </ReadOnlyFieldset>
  )
}

const wait = () =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, 300)
  })

function DemoEditor() {
  const intl = useIntl()
  const [state, setState] = useState<VersionState>('DRAFT')
  const [mine, setMine] = useState(false)
  const [manage, setManage] = useState(true)
  const [tab, setTab] = useState('settings')
  const [name, setName] = useState('')
  const saved = intl.formatMessage(m.credit)
  const shown = name || saved
  const shirin = { id: 'shirin', name: intl.formatMessage(m.person1) }
  const arif = { id: 'arif', name: intl.formatMessage(m.person2) }
  const version: VersionInfo = {
    number: state === 'PUBLISHED' ? 4 : 5,
    state,
    createdBy: shirin,
    createdAt: '2026-11-14T09:00:00Z',
    ...(state === 'IN_REVIEW' ? { submittedBy: shirin, submittedAt: '2026-11-17T10:30:00Z' } : {}),
    ...(state === 'DRAFT'
      ? { reviewedBy: arif, reviewedAt: '2026-11-16T08:00:00Z', reviewRemark: intl.formatMessage(m.remark) }
      : {}),
    ...(state === 'PUBLISHED' ? { reviewedBy: arif, publishedAt: '2026-09-02T08:00:00Z' } : {}),
  }
  const versions = [
    { number: 5, state: state === 'PUBLISHED' ? ('DRAFT' as const) : state },
    { number: 4, state: 'PUBLISHED' as const },
  ]
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{intl.formatMessage(m.editor)}</h3>
      <div className="flex flex-wrap items-center gap-4">
        <Tabs
          value={state}
          onValueChange={(v) => {
            setState(v as VersionState)
          }}
        >
          <TabsList look="segmented" aria-label={intl.formatMessage(m.state)}>
            <TabsTrigger value="DRAFT">{versionStateLabel(intl, 'DRAFT')}</TabsTrigger>
            <TabsTrigger value="IN_REVIEW">{versionStateLabel(intl, 'IN_REVIEW')}</TabsTrigger>
            <TabsTrigger value="PUBLISHED">{versionStateLabel(intl, 'PUBLISHED')}</TabsTrigger>
          </TabsList>
        </Tabs>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={mine} onCheckedChange={setMine} />
          {intl.formatMessage(m.mine)}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={manage} onCheckedChange={setManage} />
          {intl.formatMessage(m.manage)}
        </label>
      </div>
      <div className="rounded-lg border p-4">
        <VersionedEditor
          versions={versions}
          version={version}
          onSelect={(number) => {
            setState(number === 4 ? 'PUBLISHED' : 'DRAFT')
          }}
          canManage={manage}
          canApprove
          me={mine ? 'shirin' : 'arif'}
          dirty={name !== ''}
          onSave={wait}
          onSubmit={async () => {
            await wait()
            setState('IN_REVIEW')
          }}
          onSendBack={async () => {
            await wait()
            setState('DRAFT')
          }}
          onApprove={async () => {
            await wait()
            setState('PUBLISHED')
          }}
          onNewDraft={async () => {
            await wait()
            setState('DRAFT')
          }}
          onChanged={() => undefined}
          onReset={() => {
            setName('')
          }}
        >
          <Tabs
            value={tab}
            onValueChange={(v) => {
              setTab(String(v))
            }}
          >
            <TabsList look="segmented" aria-label={intl.formatMessage(m.tabs)}>
              <TabsTrigger value="settings">{intl.formatMessage(m.tabSettings)}</TabsTrigger>
              <TabsTrigger value="changes">{intl.formatMessage(m.tabChanges)}</TabsTrigger>
            </TabsList>
            <TabsContent value="settings" className="pt-2">
              <DemoSettings name={shown} onName={setName} />
            </TabsContent>
            <TabsContent value="changes" className="pt-2">
              <ChangesTable
                against={4}
                changes={[
                  {
                    id: 'approvers',
                    what: intl.formatMessage(m.approvers),
                    kind: 'changed',
                    before: intl.formatMessage(m.authorChooses),
                    after: intl.formatMessage(m.workflowNames),
                  },
                  { id: 'amount', what: intl.formatMessage(m.amountField), kind: 'added' },
                ]}
              />
            </TabsContent>
          </Tabs>
        </VersionedEditor>
      </div>
    </div>
  )
}

export function AdminKitSection() {
  const intl = useIntl()
  return (
    <section aria-labelledby="patterns-admin-kit" className="flex flex-col gap-6">
      <div>
        <h2 id="patterns-admin-kit" className="text-lg font-semibold">
          {intl.formatMessage(m.title)}
        </h2>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(m.lead)}</p>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-base font-semibold">{intl.formatMessage(m.links)}</h3>
        <SectionLinksNav
          label={intl.formatMessage(m.people)}
          links={[
            { id: 'users', to: '/patterns', label: m.users, current: true },
            { id: 'roles', to: '/patterns', label: m.roles, current: false },
            { id: 'classifications', to: '/patterns', label: m.classification, current: false },
          ]}
        />
      </div>
      <DemoList />
      <DemoEditor />
    </section>
  )
}
