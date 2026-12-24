import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getPlatformTenantOptions,
  getPlatformTenantQueryKey,
  listPlatformTenantsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { invitePlatformTenantFirstAdmin } from '@/api/generated/sdk.gen'
import type { PlatformTenant } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { BackLink } from '@/components/page/BackLink'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState, NotFoundState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { all, defaultRefusal, email as emailAddress, required, useAppForm } from '@/components/ui/form'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { usePhone } from '@/lib/use-media-query'
import { pm } from './platform-messages'
import { RenameDialog, ResumeDialog, SuspendDialog, type TenantDialog } from './TenantDialogs'
import { AdminPresence, TenantStatusBadge } from './TenantsPage'
import { hostOf, tm, tmr, tmv } from './tenants-messages'

/**
 * `/platform/tenants/$tenantId` (redesign E08 T3, design §4.4, board `OpTenant`): one organisation's registry entry.
 * Rename, then Suspend or Resume, each in its dialog (the "⋯" sheet on phones); the address with Copy; the invitation
 * while there is no administrator; and the note that this is the registry entry only. An unknown id is not found.
 */
export function TenantPage({ tenantId }: { tenantId: string }) {
  const intl = useIntl()
  const tenant = useQuery(getPlatformTenantOptions({ path: { id: tenantId } }))
  const status = isProblem(tenant.error) ? tenant.error.status : undefined
  if (tenant.isError && (status === 404 || status === 400)) {
    return <NotFoundState home={{ to: '/platform', label: intl.formatMessage(tm.notFoundHome) }} />
  }
  return (
    <section aria-labelledby="tenant-title" className="flex flex-col">
      <BackLink to="/platform" className="self-start">
        {intl.formatMessage(pm.back)}
      </BackLink>
      {tenant.isPending ? (
        <LoadingState rows={3} />
      ) : tenant.isError ? (
        <ErrorState error={tenant.error} onRetry={() => void tenant.refetch()} />
      ) : (
        <TenantDetail tenant={tenant.data} />
      )}
    </section>
  )
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3 not-first:border-t sm:flex-row lg:nth-2:border-t-0 sm:items-center sm:gap-6">
      <dt className="text-sm text-muted-foreground sm:w-40 sm:shrink-0">{term}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-2 text-sm">{children}</dd>
    </div>
  )
}

function TenantDetail({ tenant }: { tenant: PlatformTenant }) {
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  // Not keyed by the version: a dialog that says "Someone changed this meanwhile" stays open over the reloaded page.
  const [dialog, setDialog] = useState<TenantDialog>()
  // Once the invitation was refused because an administrator exists, the section stays with its "Not done".
  const [keepInvite, setKeepInvite] = useState(false)
  const path = { id: tenant.id }
  const address = tenant.address ?? tenant.slug
  const suspended = tenant.status === 'SUSPENDED'
  const dateTime = (iso: string) => intl.formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' })

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getPlatformTenantQueryKey({ path }) }),
      queryClient.invalidateQueries({ queryKey: listPlatformTenantsQueryKey() }),
    ])
  }
  const close = () => {
    setDialog(undefined)
  }

  const statusAction: TenantDialog = suspended ? 'resume' : 'suspend'
  const actions = phone ? (
    <ResponsiveMenu label={intl.formatMessage(tmv.actions, { name: tenant.name })} size="icon" outline>
      <ResponsiveMenuItem
        onSelect={() => {
          setDialog('rename')
        }}
      >
        {intl.formatMessage(tm.rename)}
      </ResponsiveMenuItem>
      {suspended ? null : <ResponsiveMenuSeparator />}
      <ResponsiveMenuItem
        destructive={!suspended}
        onSelect={() => {
          setDialog(statusAction)
        }}
      >
        {intl.formatMessage(suspended ? tm.resume : tm.suspend)}
      </ResponsiveMenuItem>
    </ResponsiveMenu>
  ) : (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setDialog('rename')
        }}
      >
        {intl.formatMessage(tm.rename)}
      </Button>
      {suspended ? (
        <Button
          onClick={() => {
            setDialog('resume')
          }}
        >
          {intl.formatMessage(tm.resume)}
        </Button>
      ) : (
        <Button
          variant="outline"
          className="text-status-danger-fg hover:text-status-danger-fg"
          onClick={() => {
            setDialog('suspend')
          }}
        >
          {intl.formatMessage(tm.suspend)}
        </Button>
      )}
    </>
  )

  return (
    <>
      <PageHeader
        title={<span id="tenant-title">{tenant.name}</span>}
        status={<TenantStatusBadge status={tenant.status} />}
        actions={actions}
        className="items-center"
      />
      <div className="flex flex-col gap-6">
        {suspended && tenant.statusChangedAt ? (
          <p className="rounded-lg border border-status-warn-border bg-status-warn-bg px-4 py-3 text-sm text-status-warn-fg">
            {intl.formatMessage(tmv.suspendedSince, { date: dateTime(tenant.statusChangedAt) })}
          </p>
        ) : null}

        <dl className="grid gap-x-10 rounded-lg border bg-card px-5 lg:grid-cols-2">
          <Fact term={intl.formatMessage(tm.address)}>
            <span dir="ltr" className="font-mono text-meta break-all">
              {hostOf(address)}
            </span>
            <CopyButton
              value={address}
              label={intl.formatMessage(tm.copyAddress)}
              copied={intl.formatMessage(tm.copied)}
              failed={intl.formatMessage(tm.copyFailed)}
              variant="outline"
            />
          </Fact>
          <Fact term={intl.formatMessage(tm.admin)}>
            <AdminPresence hasAdmin={tenant.hasAdmin} />
          </Fact>
          <Fact term={intl.formatMessage(tm.createdAt)}>{dateTime(tenant.createdAt)}</Fact>
          <Fact term={intl.formatMessage(tm.statusChangedAt)}>
            {tenant.statusChangedAt ? dateTime(tenant.statusChangedAt) : intl.formatMessage(tm.never)}
          </Fact>
        </dl>

        {tenant.hasAdmin && !keepInvite ? null : (
          <FirstAdminForm
            tenant={tenant}
            onDone={refresh}
            onHasAdmin={() => {
              setKeepInvite(true)
            }}
          />
        )}

        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(tmr.registryNote, {
            link: (chunks: ReactNode[]) => (
              <Link to="/platform/audit" className="text-primary underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>

      {dialog === 'rename' ? <RenameDialog tenant={tenant} onChanged={refresh} onClose={close} /> : null}
      {dialog === 'suspend' ? <SuspendDialog tenant={tenant} onChanged={refresh} onClose={close} /> : null}
      {dialog === 'resume' ? <ResumeDialog tenant={tenant} onChanged={refresh} onClose={close} /> : null}
    </>
  )
}

/**
 * "Invite the first administrator", only while the organisation has none (an ACTIVE or LOCKED one counts, decision 2).
 * A new invitation replaces the one sent before (T2, decision 3). Send invitation asks for step-up.
 */
function FirstAdminForm({
  tenant,
  onDone,
  onHasAdmin,
}: {
  tenant: PlatformTenant
  onDone: () => Promise<void>
  onHasAdmin: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { displayName: '', email: '' } })
  return (
    <section aria-labelledby="invite-title" className="flex flex-col gap-3 rounded-lg border bg-card p-5">
      <h2 id="invite-title" className="text-base font-semibold">
        {intl.formatMessage(tm.inviteTitle)}
      </h2>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(tm.inviteLead)}</p>
      <FormPage
        form={form}
        className="flex flex-col gap-4"
        submitLabel={intl.formatMessage(tm.invite)}
        discard={false}
        problemMessage={(err) => {
          if (problemType(err) === PROBLEM.stepUpRequired) return {}
          if (isProblem(err) && err.status === 409) {
            onHasAdmin()
            void onDone()
            return intl.formatMessage(tm.hasAdmin)
          }
          return defaultRefusal(intl, err)
        }}
        onSubmit={async (value) => {
          await withStepUp(() =>
            invitePlatformTenantFirstAdmin({
              path: { id: tenant.id },
              body: { email: value.email.trim(), displayName: value.displayName.trim() },
              throwOnError: true,
            }),
          )
          toast.show(intl.formatMessage(tm.invited))
          await onDone()
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <form.AppField name="displayName" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label={intl.formatMessage(tm.adminName)} required autoComplete="off" />}
          </form.AppField>
          <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
            {(field) => (
              <field.TextField label={intl.formatMessage(tm.adminEmail)} required type="email" autoComplete="off" />
            )}
          </form.AppField>
        </div>
      </FormPage>
    </section>
  )
}
