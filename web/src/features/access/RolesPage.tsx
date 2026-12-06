import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { listPermissionsOptions, listRolesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { createRole, deleteRole, updateRole } from '@/api/generated/sdk.gen'
import type { PermissionInfo, Role } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu, type RowAction } from '@/components/admin/AdminList'
import { ReadOnlyNote, ReadOnlyProvider } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { formatFormError, required, useAppForm, useFieldContext } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toast-context'
import { ConfirmDetail } from '@/features/admin/user-actions'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { accessRefusal, am, amv, catalogueLabel } from './access-messages'
import { groupPermissions } from './permission-groups'

type Editing = { mode: 'new'; permissions?: string[] } | { mode: 'edit' | 'view'; id: string }

/** The User role every active person holds without a grant. */
const isEveryone = (role: Role) => role.builtIn === 'user'

/**
 * `/admin/roles` (redesign E07 T4, design §4.2, board Roles): built-in and custom roles, each summed up by its
 * permissions. A custom role opens to edit, a built-in one to read (and copy into a role of one's own).
 */
export function RolesPage() {
  const intl = useIntl()
  const roles = useQuery(listRolesOptions())
  const [editing, setEditing] = useState<Editing>()
  const [removingId, setRemovingId] = useState<string>()
  // The dialogs act on the role as the list has it now: after a refusal the list is read again, and a second try goes
  // with the role's new version.
  const roleOf = (id: string | undefined) => (id ? roles.data?.find((r) => r.id === id) : undefined)
  const editingRole = editing && editing.mode !== 'new' ? roleOf(editing.id) : undefined
  const removing = roleOf(removingId)

  const nameOf = (role: Role) => (role.builtIn ? catalogueLabel(intl, role.builtIn, role.name) : role.name)
  const open = (role: Role) => {
    setEditing({ mode: role.builtIn ? 'view' : 'edit', id: role.id })
  }
  const summary = (role: Role) => {
    if (role.builtIn === 'tenant_admin') return intl.formatMessage(am.everythingButOnPurpose)
    const labels = role.permissions.map((p) => catalogueLabel(intl, p))
    const first = labels.slice(0, 2).join(', ')
    return labels.length > 2 ? intl.formatMessage(amv.andMore, { first, count: labels.length - 2 }) : first
  }
  const rowActions = (role: Role): RowAction[] =>
    role.builtIn
      ? [
          {
            label: intl.formatMessage(am.viewPermissions),
            onSelect: () => {
              open(role)
            },
          },
        ]
      : [
          {
            label: intl.formatMessage(am.edit),
            onSelect: () => {
              open(role)
            },
          },
          {
            label: intl.formatMessage(am.deleteRole),
            destructive: true,
            onSelect: () => {
              setRemovingId(role.id)
            },
          },
        ]

  const columns: DataTableColumn<Role>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(am.colRole),
      cell: ({ row }) => (
        <span className="block">
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="text-start font-medium underline-offset-4 hover:underline"
              onClick={() => {
                open(row.original)
              }}
            >
              {nameOf(row.original)}
            </button>
            {row.original.builtIn ? (
              <Badge tone="muted" icon={null}>
                {intl.formatMessage(am.builtIn)}
              </Badge>
            ) : null}
          </span>
          {row.original.description ? (
            <span className="block text-xs text-muted-foreground">{row.original.description}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'permissions',
      header: intl.formatMessage(am.colPermissions),
      cell: ({ row }) => (
        <span className="block">
          <span className="block">{summary(row.original)}</span>
          <span className="block text-xs text-muted-foreground">
            {intl.formatMessage(amv.permissionCount, { count: row.original.permissions.length })}
          </span>
        </span>
      ),
    },
    {
      id: 'grants',
      header: intl.formatMessage(am.colHolders),
      cell: ({ row }) =>
        isEveryone(row.original) ? (
          intl.formatMessage(am.everyone)
        ) : (
          <span className={row.original.grants === 0 ? 'text-muted-foreground' : undefined}>
            {intl.formatNumber(row.original.grants)}
          </span>
        ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(am.colActions)}</span>,
      cell: ({ row }) => <RowMenu name={nameOf(row.original)} actions={rowActions(row.original)} />,
    },
  ]

  return (
    <section aria-labelledby="roles-title">
      <PageHeader
        title={<span id="roles-title">{intl.formatMessage(am.rolesTitle)}</span>}
        description={intl.formatMessage(am.rolesLead)}
        actions={
          <Button
            onClick={() => {
              setEditing({ mode: 'new' })
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(am.newRole)}
          </Button>
        }
      />
      <AdminList
        empty={{ title: intl.formatMessage(am.noRolesYet) }}
        noMatch={{ title: intl.formatMessage(am.noRolesYet) }}
        caption={intl.formatMessage(am.allRolesCaption)}
        columns={columns}
        rows={roles.data ?? []}
        getRowId={(r) => r.id}
        state={roles.isPending ? 'loading' : roles.isError ? 'error' : 'ready'}
        error={{ error: roles.error, onRetry: () => void roles.refetch() }}
        note={intl.formatMessage(am.rolesNote)}
      />
      {editing && (editing.mode === 'new' || editingRole) ? (
        <RoleDialog
          // A copy opens a new dialog with the built-in role's permissions chosen.
          key={editing.mode === 'new' ? 'new' : editing.id}
          mode={editing.mode}
          role={editingRole}
          copied={editing.mode === 'new' ? editing.permissions : undefined}
          name={editingRole ? nameOf(editingRole) : ''}
          onCopy={(permissions) => {
            setEditing({ mode: 'new', permissions })
          }}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      ) : null}
      {removing ? (
        <RemoveRoleDialog
          role={removing}
          onClose={() => {
            setRemovingId(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/**
 * New role, Edit role, or a built-in role to read (design §4.2): 560 px, the permissions in five groups, each tagged
 * Admin (always needs two-step sign-in) or Per unit (can be limited to a unit). A built-in role shows only what it
 * holds, greyed, with the note and Copy to a new role.
 */
function RoleDialog({
  mode,
  role,
  copied,
  name,
  onCopy,
  onClose,
}: {
  mode: Editing['mode']
  role: Role | undefined
  copied: string[] | undefined
  name: string
  onCopy: (permissions: string[]) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const catalogue = useQuery(listPermissionsOptions())
  const view = mode === 'view'
  const form = useAppForm({
    defaultValues: {
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissions: role?.permissions ?? copied ?? [],
    },
  })
  const [key] = useState(() => newIdempotencyKey())
  const all = catalogue.data ?? []
  const shown = view && role ? all.filter((p) => role.permissions.includes(p.key)) : all

  const save = async (value: { name: string; description: string; permissions: string[] }) => {
    if (view) {
      onCopy(value.permissions)
      return
    }
    const body = {
      name: value.name.trim(),
      ...(value.description.trim() ? { description: value.description.trim() } : {}),
      permissions: value.permissions,
    }
    await withStepUp(() =>
      role
        ? updateRole({
            path: { id: role.id },
            headers: { 'If-Match': `"${String(role.version)}"` },
            body,
            throwOnError: true,
          })
        : createRole({ headers: { 'Idempotency-Key': key }, body, throwOnError: true }),
    )
    await queryClient.invalidateQueries()
  }

  const title = view ? name : intl.formatMessage(role ? am.editRole : am.newRole)
  return (
    <ReadOnlyProvider editable={!view}>
      <FormDialog
        form={form}
        size="list"
        title={title}
        description={intl.formatMessage(view ? am.builtIn : am.roleLead)}
        submitLabel={intl.formatMessage(view ? am.copyRole : am.save)}
        cancelLabel={intl.formatMessage(view ? am.close : am.cancel)}
        {...(view ? {} : { saved: intl.formatMessage(am.saved) })}
        problemMessage={(error) => {
          if (isProblem(error) && error.reason === 'DUPLICATE_NAME') {
            return { fields: { name: intl.formatMessage(am.DUPLICATE_NAME) } }
          }
          // A 412 or a refusal: read the roles again, so a second try goes with the current version.
          if (isProblem(error)) void queryClient.invalidateQueries()
          return accessRefusal(intl, error, { IN_USE: am.roleInUse })
        }}
        onSubmit={save}
        onClose={onClose}
      >
        {view ? (
          <ReadOnlyNote>{intl.formatMessage(am.builtInNote)}</ReadOnlyNote>
        ) : (
          <>
            <form.AppField name="name" validators={{ onDynamic: required }}>
              {(field) => <field.TextField label={intl.formatMessage(am.name)} required autoComplete="off" />}
            </form.AppField>
            <form.AppField name="description">
              {(field) => <field.TextField label={intl.formatMessage(am.description)} autoComplete="off" />}
            </form.AppField>
            {role && role.grants > 0 ? (
              <p className="rounded-md border border-status-warn-border bg-status-warn-bg px-3 py-2 text-sm text-status-warn-fg">
                {intl.formatMessage(amv.holdersNote, { count: role.grants })}
              </p>
            ) : null}
          </>
        )}
        {/* No disabled fieldset around it: the checkboxes read useEditable, and the read-only list must stay focusable. */}
        <form.AppField
          name="permissions"
          validators={{
            onDynamic: ({ value }: { value: string[] }) => (value.length === 0 ? am.choosePermission : undefined),
          }}
        >
          {() => <PermissionPicker permissions={shown} total={all.length} />}
        </form.AppField>
      </FormDialog>
    </ReadOnlyProvider>
  )
}

/** The permissions as checkboxes in their five groups, with the count chosen, the two tags' key and their errors. */
function PermissionPicker({ permissions, total }: { permissions: readonly PermissionInfo[]; total: number }) {
  const intl = useIntl()
  const editable = useEditable()
  const field = useFieldContext<string[]>()
  const chosen = useSelector(field.store, (s) => s.value)
  const error = formatFormError(intl, useSelector(field.store, (s): unknown[] => s.meta.errors)[0])
  const base = useId()
  const keyId = `${base}-key`
  const errorId = `${base}-error`
  const describedBy = [keyId, error ? errorId : undefined].filter(Boolean).join(' ')
  const picked = new Set(chosen)
  const tags = (p: PermissionInfo) => (
    <>
      {p.privileged ? (
        <Badge tone="muted" icon={null}>
          {intl.formatMessage(am.tagAdmin)}
        </Badge>
      ) : null}
      {p.scopable ? (
        <Badge tone="muted" icon={null}>
          {intl.formatMessage(am.tagPerUnit)}
        </Badge>
      ) : null}
    </>
  )
  const picker = (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="m-0 flex min-w-0 flex-col gap-3 p-0">
      <legend className="mb-1 flex w-full flex-wrap items-baseline gap-x-2 text-sm font-medium">
        <span>{intl.formatMessage(am.permissions)}</span>
        <span className="text-xs font-normal text-muted-foreground">
          {editable
            ? intl.formatMessage(amv.chosenOf, { count: chosen.length, total })
            : intl.formatMessage(amv.permissionCount, { count: permissions.length })}
        </span>
      </legend>
      <p id={keyId} className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <Badge tone="muted" icon={null}>
            {intl.formatMessage(am.tagAdmin)}
          </Badge>
          {intl.formatMessage(am.privileged)}
        </span>
        <span className="flex items-center gap-2">
          <Badge tone="muted" icon={null}>
            {intl.formatMessage(am.tagPerUnit)}
          </Badge>
          {intl.formatMessage(am.scopable)}
        </span>
      </p>
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {groupPermissions(permissions).map((group) => (
        <fieldset key={group.id} className="m-0 min-w-0 rounded-md border p-0">
          <legend className="ms-3 px-1 text-xs font-medium text-muted-foreground">
            {intl.formatMessage(group.label)}
          </legend>
          <div className="divide-y">
            {group.items.map((p) => (
              <Label key={p.key} className="items-start px-3 py-2 font-normal">
                <Checkbox
                  checked={picked.has(p.key)}
                  disabled={!editable}
                  aria-describedby={describedBy}
                  aria-invalid={error ? true : undefined}
                  className="mt-0.5"
                  onCheckedChange={(checked) => {
                    const next = new Set(picked)
                    if (checked) next.add(p.key)
                    else next.delete(p.key)
                    field.handleChange([...next])
                    field.handleBlur()
                  }}
                />
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{catalogueLabel(intl, p.key)}</span>
                  {tags(p)}
                </span>
              </Label>
            ))}
          </div>
        </fieldset>
      ))}
    </fieldset>
  )
  if (editable) return picker
  // Read-only, nothing in the list takes focus (a disabled fieldset's contents cannot): the list itself does, so the
  // keyboard can scroll the dialog.
  return (
    <div
      role="group"
      aria-label={intl.formatMessage(am.permissions)}
      tabIndex={0}
      className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {picker}
    </div>
  )
}

/** Remove a custom role nobody holds; a held one is refused in the dialog with what to do first. */
function RemoveRoleDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(am.deleteRoleTitle)}
      description={intl.formatMessage(am.deleteRoleLead)}
      submitLabel={intl.formatMessage(am.deleteRole)}
      cancelLabel={intl.formatMessage(am.keep)}
      destructive
      problemMessage={(error) => {
        if (isProblem(error)) void queryClient.invalidateQueries()
        return accessRefusal(intl, error, { IN_USE: am.removeRoleInUse })
      }}
      onSubmit={async () => {
        await withStepUp(() =>
          deleteRole({
            path: { id: role.id },
            headers: { 'If-Match': `"${String(role.version)}"` },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(am.saved))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <ConfirmDetail title={role.name} detail={intl.formatMessage(amv.grantsHeld, { count: role.grants })} />
    </FormDialog>
  )
}
