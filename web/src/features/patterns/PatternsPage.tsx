import type { SortingState } from '@tanstack/react-table'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Download, Plus, Users } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { FormGrid, FormPage, UnsavedBanner } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { TreePanel, type TreeNode } from '@/components/page/TreePanel'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { SearchField } from '@/components/ui/search-field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast-context'

// The Base UI sections load on their own, so the gallery's chunk stays under Vite's 500 kB warning.
const PrimitivesSection = lazy(() => import('./PrimitivesSection').then((x) => ({ default: x.PrimitivesSection })))
const KitSection = lazy(() => import('./KitSection').then((x) => ({ default: x.KitSection })))
const ChoosingSection = lazy(() => import('./ChoosingSection').then((x) => ({ default: x.ChoosingSection })))
const PageStatesSection = lazy(() => import('./PageStatesSection').then((x) => ({ default: x.PageStatesSection })))
const OverlaysSection = lazy(() => import('./OverlaysSection').then((x) => ({ default: x.OverlaysSection })))
const ListsSection = lazy(() => import('./ListsSection').then((x) => ({ default: x.ListsSection })))
const AdminKitSection = lazy(() => import('./AdminKitSection').then((x) => ({ default: x.AdminKitSection })))
const CommitteeRoomSection = lazy(() =>
  import('./CommitteeRoomSection').then((x) => ({ default: x.CommitteeRoomSection })),
)
const CopyDownloadSection = lazy(() =>
  import('./CopyDownloadSection').then((x) => ({ default: x.CopyDownloadSection })),
)

const m = defineMessages({
  title: { id: 'patterns.title', defaultMessage: 'Patterns' },
  description: {
    id: 'patterns.description',
    defaultMessage: 'Every page template and component with synthetic data. Development and test builds only.',
  },
  list: { id: 'patterns.list', defaultMessage: 'List page' },
  detail: { id: 'patterns.detail', defaultMessage: 'Detail page and tabs' },
  form: { id: 'patterns.form', defaultMessage: 'Form page' },
  tree: { id: 'patterns.tree', defaultMessage: 'Tree' },
  dialogs: { id: 'patterns.dialogs', defaultMessage: 'Dialogs' },
  users: { id: 'patterns.users', defaultMessage: 'Users' },
  invite: { id: 'patterns.invite', defaultMessage: 'Invite user' },
  export: { id: 'patterns.export', defaultMessage: 'Export' },
  colName: { id: 'patterns.col.name', defaultMessage: 'Name' },
  colRole: { id: 'patterns.col.role', defaultMessage: 'Role' },
  colStatus: { id: 'patterns.col.status', defaultMessage: 'Status' },
  search: { id: 'patterns.search', defaultMessage: 'Search users' },
  searchPlaceholder: { id: 'patterns.search.placeholder', defaultMessage: 'Search name or email…' },
  details: { id: 'patterns.tab.details', defaultMessage: 'Details' },
  history: { id: 'patterns.tab.history', defaultMessage: 'History' },
  unitName: { id: 'patterns.unit.name', defaultMessage: 'Name' },
  unitCode: { id: 'patterns.unit.code', defaultMessage: 'Code' },
  unitCodeHint: { id: 'patterns.unit.code.hint', defaultMessage: 'Used in reference numbers. 2–10 letters.' },
  unitParent: { id: 'patterns.unit.parent', defaultMessage: 'Parent unit' },
  unitDescription: { id: 'patterns.unit.description', defaultMessage: 'Description' },
  save: { id: 'patterns.save', defaultMessage: 'Save changes' },
  discard: { id: 'patterns.discard', defaultMessage: 'Discard changes' },
  saved: { id: 'patterns.saved', defaultMessage: 'Changes saved' },
  simulateServer: {
    id: 'patterns.simulate',
    defaultMessage: 'Code "TAKEN" is refused on the field; "LOCKED" is refused for the whole form.',
  },
  locked: { id: 'patterns.locked', defaultMessage: 'The unit is locked while its review is open.' },
  units: { id: 'patterns.units', defaultMessage: 'Units' },
  openDialog: { id: 'patterns.dialog.open', defaultMessage: 'Open dialog' },
  dialogTitle: { id: 'patterns.dialog.title', defaultMessage: 'Rename unit' },
  dialogDescription: {
    id: 'patterns.dialog.description',
    defaultMessage: 'The new name appears everywhere the unit is shown.',
  },
  cancel: { id: 'patterns.cancel', defaultMessage: 'Cancel' },
  rename: { id: 'patterns.rename', defaultMessage: 'Rename' },
  openConfirm: { id: 'patterns.confirm.open', defaultMessage: 'Deactivate user' },
  confirmTitle: { id: 'patterns.confirm.title', defaultMessage: 'Deactivate this user?' },
  confirmDescription: {
    id: 'patterns.confirm.description',
    defaultMessage: 'They will be signed out and cannot sign in until reactivated.',
  },
  deactivate: { id: 'patterns.deactivate', defaultMessage: 'Deactivate' },
  emptyTitle: { id: 'patterns.empty.title', defaultMessage: 'No users match these filters' },
  emptyDescription: {
    id: 'patterns.empty.description',
    defaultMessage: 'Users whose name or email has the words show here.',
  },
})

// Messages with placeholders are typed (react-intl 12).
const pm = defineMessages<{ selected: { name: string } }>({
  selected: { id: 'patterns.selected', defaultMessage: 'Selected: {name}' },
})

const statusTone: Record<string, Tone> = { Active: 'ok', Invited: 'warn', Locked: 'danger', Deactivated: 'neutral' }

interface DemoUser {
  id: string
  name: string
  email: string
  role: string
  status: string
}

const SURNAMES = ['Rahman', 'Okafor', 'Martins', 'Watanabe', 'Haddad', 'Herrera', 'Novak', 'Lindqvist']
const GIVEN = ['Amina', 'Daniel', 'Sofia', 'Kenji', 'Leila', 'Tomás', 'Ivana', 'Erik']
const ROLES = ['Tenant admin', 'Org admin', 'Auditor', 'User']
const STATUSES = ['Active', 'Invited', 'Locked', 'Deactivated']

/** 23 synthetic users (deterministic). */
const USERS: DemoUser[] = Array.from({ length: 23 }, (_, i) => {
  const given = GIVEN[i % GIVEN.length] ?? 'Ana'
  const surname = SURNAMES[(i * 3) % SURNAMES.length] ?? 'Doe'
  return {
    id: `u${String(i + 1)}`,
    name: `${given} ${surname}`,
    email: `${given.toLowerCase()}.${surname.toLowerCase()}@demo.example`.normalize('NFD').replace(/[̀-ͯ]/g, ''),
    role: ROLES[i % ROLES.length] ?? 'User',
    status: STATUSES[(i * 7) % STATUSES.length] ?? 'Active',
  }
})

/** A small batch, so the gallery's 23 users take Show more twice (the app's lists take 50, or 25 on phones). */
const PAGE = 8

/** Synthetic org units (data, not UI text). */
const PARENTS = [
  { value: 'head-office', label: 'Head Office' },
  { value: 'branches', label: 'Branches' },
]

function ListSection() {
  const intl = useIntl()
  const [sorting, setSorting] = useState<SortingState>([])
  const [shown, setShown] = useState(PAGE)
  const [filter, setFilter] = useState('')
  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const filtered = USERS.filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.includes(q))
    const sort = sorting[0]
    if (!sort) return filtered
    const key = sort.id as keyof DemoUser
    return [...filtered].sort((a, b) => a[key].localeCompare(b[key]) * (sort.desc ? -1 : 1))
  }, [filter, sorting])
  const page = rows.slice(0, shown)
  const columns: DataTableColumn<DemoUser>[] = [
    {
      id: 'name',
      accessorKey: 'name',
      phone: 'title',
      header: intl.formatMessage(m.colName),
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.name}</div>
          <div className="text-xs text-muted-foreground">{row.original.email}</div>
        </div>
      ),
    },
    { id: 'role', accessorKey: 'role', phone: 'meta', header: intl.formatMessage(m.colRole) },
    {
      id: 'status',
      accessorKey: 'status',
      phone: 'badge',
      header: intl.formatMessage(m.colStatus),
      cell: ({ row }) => <Badge tone={statusTone[row.original.status] ?? 'neutral'}>{row.original.status}</Badge>,
    },
  ]
  return (
    <section aria-labelledby="patterns-list" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="patterns-list">{intl.formatMessage(m.users)}</span>}
        actions={
          <>
            <Button variant="outline">
              <Download aria-hidden="true" />
              {intl.formatMessage(m.export)}
            </Button>
            <Button>
              <Plus aria-hidden="true" />
              {intl.formatMessage(m.invite)}
            </Button>
          </>
        }
        className="mb-0"
      />
      {/* The toolbar's search box (owner feedback 2026-12-19): no label over it, its name and placeholder say what it searches. */}
      <SearchField
        aria-label={intl.formatMessage(m.search)}
        placeholder={intl.formatMessage(m.searchPlaceholder)}
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value)
          setShown(PAGE)
        }}
      />
      <DataTable
        caption={intl.formatMessage(m.users)}
        columns={columns}
        rows={page}
        getRowId={(u) => u.id}
        rowLabel={(u) => u.name}
        sorting={sorting}
        onSortingChange={(s) => {
          setSorting(s)
          setShown(PAGE)
        }}
        empty={
          <EmptyState
            icon={Users}
            title={intl.formatMessage(m.emptyTitle)}
            description={intl.formatMessage(m.emptyDescription)}
            onClearFilters={() => {
              setFilter('')
            }}
          />
        }
        more={{
          hasMore: shown < rows.length,
          loading: false,
          onShowMore: () => {
            setShown(shown + PAGE)
          },
        }}
      />
    </section>
  )
}

function DetailSection() {
  const intl = useIntl()
  const search: { tab?: string } = useSearch({ strict: false })
  const navigate = useNavigate()
  const tab = search.tab === 'history' ? 'history' : 'details'
  return (
    <section aria-labelledby="patterns-detail" className="flex flex-col gap-3">
      <h2 id="patterns-detail" className="text-base font-semibold">
        {intl.formatMessage(m.detail)}
      </h2>
      <Tabs
        value={tab}
        onValueChange={(value) => void navigate({ to: '.', search: { tab: String(value) }, replace: true })}
      >
        <TabsList>
          <TabsTrigger value="details">{intl.formatMessage(m.details)}</TabsTrigger>
          <TabsTrigger value="history">{intl.formatMessage(m.history)}</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="py-3 text-sm">
          {intl.formatMessage(m.unitCodeHint)}
        </TabsContent>
        <TabsContent value="history" className="py-3 text-sm">
          {intl.formatMessage(m.simulateServer)}
        </TabsContent>
      </Tabs>
    </section>
  )
}

/** The server the gallery's forms pretend to talk to: "TAKEN" is refused on the code, "LOCKED" for the whole form. */
function simulatedServer(intl: IntlShape, code: string): Refusal | undefined {
  if (code.trim() === 'TAKEN') return { fields: { code: intl.formatMessage(formMessages.taken) } }
  if (code.trim() === 'LOCKED') return intl.formatMessage(m.locked)
  return undefined
}

function FormSection() {
  const intl = useIntl()
  const toast = useToast()
  const form = useAppForm({
    defaultValues: { name: 'Credit Risk', code: 'CRD', parent: 'head-office', description: '' },
  })
  return (
    <section aria-labelledby="patterns-form" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="patterns-form" className="text-base font-semibold">
          {intl.formatMessage(m.form)}
        </h2>
        <form.Subscribe selector={(s) => s.isDirty}>{(dirty) => <UnsavedBanner visible={dirty} />}</form.Subscribe>
      </div>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(m.simulateServer)}</p>
      <FormPage
        form={form}
        submitLabel={intl.formatMessage(m.save)}
        onSubmit={async ({ code }) => {
          await Promise.resolve()
          const refusal = simulatedServer(intl, code)
          if (refusal) return refusal
          toast.show(intl.formatMessage(m.saved))
          return undefined
        }}
      >
        <FormGrid>
          <form.AppField name="name" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label={intl.formatMessage(m.unitName)} required />}
          </form.AppField>
          <form.AppField name="code" validators={{ onDynamic: required }}>
            {(field) => (
              <field.TextField
                label={intl.formatMessage(m.unitCode)}
                hint={intl.formatMessage(m.unitCodeHint)}
                required
              />
            )}
          </form.AppField>
          <form.AppField name="parent">
            {(field) => <field.SelectField label={intl.formatMessage(m.unitParent)} options={PARENTS} />}
          </form.AppField>
          <form.AppField name="description">
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(m.unitDescription)}
                optional
                className="md:col-span-2"
                rows={3}
              />
            )}
          </form.AppField>
        </FormGrid>
      </FormPage>
    </section>
  )
}

/** The gallery's FormDialog: two required fields and the simulated server. */
function RenameDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: 'Credit Risk', code: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.dialogTitle)}
      description={intl.formatMessage(m.dialogDescription)}
      submitLabel={intl.formatMessage(m.rename)}
      saved={intl.formatMessage(m.saved)}
      onSubmit={async ({ code }) => {
        await Promise.resolve()
        return simulatedServer(intl, code)
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(m.unitName)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="code" validators={{ onDynamic: required }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(m.unitCode)}
            hint={intl.formatMessage(m.simulateServer)}
            required
            autoComplete="off"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

const TREE: TreeNode[] = [
  {
    id: 'bank',
    label: 'Demo Bank Ltd',
    children: [
      {
        id: 'head-office',
        label: 'Head Office',
        children: [
          { id: 'finance', label: 'Finance' },
          {
            id: 'credit',
            label: 'Credit Risk',
            children: [
              { id: 'retail', label: 'Retail Credit' },
              { id: 'corporate', label: 'Corporate Credit' },
            ],
          },
          { id: 'operations', label: 'Operations' },
        ],
      },
      { id: 'branches', label: 'Branches', children: [{ id: 'north', label: 'North Region' }] },
    ],
  },
]

function TreeSection() {
  const intl = useIntl()
  const [selected, setSelected] = useState('credit')
  const name = useMemo(() => {
    const find = (nodes: TreeNode[]): string | undefined =>
      nodes.map((n) => (n.id === selected ? n.label : find(n.children ?? []))).find(Boolean)
    return find(TREE) ?? ''
  }, [selected])
  return (
    <section aria-labelledby="patterns-tree" className="flex flex-col gap-3">
      <h2 id="patterns-tree" className="text-base font-semibold">
        {intl.formatMessage(m.tree)}
      </h2>
      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <div className="rounded-lg border bg-card p-2">
          <TreePanel
            label={intl.formatMessage(m.units)}
            nodes={TREE}
            selectedId={selected}
            onSelect={setSelected}
            defaultExpanded={['bank', 'head-office']}
          />
        </div>
        <p className="text-sm">{intl.formatMessage(pm.selected, { name })}</p>
      </div>
    </section>
  )
}

function DialogSection() {
  const intl = useIntl()
  const toast = useToast()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  return (
    <section aria-labelledby="patterns-dialogs" className="flex flex-col gap-3">
      <h2 id="patterns-dialogs" className="text-base font-semibold">
        {intl.formatMessage(m.dialogs)}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setDialogOpen(true)
          }}
        >
          {intl.formatMessage(m.openDialog)}
        </Button>
        <Button
          variant="destructive"
          onClick={() => {
            setConfirmOpen(true)
          }}
        >
          {intl.formatMessage(m.openConfirm)}
        </Button>
      </div>
      {dialogOpen ? (
        <RenameDialog
          onClose={() => {
            setDialogOpen(false)
          }}
        />
      ) : null}
      <AlertDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={intl.formatMessage(m.confirmTitle)}
        description={intl.formatMessage(m.confirmDescription)}
        confirmLabel={intl.formatMessage(m.deactivate)}
        cancelLabel={intl.formatMessage(m.cancel)}
        destructive
        onConfirm={() => {
          toast.show(intl.formatMessage(m.saved))
        }}
      />
    </section>
  )
}

/** Patterns gallery (E01 design §5): target of component-level e2e, axe and visual tests until feature screens exist. */
export function PatternsPage() {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={intl.formatMessage(m.title)}
        description={intl.formatMessage(m.description)}
        className="mb-0"
      />
      <ListSection />
      <DetailSection />
      <FormSection />
      <TreeSection />
      <DialogSection />
      <Suspense fallback={null}>
        {/* The list kit (redesign E04 T4), after the templates so the visual spec's indexes stay. */}
        <ListsSection />
        <PageStatesSection />
        {/* The admin kit (redesign E07 T1). */}
        <AdminKitSection />
        {/* The committee pages' shared parts (redesign E09 T1). */}
        <CommitteeRoomSection />
        {/* Copy and download (redesign E06 T1). */}
        <CopyDownloadSection />
      </Suspense>
      {/* After the others, so the visual spec's section indexes (0, 2, 4) still address the same sections. */}
      <Suspense fallback={null}>
        <PrimitivesSection />
        <KitSection />
        {/* Overlays before Choosing: the Choosing phone spec scrolls to the end of the gallery. */}
        <OverlaysSection />
        <ChoosingSection />
      </Suspense>
    </div>
  )
}
