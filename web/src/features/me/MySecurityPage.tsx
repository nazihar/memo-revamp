import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import {
  getAppConnectCodeOptions,
  getMeQueryKey,
  listMyAppDevicesOptions,
  listMySessionsOptions,
  listMySessionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  regenerateMyRecoveryCodes,
  removeMyAppDevice,
  revokeMySession,
  startMfaEnrolment,
} from '@/api/generated/sdk.gen'
import type { MfaEnrolment, MySession } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AppDevicesTable } from '@/features/app-devices/AppDevicesTable'
import { dm } from '@/features/app-devices/messages'
import { RecoveryCodesStep } from '@/features/auth/EnrolMfaPage'
import { useMe } from '@/features/auth/session'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { SignatureSection } from '@/features/autograph/SignatureSection'
import { shortWhen } from '@/features/inbox/when'
import { ChangePasswordDialog } from './ChangePasswordDialog'
import { deviceLabel } from './device-label'
import { lastActiveWhen } from './last-active'
import { NewAuthenticatorDialog } from './NewAuthenticatorDialog'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { RowActions } from '@/components/page/RowActions'
import { EmptyLine, ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AlertDialog, Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-context'
import { usePhone } from '@/lib/use-media-query'
import { useConfirm } from '@/components/ui/confirm'

const m = defineMessages<{
  title: NoMessageValues
  lead: NoMessageValues
  password: NoMessageValues
  passwordLead: NoMessageValues
  change: NoMessageValues
  failed: NoMessageValues
  mfa: NoMessageValues
  mfaOn: NoMessageValues
  mfaOff: NoMessageValues
  newCodes: NoMessageValues
  newCodesTitle: NoMessageValues
  newCodesText: NoMessageValues
  newCodesConfirm: NoMessageValues
  newDevice: NoMessageValues
  codesTitle: NoMessageValues
  codesLead: NoMessageValues
  codesClose: NoMessageValues
  sessions: NoMessageValues
  sessionsLead: NoMessageValues
  noSessions: NoMessageValues
  device: NoMessageValues
  address: NoMessageValues
  signedIn: NoMessageValues
  lastActive: NoMessageValues
  actions: NoMessageValues
  thisDevice: NoMessageValues
  unknownDevice: NoMessageValues
  on: { browser: string; os: string }
  signOut: NoMessageValues
  signedOut: NoMessageValues
  alreadyOut: NoMessageValues
  notRecorded: NoMessageValues
  phoneLine: { when: string }
  confirmTitle: { device: string }
  confirmLead: NoMessageValues
  cancel: NoMessageValues
}>({
  title: { id: 'security.title', defaultMessage: 'My security' },
  newCodesTitle: { id: 'security.mfa.newCodes.title', defaultMessage: 'Make new recovery codes?' },
  newCodesText: {
    id: 'security.mfa.newCodes.text',
    defaultMessage:
      'Your present recovery codes stop working at once, including any you wrote down or saved. Keep the new ones somewhere safe.',
  },
  newCodesConfirm: { id: 'security.mfa.newCodes.confirm', defaultMessage: 'Make new codes' },
  lead: { id: 'security.lead', defaultMessage: 'How you sign in, and where you are signed in.' },
  password: { id: 'security.password', defaultMessage: 'Password' },
  passwordLead: { id: 'security.password.lead', defaultMessage: 'Changing it signs you out on every other device.' },
  change: { id: 'security.password.change', defaultMessage: 'Change password' },
  failed: { id: 'security.failed', defaultMessage: 'That did not work. Try again.' },
  mfa: { id: 'security.mfa', defaultMessage: 'Two-step sign-in' },
  mfaOn: {
    id: 'security.mfa.on',
    defaultMessage: 'On: you confirm each sign-in with a code from your authenticator app.',
  },
  mfaOff: { id: 'security.mfa.off', defaultMessage: 'Off: your organisation does not require it for your account.' },
  newCodes: { id: 'security.mfa.newCodes', defaultMessage: 'New recovery codes' },
  newDevice: { id: 'security.mfa.newDevice', defaultMessage: 'Set up a new authenticator' },
  codesTitle: { id: 'security.codes.title', defaultMessage: 'Your new recovery codes' },
  codesLead: {
    id: 'security.codes.lead',
    defaultMessage: 'Your previous codes no longer work. Store these somewhere safe; they are shown only now.',
  },
  codesClose: { id: 'security.codes.close', defaultMessage: 'Done' },
  sessions: { id: 'security.sessions', defaultMessage: 'Signed-in devices' },
  sessionsLead: { id: 'security.sessions.lead', defaultMessage: 'Sign out any device you do not recognise.' },
  noSessions: { id: 'security.sessions.none', defaultMessage: 'No devices signed in.' },
  device: { id: 'security.sessions.device', defaultMessage: 'Device' },
  address: { id: 'security.sessions.address', defaultMessage: 'Address' },
  signedIn: { id: 'security.sessions.signedIn', defaultMessage: 'Signed in' },
  lastActive: { id: 'security.sessions.lastActive', defaultMessage: 'Last active' },
  actions: { id: 'security.sessions.actions', defaultMessage: 'Actions' },
  thisDevice: { id: 'security.sessions.this', defaultMessage: 'This device' },
  unknownDevice: { id: 'security.sessions.unknown', defaultMessage: 'Unknown device' },
  on: { id: 'security.sessions.on', defaultMessage: '{browser} on {os}' },
  signOut: { id: 'security.sessions.signOut', defaultMessage: 'Sign out' },
  signedOut: { id: 'security.sessions.signedOut', defaultMessage: 'The device was signed out.' },
  alreadyOut: { id: 'security.sessions.alreadyOut', defaultMessage: 'That device was already signed out.' },
  notRecorded: { id: 'security.sessions.notRecorded', defaultMessage: 'Not recorded' },
  phoneLine: { id: 'security.sessions.phoneLine', defaultMessage: 'Last active {when}' },
  confirmTitle: { id: 'security.sessions.confirm.title', defaultMessage: 'Sign out {device}?' },
  confirmLead: {
    id: 'security.sessions.confirm.lead',
    defaultMessage: 'Whoever uses it will have to sign in again. Your password stays the same.',
  },
  cancel: { id: 'security.cancel', defaultMessage: 'Cancel' },
})

/**
 * `/me/security` (E03 design §11; redesign E06 T7, design §4.5): the password with Change password in a dialog,
 * two-step sign-in with New recovery codes and Set up a new authenticator (both behind step-up), their signature
 * (ADR-0084), connecting a phone or tablet and those connected (ADR-0089), and the signed-in devices, cards on phones.
 */
export function MySecurityPage() {
  const intl = useIntl()
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={intl.formatMessage(m.title)} description={intl.formatMessage(m.lead)} className="mb-0" />
      <PasswordSection />
      <MfaSection />
      <ConnectAppSection />
      <AppDevicesSection />
      <SignatureSection />
      <SessionsSection />
    </div>
  )
}

function Section({
  id,
  title,
  lead,
  action,
  children,
}: {
  id: string
  title: string
  lead?: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="rounded-lg border bg-card p-5 text-card-foreground">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          {lead ? <p className="mt-1 text-sm text-muted-foreground">{lead}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  )
}

export function PasswordSection() {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  return (
    <Section
      id="security-password"
      title={intl.formatMessage(m.password)}
      lead={intl.formatMessage(m.passwordLead)}
      action={
        <Button
          variant="outline"
          onClick={() => {
            setOpen(true)
          }}
        >
          {intl.formatMessage(m.change)}
        </Button>
      }
    >
      <ChangePasswordDialog open={open} onOpenChange={setOpen} />
    </Section>
  )
}

export function MfaSection() {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const me = useMe()
  const [codes, setCodes] = useState<string[]>()
  const [enrolment, setEnrolment] = useState<MfaEnrolment>()
  const [confirm, confirmDialog] = useConfirm()
  // A cancelled step-up changes nothing and says nothing; anything else says it did not work.
  const failed = (err: unknown) => {
    if (problemType(err) !== PROBLEM.stepUpRequired) toast.show(intl.formatMessage(m.failed), 'error')
  }
  const regenerate = useMutation({
    mutationFn: () =>
      withStepUp(() => regenerateMyRecoveryCodes({ throwOnError: true }).then((r) => r.data.recoveryCodes)),
    onSuccess: setCodes,
    onError: failed,
  })
  const start = useMutation({
    mutationFn: () => withStepUp(() => startMfaEnrolment({ throwOnError: true }).then((r) => r.data)),
    onSuccess: setEnrolment,
    onError: failed,
  })
  const enrolled = me.data?.mfaEnrolled
  const busy = regenerate.isPending || start.isPending
  return (
    <Section id="security-mfa" title={intl.formatMessage(m.mfa)}>
      {me.isPending ? (
        <LoadingState rows={1} />
      ) : (
        <>
          <p className="text-sm">{intl.formatMessage(enrolled ? m.mfaOn : m.mfaOff)}</p>
          {confirmDialog}
          {enrolled ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                aria-busy={regenerate.isPending || undefined}
                onClick={() => {
                  if (busy) return
                  confirm({
                    title: intl.formatMessage(m.newCodesTitle),
                    description: intl.formatMessage(m.newCodesText),
                    confirmLabel: intl.formatMessage(m.newCodesConfirm),
                    onConfirm: () => {
                      regenerate.mutate()
                    },
                  })
                }}
              >
                {intl.formatMessage(m.newCodes)}
              </Button>
              <Button
                variant="outline"
                aria-busy={start.isPending || undefined}
                onClick={() => {
                  if (!busy) start.mutate()
                }}
              >
                {intl.formatMessage(m.newDevice)}
              </Button>
            </div>
          ) : null}
        </>
      )}
      <Dialog
        open={!!codes}
        onOpenChange={(open) => {
          if (!open) setCodes(undefined)
        }}
        size="list"
        title={intl.formatMessage(m.codesTitle)}
        description={intl.formatMessage(m.codesLead)}
      >
        {codes ? (
          <RecoveryCodesStep
            codes={codes}
            finishLabel={intl.formatMessage(m.codesClose)}
            onFinish={() => {
              setCodes(undefined)
            }}
          />
        ) : null}
      </Dialog>
      <NewAuthenticatorDialog
        enrolment={enrolment}
        onClose={() => {
          setEnrolment(undefined)
        }}
      />
    </Section>
  )
}

/** The code to scan with the app: only the organisation's address (phase 6 E01, board 1). */
export function ConnectAppSection() {
  const intl = useIntl()
  const code = useQuery(getAppConnectCodeOptions())
  return (
    <Section id="security-connect-app" title={intl.formatMessage(dm.connect)}>
      {code.isPending ? (
        <LoadingState rows={2} />
      ) : code.isError ? (
        <ErrorState error={code.error} onRetry={() => void code.refetch()} />
      ) : (
        <div className="flex flex-col gap-4 text-sm sm:flex-row sm:items-center">
          <img
            src={`data:image/svg+xml;base64,${btoa(code.data.qrSvg)}`}
            alt={intl.formatMessage(dm.qrAlt)}
            width={160}
            height={160}
            className="shrink-0 rounded-md border bg-white p-2"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <p>{intl.formatMessage(dm.connectHow)}</p>
            <p dir="ltr" className="break-all font-medium rtl:text-end">
              {code.data.address}
            </p>
            <p className="text-muted-foreground">{intl.formatMessage(dm.connectSafe)}</p>
          </div>
        </div>
      )}
    </Section>
  )
}

export function AppDevicesSection() {
  const intl = useIntl()
  const devices = useQuery(listMyAppDevicesOptions())
  return (
    <Section id="security-app-devices" title={intl.formatMessage(dm.mine)} lead={intl.formatMessage(dm.mineLead)}>
      <AppDevicesTable
        caption={intl.formatMessage(dm.mine)}
        devices={devices}
        confirmLead={intl.formatMessage(dm.removeLead)}
        remove={(id) => removeMyAppDevice({ path: { id }, throwOnError: true })}
      />
    </Section>
  )
}

export function SessionsSection() {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const sessions = useQuery(listMySessionsOptions())
  const [asking, setAsking] = useState<MySession>()
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: listMySessionsQueryKey() })
    await queryClient.invalidateQueries({ queryKey: getMeQueryKey() })
  }
  const revoke = useMutation({
    mutationFn: (id: string) => revokeMySession({ path: { id }, throwOnError: true }),
    onSuccess: async () => {
      toast.show(intl.formatMessage(m.signedOut))
      await refresh()
    },
    onError: async (err) => {
      // Ended already (expired, or signed out elsewhere): the list catches up.
      if (isProblem(err) && err.status === 404) {
        toast.show(intl.formatMessage(m.alreadyOut))
        await refresh()
      } else {
        toast.show(intl.formatMessage(m.failed), 'error')
      }
    },
  })
  const device = (s: MySession) => {
    const d = deviceLabel(s.userAgent)
    return d.browser && d.os
      ? intl.formatMessage(m.on, { browser: d.browser, os: d.os })
      : (d.browser ?? d.os ?? intl.formatMessage(m.unknownDevice))
  }
  const address = (s: MySession) => <span dir="ltr">{s.ipAddress ?? intl.formatMessage(m.notRecorded)}</span>

  const columns: DataTableColumn<MySession>[] = [
    {
      id: 'device',
      phone: 'title',
      header: intl.formatMessage(m.device),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          {device(row.original)}
          {row.original.current ? <Badge tone="muted">{intl.formatMessage(m.thisDevice)}</Badge> : null}
        </span>
      ),
    },
    { id: 'address', phone: 'hidden', header: intl.formatMessage(m.address), cell: ({ row }) => address(row.original) },
    {
      id: 'signedIn',
      phone: 'hidden',
      header: intl.formatMessage(m.signedIn),
      cell: ({ row }) => (row.original.signedInAt ? shortWhen(intl, row.original.signedInAt) : '—'),
    },
    {
      id: 'lastActive',
      phone: 'meta',
      header: intl.formatMessage(m.lastActive),
      cell: ({ row }) => {
        const when = lastActiveWhen(intl, row.original.lastActiveAt)
        // On a phone the card's line says it in words, with the address: "Last active Now · 10.0.0.7".
        return phone ? (
          <span className="inline-flex flex-wrap gap-x-1">
            <span>{intl.formatMessage(m.phoneLine, { when })}</span>
            {/* The card's own separator, as DataTable joins a line's values. */}
            <span className="before:me-1 before:content-['·']">{address(row.original)}</span>
          </span>
        ) : (
          when
        )
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(m.actions)}</span>,
      // The row's one action at its end (owner feedback 2026-12-19).
      cell: ({ row }) =>
        row.original.current ? null : (
          <RowActions>
            <Button
              variant="outline"
              size="sm"
              aria-busy={(revoke.isPending && revoke.variables === row.original.id) || undefined}
              onClick={() => {
                setAsking(row.original)
              }}
            >
              {intl.formatMessage(m.signOut)}
            </Button>
          </RowActions>
        ),
    },
  ]

  return (
    <Section id="security-sessions" title={intl.formatMessage(m.sessions)} lead={intl.formatMessage(m.sessionsLead)}>
      {/* A list: the kit's DataTable, cards on phones (redesign E02 T6a). */}
      <DataTable
        caption={intl.formatMessage(m.sessions)}
        columns={columns}
        rows={sessions.data ?? []}
        getRowId={(s) => s.id}
        state={sessions.isPending ? 'loading' : sessions.isError ? 'error' : 'ready'}
        error={{ error: sessions.error, onRetry: () => void sessions.refetch() }}
        empty={<EmptyLine>{intl.formatMessage(m.noSessions)}</EmptyLine>}
      />
      {/* Signing a device out only removes access, so it asks once and needs no step-up. */}
      <AlertDialog
        open={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsking(undefined)
        }}
        title={intl.formatMessage(m.confirmTitle, { device: asking ? device(asking) : '' })}
        description={intl.formatMessage(m.confirmLead)}
        confirmLabel={intl.formatMessage(m.signOut)}
        cancelLabel={intl.formatMessage(m.cancel)}
        destructive
        onConfirm={() => {
          if (asking) revoke.mutate(asking.id)
          setAsking(undefined)
        }}
      />
    </Section>
  )
}
