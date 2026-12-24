import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listRolesOptions, listUsersInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import { inviteUser } from '@/api/generated/sdk.gen'
import type { AdminUser } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { AdminList, RowMenu, type AdminListTab, type RowAction } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, email as emailAddress, formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useSession } from '@/features/auth/session'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import {
  displayName,
  isEnding,
  USER_STATUSES,
  userActionLabel,
  userActionsFor,
  type UserAction,
  type UserStatus,
} from './user-action-rules'
import { UserActionDialog, UserStatusBadge } from './user-actions'
import { useUserCounts, type UserCounts } from './user-counts'
import { um, umv } from './users-messages'
import { Initials } from '@/components/ui/initials'

type Tab = 'all' | UserStatus

const countKey: Record<UserStatus, keyof UserCounts> = {
  ACTIVE: 'active',
  INVITED: 'invited',
  LOCKED: 'locked',
  DEACTIVATED: 'deactivated',
}

/**
 * `/admin/users` (redesign E07 T4, design §4.2, board Users): status tabs with their counts, a search that asks the
 * server as one types, a row menu per person with the account actions, and Invite in a dialog.
 */
export function UsersPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const session = useSession()
  const me = session.data?.user?.id
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [mfa, setMfa] = useState<'' | 'on' | 'off'>('')
  const roles = useQuery(listRolesOptions())
  // The list is long (Rules §9): the words and the filters go to the server.
  const q = search.trim()
  const counts = useUserCounts()
  const [inviting, setInviting] = useState(false)
  const [pending, setPending] = useState<{ id: string; action: UserAction }>()
  const list = useShowMore(
    (limit) =>
      listUsersInfiniteOptions({
        query: {
          ...(q ? { q } : {}),
          ...(tab === 'all' ? {} : { status: tab }),
          ...(role ? { role } : {}),
          ...(mfa ? { mfa: mfa === 'on' } : {}),
          limit,
        },
      }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  // The dialog acts on the row as the list has it now, so a retry after a reload sends the account's new version.
  const pendingUser = pending ? list.table.rows.find((u) => u.id === pending.id) : undefined

  const tabs: AdminListTab[] = [
    {
      value: 'all',
      label: intl.formatMessage(um.all),
      count: counts ? USER_STATUSES.reduce((sum, s) => sum + counts[countKey[s]], 0) : undefined,
    },
    ...USER_STATUSES.map((s) => ({
      value: s,
      label: intl.formatMessage(um[s]),
      count: counts?.[countKey[s]],
    })),
  ]

  const rowActions = (user: AdminUser): RowAction[] => {
    const self = user.id === me
    const open: RowAction = {
      label: intl.formatMessage(um.open),
      ...(self ? { hint: intl.formatMessage(um.selfNote) } : {}),
      onSelect: () => void navigate({ to: '/admin/users/$userId', params: { userId: user.id } }),
    }
    return [
      open,
      ...userActionsFor(user, self).map((action) => ({
        label: userActionLabel(intl, action),
        destructive: isEnding(action),
        onSelect: () => {
          setPending({ id: user.id, action })
        },
      })),
    ]
  }

  const columns: DataTableColumn<AdminUser>[] = [
    {
      id: 'user',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(um.colUser),
      cell: ({ row }) => {
        const user = row.original
        return (
          <span className="flex min-w-0 items-center gap-3">
            <Initials name={user.displayName} size="md" className="max-sm:hidden" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 font-medium">
                <Link
                  to="/admin/users/$userId"
                  params={{ userId: user.id }}
                  className="underline-offset-4 hover:underline"
                >
                  {displayName(intl, user, user.id === me)}
                </Link>
                {user.tenantAdmin ? <Badge tone="muted">{intl.formatMessage(um.admin)}</Badge> : null}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
          </span>
        )
      },
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(um.colStatus),
      cell: ({ row }) => <UserStatusBadge status={row.original.status} />,
    },
    {
      id: 'mfa',
      phoneLabel: true,
      header: intl.formatMessage(um.colMfa),
      cell: ({ row }) =>
        row.original.mfaEnrolled ? (
          intl.formatMessage(um.mfaOn)
        ) : (
          <span className="text-status-warn-fg">{intl.formatMessage(um.mfaOff)}</span>
        ),
    },
    {
      id: 'lastLoginAt',
      phoneLabel: true,
      header: intl.formatMessage(um.colLastSignIn),
      cell: ({ row }) =>
        row.original.lastLoginAt
          ? intl.formatDate(row.original.lastLoginAt, { dateStyle: 'medium', timeStyle: 'short' })
          : intl.formatMessage(um.never),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(um.colActions)}</span>,
      cell: ({ row }) => <RowMenu name={row.original.displayName} actions={rowActions(row.original)} />,
    },
  ]

  return (
    <section aria-labelledby="users-title">
      <PageHeader
        title={<span id="users-title">{intl.formatMessage(um.title)}</span>}
        description={intl.formatMessage(um.lead)}
        actions={
          <Button
            onClick={() => {
              setInviting(true)
            }}
          >
            <UserPlus aria-hidden="true" />
            {intl.formatMessage(um.invite)}
          </Button>
        }
      />
      <AdminList
        tabs={{
          label: intl.formatMessage(um.tabs),
          items: tabs,
          value: tab,
          onValueChange: (value) => {
            setTab(value as Tab)
          },
        }}
        filter={{
          label: intl.formatMessage(um.search),
          placeholder: intl.formatMessage(um.searchPlaceholder),
          value: search,
          onValueChange: setSearch,
        }}
        filters={[
          {
            id: 'role',
            label: intl.formatMessage(um.filterRole),
            kind: 'one',
            options: (roles.data ?? []).map((r) => ({ value: r.id, label: r.name })),
            value: role ? [role] : [],
            onChange: (chosen) => {
              setRole(chosen.at(-1) ?? '')
            },
          },
          {
            id: 'mfa',
            label: intl.formatMessage(um.colMfa),
            kind: 'one',
            options: [
              { value: 'on', label: intl.formatMessage(um.mfaOn) },
              { value: 'off', label: intl.formatMessage(um.mfaOff) },
            ],
            value: mfa ? [mfa] : [],
            onChange: (chosen) => {
              setMfa((chosen.at(-1) ?? '') as typeof mfa)
            },
          },
        ]}
        results={list.query.data?.pages[0]?.total ?? undefined}
        empty={{
          title: intl.formatMessage(um.emptyTitle),
          description: intl.formatMessage(um.emptyLead),
          action: (
            <Button
              onClick={() => {
                setInviting(true)
              }}
            >
              {intl.formatMessage(um.invite)}
            </Button>
          ),
        }}
        noMatch={{ title: intl.formatMessage(um.noMatch), description: intl.formatMessage(um.noMatchHint) }}
        caption={intl.formatMessage(um.caption)}
        columns={columns}
        getRowId={(u) => u.id}
        {...list.table}
      />
      {pending && pendingUser ? (
        <UserActionDialog
          user={pendingUser}
          action={pending.action}
          onClose={() => {
            setPending(undefined)
          }}
        />
      ) : null}
      {inviting ? (
        <InviteDialog
          onClose={() => {
            setInviting(false)
          }}
        />
      ) : null}
    </section>
  )
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { email: '', displayName: '', tenantAdmin: false } })
  // One key per invitation: a double click or a retry after a lost response creates the user once.
  const [key] = useState(() => newIdempotencyKey())

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(um.inviteTitle)}
      description={intl.formatMessage(um.inviteLead)}
      submitLabel={intl.formatMessage(um.send)}
      cancelLabel={intl.formatMessage(um.cancel)}
      problemMessage={(err) =>
        problemType(err) === PROBLEM.stepUpRequired
          ? {}
          : isProblem(err) && err.errors?.some((f) => f.field === 'email')
            ? { fields: { email: intl.formatMessage(formMessages.taken) } }
            : intl.formatMessage(um.failed)
      }
      onSubmit={async (value) => {
        const email = value.email.trim()
        await withStepUp(() =>
          inviteUser({
            body: { email, displayName: value.displayName.trim(), tenantAdmin: value.tenantAdmin },
            headers: { 'Idempotency-Key': key },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(umv.sent, { email }))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
        {(field) => <field.TextField label={intl.formatMessage(um.email)} required type="email" autoComplete="off" />}
      </form.AppField>
      <form.AppField name="displayName" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(um.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="tenantAdmin">
        {(field) => (
          <field.CheckboxField label={intl.formatMessage(um.makeAdmin)} hint={intl.formatMessage(um.makeAdminHint)} />
        )}
      </form.AppField>
    </FormDialog>
  )
}
