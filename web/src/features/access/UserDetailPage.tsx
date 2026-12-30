import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MailQuestion, Plus } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getUserAccessOptions,
  getUserOptions,
  listClassificationLevelsOptions,
  listOrgUnitsOptions,
  listPermissionsOptions,
  listRolesOptions,
  listUserAssignmentsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { cancelEmailChange, grantRole, revokeGrant, setClearance } from '@/api/generated/sdk.gen'
import type { AdminUser, Grant, OrgUserPosition } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { EmptyLine, LoadingState, pageStateFor } from '@/components/page/States'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import {
  displayName,
  isEnding,
  userActionLabel,
  userActionsFor,
  type UserAction,
} from '@/features/admin/user-action-rules'
import { ConfirmDetail, UserActionDialog, UserStatusBadge } from '@/features/admin/user-actions'
import { um } from '@/features/admin/users-messages'
import { useSession } from '@/features/auth/session'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { cn } from '@/lib/utils'
import { holds, PERMISSION, useMyAccess } from './access'
import { UserAppDevices } from './UserAppDevices'
import { accessRefusal, am, amv, catalogueLabel } from './access-messages'
import { PageTitle } from '@/components/page/PageHeader'
import { Initials } from '@/components/ui/initials'

/** Rarely there, and with the meetings' times: it loads when it is. */
const LeftMeetings = lazy(() => import('./LeftMeetings'))

/** Header buttons at most (design §4.2): with more actions, the first stays a button and the rest go in ⋯. */
const MAX_BUTTONS = 2

/**
 * `/admin/users/$userId` (redesign E07 T4, design §4.2, board UserDetail): the person's account with its actions in the
 * header, the facts (two-step sign-in, last sign-in, clearance), positions, and roles given with their Where. Each part
 * shows only to those who may change it (Rules §9 "Who sees what"); the server checks every change regardless.
 */
export function UserDetailPage({ userId }: { userId: string }) {
  const intl = useIntl()
  const session = useSession()
  const myAccess = useMyAccess()
  const canGrant = holds(myAccess.data, PERMISSION.rolesManage)
  const canClear = holds(myAccess.data, PERMISSION.classificationsManage)
  const user = useQuery(getUserOptions({ path: { id: userId } }))
  const assignments = useQuery(listUserAssignmentsOptions({ path: { id: userId } }))
  // Grants and clearance are read with `authz.roles.manage`; without it the page leaves them out.
  const access = useQuery({ ...getUserAccessOptions({ path: { id: userId } }), enabled: canGrant })
  const units = useQuery({ ...listOrgUnitsOptions(), enabled: canGrant })
  const [action, setAction] = useState<UserAction>()
  const [dialog, setDialog] = useState<'grant' | 'clearance' | 'withdraw'>()
  const [revoking, setRevoking] = useState<Grant>()
  if (user.isPending) return <LoadingState />
  if (user.isError) {
    // Not there and not the viewer's to see read the same (E10 T2, the page states).
    return pageStateFor(user.error, {
      onRetry: () => void user.refetch(),
      missing: {
        title: intl.formatMessage(am.userNotFound),
        actions: <Button render={<Link to="/admin/users" />}>{intl.formatMessage(am.goToUsers)}</Button>,
      },
    })
  }
  const person = user.data
  const self = session.data?.user?.id === person.id
  const unitName = (id?: string | null) =>
    id ? (units.data?.find((u) => u.id === id)?.name ?? id) : intl.formatMessage(am.wholeOrganisation)
  const roleName = (g: Grant) => (g.builtIn ? catalogueLabel(intl, g.builtIn, g.roleName) : g.roleName)

  const positionColumns: DataTableColumn<OrgUserPosition>[] = [
    {
      id: 'position',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(am.colPosition),
      cell: ({ row }) => (
        <span>
          <Link
            to="/org/positions/$positionId"
            params={{ positionId: row.original.position.id }}
            className="font-medium underline-offset-4 hover:underline"
          >
            {row.original.position.title}
          </Link>
          <span className="block text-xs text-muted-foreground">{row.original.unitName}</span>
        </span>
      ),
    },
    {
      id: 'from',
      phoneLabel: true,
      header: intl.formatMessage(am.colFrom),
      cell: ({ row }) => intl.formatDate(row.original.validFrom, { dateStyle: 'medium' }),
    },
    {
      id: 'until',
      phoneLabel: true,
      header: intl.formatMessage(am.colUntil),
      cell: ({ row }) =>
        row.original.validTo
          ? intl.formatDate(row.original.validTo, { dateStyle: 'medium' })
          : intl.formatMessage(am.ongoing),
    },
  ]
  const grantColumns: DataTableColumn<Grant>[] = [
    {
      id: 'role',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(am.colRole),
      cell: ({ row }) => (
        <span>
          <span className="font-medium">{roleName(row.original)}</span>
          <span className="block text-xs text-muted-foreground">
            {intl.formatMessage(row.original.builtIn ? am.kindBuiltIn : am.kindCustom)}
          </span>
        </span>
      ),
    },
    { id: 'scope', header: intl.formatMessage(am.colScope), cell: ({ row }) => unitName(row.original.scopeUnitId) },
    {
      id: 'granted',
      phoneLabel: true,
      header: intl.formatMessage(am.colGranted),
      cell: ({ row }) => intl.formatDate(row.original.grantedAt, { dateStyle: 'medium' }),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(am.colActions)}</span>,
      // The row's one action (owner feedback 2026-12-19): an outline button at the row's end.
      cell: ({ row }) => (
        <RowActions>
          <Button
            variant="outline"
            size="sm"
            aria-label={intl.formatMessage(amv.revokeFor, { role: roleName(row.original) })}
            onClick={() => {
              setRevoking(row.original)
            }}
          >
            {intl.formatMessage(am.revoke)}
          </Button>
        </RowActions>
      ),
    },
  ]

  const actions = userActionsFor(person, self)
  const waiting = person.pendingEmail
  const buttons = actions.length > MAX_BUTTONS ? actions.slice(0, 1) : actions
  const more = actions.slice(buttons.length)
  const clearance = access.data?.clearance

  return (
    <section aria-labelledby="user-title">
      <div className="mb-5 flex flex-wrap items-start gap-4">
        <Initials name={person.displayName} size="lg" />
        <div className="min-w-0 flex-[1_1_16rem]">
          <div className="flex flex-wrap items-center gap-2">
            <PageTitle id="user-title">{displayName(intl, person, self)}</PageTitle>
            <UserStatusBadge status={person.status} />
            {person.tenantAdmin ? <Badge tone="muted">{intl.formatMessage(um.admin)}</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[person.email, intl.formatMessage(am.userLead)].join(' · ')}
          </p>
        </div>
        {actions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {buttons.map((a) => (
              <Button
                key={a}
                variant="outline"
                className={cn(isEnding(a) && 'text-status-danger-fg hover:text-status-danger-fg')}
                onClick={() => {
                  setAction(a)
                }}
              >
                {userActionLabel(intl, a)}
              </Button>
            ))}
            {more.length > 0 ? (
              <ResponsiveMenu label={intl.formatMessage(um.more)} size="icon" outline>
                {more.flatMap((a, i) => [
                  ...(isEnding(a) && i > 0 ? [<ResponsiveMenuSeparator key={`${a}-separator`} />] : []),
                  <ResponsiveMenuItem
                    key={a}
                    destructive={isEnding(a)}
                    onSelect={() => {
                      setAction(a)
                    }}
                  >
                    {userActionLabel(intl, a)}
                  </ResponsiveMenuItem>,
                ])}
              </ResponsiveMenu>
            ) : null}
          </div>
        ) : null}
      </div>

      {waiting ? (
        <Alert role={undefined} className="mb-4">
          <MailQuestion aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(amv.emailWaiting, { email: waiting })}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="min-w-0 flex-1 basis-60">
              {intl.formatMessage(amv.emailWaitingLead, { email: person.email })}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDialog('withdraw')
              }}
            >
              {intl.formatMessage(am.withdrawEmail)}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <AccountFacts
        user={person}
        clearance={clearance?.name}
        onChangeClearance={
          canClear && clearance
            ? () => {
                setDialog('clearance')
              }
            : undefined
        }
      />

      <section aria-labelledby="user-positions" className="mt-6">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h2 id="user-positions" className="text-base font-semibold">
            {intl.formatMessage(am.positions)}
          </h2>
          <Link to="/org" className="ms-auto text-sm underline-offset-4 hover:underline">
            {intl.formatMessage(am.openInOrganisation)}
          </Link>
        </div>
        <DataTable
          caption={intl.formatMessage(am.positionsCaption)}
          columns={positionColumns}
          rows={assignments.data?.filter((a) => a.status === 'ACTIVE') ?? []}
          getRowId={(a) => a.id}
          state={assignments.isPending ? 'loading' : assignments.isError ? 'error' : 'ready'}
          error={{ error: assignments.error, onRetry: () => void assignments.refetch() }}
          empty={<EmptyLine bordered>{intl.formatMessage(am.noPositions)}</EmptyLine>}
        />
      </section>

      {canGrant ? (
        <section aria-labelledby="user-roles" className="mt-6">
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <h2 id="user-roles" className="text-base font-semibold">
              {intl.formatMessage(am.roles)}
            </h2>
            <Button
              className="ms-auto"
              onClick={() => {
                setDialog('grant')
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(am.grant)}
            </Button>
          </div>
          <DataTable
            caption={intl.formatMessage(am.rolesCaption)}
            columns={grantColumns}
            rows={access.data?.grants ?? []}
            getRowId={(g) => g.id}
            state={access.isPending ? 'loading' : access.isError ? 'error' : 'ready'}
            error={{ error: access.error, onRetry: () => void access.refetch() }}
            empty={<EmptyLine bordered>{intl.formatMessage(am.noRoles)}</EmptyLine>}
            note={intl.formatMessage(am.userRolesNote)}
          />
        </section>
      ) : null}

      {holds(myAccess.data, PERMISSION.usersManage) ? <UserAppDevices userId={person.id} /> : null}

      {holds(myAccess.data, PERMISSION.forumsManage) ? (
        <Suspense fallback={null}>
          <LeftMeetings userId={person.id} name={person.displayName} />
        </Suspense>
      ) : null}

      {action ? (
        <UserActionDialog
          user={person}
          action={action}
          onClose={() => {
            setAction(undefined)
          }}
        />
      ) : null}
      {dialog === 'withdraw' && waiting ? (
        <WithdrawEmailDialog
          user={person}
          email={waiting}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'grant' ? (
        <GrantDialog
          userId={userId}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'clearance' && clearance ? (
        <ClearanceDialog
          userId={userId}
          current={clearance.id}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {revoking ? (
        <RevokeDialog
          grant={revoking}
          role={roleName(revoking)}
          where={unitName(revoking.scopeUnitId)}
          onClose={() => {
            setRevoking(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** Two-step sign-in, last sign-in and clearance, side by side under the header (stacked on phones). */
function AccountFacts({
  user,
  clearance,
  onChangeClearance,
}: {
  user: AdminUser
  clearance: string | undefined
  onChangeClearance: (() => void) | undefined
}) {
  const intl = useIntl()
  const mfaSub = user.mfaEnrolled ? am.mfaApp : user.status === 'INVITED' ? am.mfaAtFirstSignIn : am.mfaNotSetUp
  const fact = 'flex min-w-0 flex-col gap-1 px-4 py-3'
  return (
    <dl className="grid rounded-lg border sm:grid-cols-3 max-sm:divide-y sm:divide-x sm:rtl:divide-x-reverse">
      <div className={fact}>
        <dt className="text-xs text-muted-foreground">{intl.formatMessage(am.twoStep)}</dt>
        <dd className="text-sm">
          <span className={cn('font-medium', !user.mfaEnrolled && 'text-status-warn-fg')}>
            {intl.formatMessage(user.mfaEnrolled ? um.mfaOn : um.mfaOff)}
          </span>
          <span className="text-muted-foreground">{['', intl.formatMessage(mfaSub)].join(' · ')}</span>
        </dd>
      </div>
      <div className={fact}>
        <dt className="text-xs text-muted-foreground">{intl.formatMessage(am.lastSignIn)}</dt>
        <dd className="text-sm font-medium">
          {user.lastLoginAt
            ? intl.formatDate(user.lastLoginAt, { dateStyle: 'medium', timeStyle: 'short' })
            : intl.formatMessage(um.never)}
        </dd>
      </div>
      {clearance ? (
        <div className={fact}>
          <dt className="text-xs text-muted-foreground">{intl.formatMessage(am.clearance)}</dt>
          <dd className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {clearance}
            {onChangeClearance ? (
              <Button
                variant="outline"
                size="sm"
                aria-label={intl.formatMessage(am.changeClearance)}
                onClick={onChangeClearance}
              >
                {intl.formatMessage(am.change)}
              </Button>
            ) : null}
          </dd>
        </div>
      ) : null}
    </dl>
  )
}

/** The new address stops waiting: its link no longer works and the address in use stays. */
function WithdrawEmailDialog({ user, email, onClose }: { user: AdminUser; email: string; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(am.withdrawEmailTitle)}
      description={intl.formatMessage(am.withdrawEmailLead)}
      submitLabel={intl.formatMessage(am.withdrawEmail)}
      cancelLabel={intl.formatMessage(am.keep)}
      problemMessage={(error) => {
        if (isProblem(error)) void queryClient.invalidateQueries()
        return accessRefusal(intl, error)
      }}
      onSubmit={async () => {
        await withStepUp(() =>
          cancelEmailChange({
            path: { id: user.id },
            headers: { 'If-Match': `"${String(user.version)}"` },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(am.saved))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <ConfirmDetail title={email} detail={user.displayName} />
    </FormDialog>
  )
}

function GrantDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const roles = useQuery(listRolesOptions())
  const units = useQuery(listOrgUnitsOptions())
  const permissions = useQuery(listPermissionsOptions())
  const form = useAppForm({ defaultValues: { roleId: '', scope: '' } })
  const roleId = useSelector(form.store, (s) => s.values.roleId)
  const role = roles.data?.find((r) => r.id === roleId)
  const scopableKeys = new Set((permissions.data ?? []).filter((p) => p.scopable).map((p) => p.key))
  const scopable = role?.permissions.some((p) => scopableKeys.has(p)) ?? false
  // Everyone holds the User role already (the server says IMPLICIT); it is not offered.
  const choices = (roles.data ?? []).filter((r) => r.builtIn !== 'user')
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.grantTitle)}
      description={intl.formatMessage(am.grantLead)}
      submitLabel={intl.formatMessage(am.grant)}
      saved={intl.formatMessage(am.saved)}
      problemMessage={(error) => accessRefusal(intl, error)}
      onSubmit={async (value) => {
        await withStepUp(() =>
          grantRole({
            path: { id: userId },
            body: { roleId: value.roleId, ...(scopable && value.scope ? { scopeUnitId: value.scope } : {}) },
            throwOnError: true,
          }),
        )
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <form.AppField name="roleId" validators={{ onDynamic: required }}>
        {(field) => (
          // The organisation's roles, a growing list: a Combobox (redesign E02 T6b, design §5).
          <field.ComboboxField
            label={intl.formatMessage(am.role)}
            required
            options={choices.map((r) => ({
              value: r.id,
              label: r.builtIn ? catalogueLabel(intl, r.builtIn, r.name) : r.name,
            }))}
            searchLabel={intl.formatMessage(am.searchRoles)}
            emptyText={intl.formatMessage(am.noRolesFound)}
          />
        )}
      </form.AppField>
      <form.AppField name="scope">
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(am.scope)}
            hint={intl.formatMessage(role && !scopable ? am.wholeOrganisationOnly : am.scopeHint)}
            disabled={!scopable}
            options={[
              { value: '', label: intl.formatMessage(am.wholeOrganisation) },
              ...(units.data ?? []).map((u) => ({ value: u.id, label: u.name })),
            ]}
            searchLabel={intl.formatMessage(am.searchUnits)}
            emptyText={intl.formatMessage(am.noUnitsFound)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Revoke one grant, named with its unit and date (design §4.2); a refusal stays in the dialog. */
function RevokeDialog({
  grant,
  role,
  where,
  onClose,
}: {
  grant: Grant
  role: string
  where: string
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(am.revokeTitle)}
      description={intl.formatMessage(am.revokeLead)}
      submitLabel={intl.formatMessage(am.revoke)}
      cancelLabel={intl.formatMessage(am.keep)}
      destructive
      problemMessage={(error) => accessRefusal(intl, error)}
      onSubmit={async () => {
        await withStepUp(() => revokeGrant({ path: { id: grant.id }, throwOnError: true }))
        toast.show(intl.formatMessage(am.saved))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <ConfirmDetail
        title={role}
        detail={intl.formatMessage(amv.givenOn, {
          where,
          date: intl.formatDate(grant.grantedAt, { dateStyle: 'medium' }),
        })}
      />
    </FormDialog>
  )
}

/** The clearance as a choice among the levels, each with what it is for; the current one is marked. */
function ClearanceDialog({ userId, current, onClose }: { userId: string; current: string; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const levels = useQuery(listClassificationLevelsOptions())
  const form = useAppForm({ defaultValues: { levelId: current } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.changeClearance)}
      description={intl.formatMessage(am.clearanceLead)}
      submitLabel={intl.formatMessage(am.saveClearance)}
      saved={intl.formatMessage(am.saved)}
      problemMessage={(error) => accessRefusal(intl, error)}
      onSubmit={async (value) => {
        if (value.levelId !== current) {
          await withStepUp(() =>
            setClearance({ path: { id: userId }, body: { levelId: value.levelId }, throwOnError: true }),
          )
          await queryClient.invalidateQueries()
        }
      }}
      onClose={onClose}
    >
      {/* Always a level chosen (the current one to start with), so neither `required` nor "(optional)". */}
      <form.AppField name="levelId">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(am.clearance)}
            look="boxed"
            options={(levels.data ?? []).map((l) => ({
              value: l.id,
              label: (
                <span className="flex flex-wrap items-center gap-2">
                  {l.name}
                  {l.id === current ? <Badge tone="muted">{intl.formatMessage(am.current)}</Badge> : null}
                </span>
              ),
              ...(l.description ? { detail: l.description } : {}),
            }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
