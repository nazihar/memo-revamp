import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listRolesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { deleteRole } from '@/api/generated/sdk.gen'
import type { Role } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu, type RowAction } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { ConfirmDetail } from '@/features/admin/user-actions'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { accessRefusal, am, amv, catalogueLabel, roleName } from './access-messages'

/** The User role every active person holds without a grant. */
const isEveryone = (role: Role) => role.builtIn === 'user'

/**
 * `/admin/roles` (redesign E07 T4, design §4.2, board Roles): built-in and custom roles, each summed up by its
 * permissions. Each opens on its own page (`RolePage`): a custom role to edit, a built-in one to read and copy.
 */
export function RolesPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const roles = useQuery(listRolesOptions())
  const [removingId, setRemovingId] = useState<string>()
  // The dialog acts on the role as the list has it now: after a refusal the list is read again, and a second try goes
  // with the role's new version.
  const roleOf = (id: string | undefined) => (id ? roles.data?.find((r) => r.id === id) : undefined)
  const removing = roleOf(removingId)

  const open = (role: Role) => {
    void navigate({ to: '/admin/roles/$roleId', params: { roleId: role.id } })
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
            <Link
              to="/admin/roles/$roleId"
              params={{ roleId: row.original.id }}
              className="font-medium underline-offset-4 hover:underline"
            >
              {roleName(intl, row.original)}
            </Link>
            {row.original.builtIn ? <Badge tone="muted">{intl.formatMessage(am.builtIn)}</Badge> : null}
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
      phone: { line: 1 },
      phoneLabel: true,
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
      cell: ({ row }) => <RowMenu name={roleName(intl, row.original)} actions={rowActions(row.original)} />,
    },
  ]

  return (
    <section aria-labelledby="roles-title">
      <PageHeader
        title={<span id="roles-title">{intl.formatMessage(am.rolesTitle)}</span>}
        description={intl.formatMessage(am.rolesLead)}
        actions={
          <Button render={<Link to="/admin/roles/new" />}>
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
