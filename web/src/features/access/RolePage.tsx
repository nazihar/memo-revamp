// A role on its own page (feature updates, item 23): New role, Edit role, or a built-in role to read and copy. The
// 32 permissions do not fit a dialog; here they stand in their groups, two columns on a wide screen.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listPermissionsOptions, listRolesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { createRole, updateRole } from '@/api/generated/sdk.gen'
import type { PermissionInfo, Role } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ReadOnlyNote, ReadOnlyProvider } from '@/components/admin/read-only'
import { BackLink } from '@/components/page/BackLink'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, MissingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formMessages, required, useAppForm } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { accessRefusal, am, amv, roleName } from './access-messages'
import { PermissionPicker } from './PermissionPicker'

const TITLE = 'role-title'

/**
 * `/admin/roles/new` (without [roleId]; [from] is a role whose permissions it starts with) and `/admin/roles/$roleId`:
 * a custom role to edit, a built-in one read-only with Copy to a new role.
 */
export function RolePage({ roleId, from }: { roleId?: string; from?: string | undefined }) {
  const intl = useIntl()
  const roles = useQuery(listRolesOptions())
  const catalogue = useQuery(listPermissionsOptions())
  if (roles.isPending || catalogue.isPending) return <LoadingState />
  const failed = roles.isError ? roles : catalogue.isError ? catalogue : undefined
  if (failed) return pageStateFor(failed.error, { onRetry: () => void failed.refetch() })
  const find = (id: string | undefined) => (id ? roles.data?.find((r) => r.id === id) : undefined)
  const role = find(roleId)
  const permissions = catalogue.data ?? []
  if (roleId && !role) {
    return (
      <MissingState
        title={intl.formatMessage(am.roleNotFound)}
        actions={<Button render={<Link to="/admin/roles" />}>{intl.formatMessage(am.goToRoles)}</Button>}
      />
    )
  }
  return (
    <section aria-labelledby={TITLE} className="flex flex-col">
      <BackLink to="/admin/roles" className="self-start">
        {intl.formatMessage(am.backToRoles)}
      </BackLink>
      {role?.builtIn ? (
        <BuiltInRole role={role} permissions={permissions} />
      ) : (
        <RoleForm
          key={role?.id ?? `new-${from ?? ''}`}
          role={role}
          copied={find(from)?.permissions}
          permissions={permissions}
        />
      )}
    </section>
  )
}

/** A built-in role: only what it holds, ticked and greyed, with the note and Copy to a new role. */
function BuiltInRole({ role, permissions }: { role: Role; permissions: readonly PermissionInfo[] }) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { permissions: role.permissions } })
  return (
    <>
      <PageHeader
        title={<span id={TITLE}>{roleName(intl, role)}</span>}
        status={<Badge tone="muted">{intl.formatMessage(am.builtIn)}</Badge>}
        actions={
          <Button variant="outline" render={<Link to="/admin/roles/new" search={{ from: role.id }} />}>
            {intl.formatMessage(am.copyRole)}
          </Button>
        }
      />
      <ReadOnlyProvider editable={false}>
        <div className="flex flex-col gap-4">
          <ReadOnlyNote>{intl.formatMessage(am.builtInNote)}</ReadOnlyNote>
          <form.AppField name="permissions">
            {() => (
              <PermissionPicker
                permissions={permissions.filter((p) => role.permissions.includes(p.key))}
                total={permissions.length}
              />
            )}
          </form.AppField>
        </div>
      </ReadOnlyProvider>
    </>
  )
}

function RoleForm({
  role,
  copied,
  permissions,
}: {
  role: Role | undefined
  copied: string[] | undefined
  permissions: readonly PermissionInfo[]
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({
    defaultValues: {
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissions: role?.permissions ?? copied ?? [],
    },
  })
  // One key per new role: a double click or a retry after a lost response makes it once.
  const [key] = useState(() => newIdempotencyKey())

  const save = async (value: { name: string; description: string; permissions: string[] }) => {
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
    toast.show(intl.formatMessage(am.saved))
    void queryClient.invalidateQueries()
    void navigate({ to: '/admin/roles' })
  }

  return (
    <>
      <PageHeader
        title={
          <span id={TITLE}>
            {role ? intl.formatMessage(amv.editNamed, { name: role.name }) : intl.formatMessage(am.newRole)}
          </span>
        }
        description={intl.formatMessage(am.roleLead)}
      />
      <FormPage
        form={form}
        className="flex flex-col gap-4"
        submitLabel={intl.formatMessage(am.save)}
        discard={false}
        actions={
          <Button variant="outline" render={<Link to="/admin/roles" />}>
            {intl.formatMessage(am.cancel)}
          </Button>
        }
        problemMessage={(error) => {
          if (isProblem(error) && error.reason === 'DUPLICATE_NAME') {
            return { fields: { name: intl.formatMessage(formMessages.taken) } }
          }
          // A 412 or a refusal: read the roles again, so a second try goes with the current version.
          if (isProblem(error)) void queryClient.invalidateQueries()
          return accessRefusal(intl, error, { IN_USE: am.roleInUse })
        }}
        onSubmit={save}
      >
        <Card role="group" aria-labelledby="role-about">
          <CardHeader>
            <CardTitle as="h2" id="role-about" className="text-base">
              {intl.formatMessage(am.roleAbout)}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid items-start gap-4 md:grid-cols-2">
            <form.AppField name="name" validators={{ onDynamic: required }}>
              {(field) => <field.TextField label={intl.formatMessage(am.name)} required autoComplete="off" />}
            </form.AppField>
            <form.AppField name="description">
              {(field) => <field.TextField label={intl.formatMessage(am.description)} optional autoComplete="off" />}
            </form.AppField>
            {role && role.grants > 0 ? (
              <p className="rounded-md border border-status-warn-border bg-status-warn-bg px-3 py-2 text-sm text-status-warn-fg md:col-span-2">
                {intl.formatMessage(amv.holdersNote, { count: role.grants })}
              </p>
            ) : null}
          </CardContent>
        </Card>
        <form.AppField name="permissions" validators={{ onDynamic: required }}>
          {() => <PermissionPicker permissions={permissions} total={permissions.length} />}
        </form.AppField>
      </FormPage>
    </>
  )
}
