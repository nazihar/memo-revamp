import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMailSettingsOptions, getMailSettingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { removeMailSettings, setMailSettings, testMailSettings } from '@/api/generated/sdk.gen'
import type { MailLogEntry, MailSettingsView } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { AdminList } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, between, email, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { sm, smv } from '@/features/admin/settings-messages'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { mailCountOptions, mailLogOptions } from './mail-log'
import { nm, nmv, statusLabel, templateLabel } from './notification-messages'

/** How many times an email is tried in all before it fails (`MailDelivery.MAX_ATTEMPTS`, D4). */
const MAX_ATTEMPTS = 8

const TLS_MODES = [
  ['STARTTLS', nm.mailTlsStarttls],
  ['TLS', nm.mailTlsTls],
  ['NONE', nm.mailTlsNone],
] as const

type LogTab = 'all' | 'failed'

interface Form {
  host: string
  port: string
  tlsMode: string
  username: string
  password: string
  fromAddress: string
  fromName: string
}

function formOf(view: MailSettingsView | undefined): Form {
  return {
    host: view?.host ?? '',
    port: String(view?.port ?? 587),
    tlsMode: view?.tlsMode ?? 'STARTTLS',
    username: view?.username ?? '',
    password: '',
    fromAddress: view?.fromAddress ?? '',
    fromName: view?.fromName ?? '',
  }
}

/**
 * The organisation's own mail server. While the platform's is used the API answers 204, which the client reads as null or
 * as an empty object (by the answer's headers): neither is a server (feature updates, item 15).
 */
function stored(view: Partial<MailSettingsView> | null): MailSettingsView | undefined {
  return view?.host ? (view as MailSettingsView) : undefined
}

/** The server's validation message, or a generic one (Problem Details `detail`). */
function problemDetail(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail
  return typeof detail === 'string' ? detail : ''
}

/**
 * `/admin/email` (design E07 §4.8, the OrgEmail board): which mail server sends the organisation's email, in a summary
 * card with Change (a dialog), a test email and the way back to the platform's server; then the delivery log with
 * its Failed tab (E07-c).
 */
export function MailSettingsPage({ log = 'all' }: { log?: LogTab }) {
  const intl = useIntl()
  const settings = useQuery(getMailSettingsOptions())
  return (
    <section aria-labelledby="mail-title" className="flex flex-col gap-6">
      <PageHeader
        title={<span id="mail-title">{intl.formatMessage(nm.mailTitle)}</span>}
        description={intl.formatMessage(nm.mailLead)}
        className="mb-0"
      />
      {settings.isPending ? (
        <LoadingState rows={3} />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <ServerCard current={stored(settings.data)} />
      )}
      <MailLog opensOn={log} />
    </section>
  )
}

function ServerCard({ current }: { current: MailSettingsView | undefined }) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const [dialog, setDialog] = useState<'server' | 'platform'>()
  const [testing, setTesting] = useState(false)
  const [testFailure, setTestFailure] = useState<string>()
  const own = current !== undefined

  const test = async () => {
    setTesting(true)
    setTestFailure(undefined)
    try {
      const result = await withStepUp(() => testMailSettings({ throwOnError: true }))
      if (result.data.ok) toast.show(intl.formatMessage(nm.testOk))
      else
        setTestFailure(
          intl.formatMessage(nmv.testFailed, {
            detail: [result.data.smtpCode, result.data.errorClass].filter(Boolean).join(' '),
          }),
        )
    } catch (error) {
      // A cancelled step-up says nothing (design §3.6).
      if (problemType(error) !== PROBLEM.stepUpRequired) setTestFailure(intl.formatMessage(formMessages.failed))
    } finally {
      setTesting(false)
    }
  }

  // Addresses read left to right on an Arabic page too.
  const address = current ? `${current.host}:${String(current.port)}` : ''
  const sender = current?.fromName ? `<${current.fromAddress}>` : (current?.fromAddress ?? '')
  const senderName = current?.fromName ? `${current.fromName} ` : null
  const tls = (mode: string) => (mode === 'NONE' ? intl.formatMessage(sm.tlsNone) : mode)

  return (
    <section aria-labelledby="mail-server-title" className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        >
          <Mail className="size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <h2 id="mail-server-title" className="text-base font-semibold">
              {intl.formatMessage(own ? sm.ownTitle : sm.platformTitle)}
            </h2>
            {own ? <Badge tone="ok">{intl.formatMessage(sm.inUse)}</Badge> : null}
          </span>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(own ? sm.ownLead : nm.mailPlatform)}</p>
        </div>
      </div>
      {current ? (
        <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-muted-foreground">{intl.formatMessage(sm.serverLabel)}</dt>
            <dd dir="ltr" className="m-0 truncate text-start font-mono text-meta">
              {address}
            </dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-muted-foreground">{intl.formatMessage(sm.encryptionLabel)}</dt>
            <dd className="m-0">{tls(current.tlsMode)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-muted-foreground">{intl.formatMessage(sm.senderLabel)}</dt>
            <dd className="m-0 break-words">
              {senderName}
              <span dir="ltr">{sender}</span>
            </dd>
          </div>
          {current.username ? (
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-xs font-medium text-muted-foreground">{intl.formatMessage(sm.userLabel)}</dt>
              <dd dir="ltr" className="m-0 truncate text-start font-mono text-meta">
                {current.username}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {testFailure ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>{testFailure}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>*]:w-full">
        {own ? (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDialog('server')
              }}
            >
              {intl.formatMessage(sm.change)}
            </Button>
            <Button variant="outline" disabled={testing} onClick={() => void test()}>
              {intl.formatMessage(nm.test)}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialog('platform')
              }}
            >
              {intl.formatMessage(nm.remove)}
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setDialog('server')
              }}
            >
              {intl.formatMessage(sm.useOwn)}
            </Button>
            <Button variant="outline" disabled={testing} onClick={() => void test()}>
              {intl.formatMessage(nm.test)}
            </Button>
          </>
        )}
      </div>
      {dialog === 'server' ? (
        <ServerDialog
          current={current}
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
      {dialog === 'platform' ? (
        <PlatformDialog
          onClose={() => {
            setDialog(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** A refusal of the mail settings: a concurrent change, a cancelled step-up (nothing), or the server's words. */
function useMailRefusal() {
  const intl = useIntl()
  return (error: unknown): Refusal => {
    if (problemType(error) === PROBLEM.stepUpRequired) return {}
    if (isProblem(error) && (error.status === 412 || error.type === PROBLEM.conflict)) {
      return intl.formatMessage(sm.mailConflict)
    }
    return intl.formatMessage(nmv.mailInvalid, { detail: problemDetail(error) })
  }
}

/** Change the mail server, or set one up (design §4.8, D4): saving checks the format; the test reaches the server. */
function ServerDialog({ current, onClose }: { current: MailSettingsView | undefined; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const refusal = useMailRefusal()
  const form = useAppForm({ defaultValues: formOf(current) })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(current ? sm.changeTitle : sm.useOwn)}
      description={intl.formatMessage(sm.dialogLead)}
      submitLabel={intl.formatMessage(nm.save)}
      size="list"
      problemMessage={refusal}
      onSubmit={async (value) => {
        await withStepUp(() =>
          setMailSettings({
            headers: current ? { 'If-Match': `"${String(current.version)}"` } : undefined,
            body: {
              host: value.host.trim(),
              port: Number(value.port),
              tlsMode: value.tlsMode,
              username: value.username.trim() || undefined,
              password: value.password === '' ? undefined : value.password,
              fromAddress: value.fromAddress.trim(),
              fromName: value.fromName.trim() || undefined,
            },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(nm.mailSaved))
        onClose()
        await queryClient.invalidateQueries({ queryKey: getMailSettingsQueryKey() })
      }}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <form.AppField name="host" validators={{ onDynamic: required }}>
          {(field) => <field.TextField label={intl.formatMessage(nm.mailHost)} required autoComplete="off" dir="ltr" />}
        </form.AppField>
        <form.AppField name="port" validators={{ onDynamic: all(required, between(1, 65535)) }}>
          {(field) => (
            <field.TextField label={intl.formatMessage(nm.mailPort)} required inputMode="numeric" dir="ltr" />
          )}
        </form.AppField>
      </div>
      {/* Three choices that stay visible: radios (redesign E02 T3, design §5); one is always chosen. */}
      <form.AppField name="tlsMode">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(nm.mailTls)}
            options={TLS_MODES.map(([value, label]) => ({ value, label: intl.formatMessage(label) }))}
          />
        )}
      </form.AppField>
      <form.AppField name="fromAddress" validators={{ onDynamic: all(required, email) }}>
        {(field) => <field.TextField label={intl.formatMessage(nm.mailFromAddress)} required type="email" dir="ltr" />}
      </form.AppField>
      <form.AppField name="fromName">
        {(field) => <field.TextField label={intl.formatMessage(nm.mailFromName)} optional />}
      </form.AppField>
      <form.AppField name="username">
        {(field) => (
          <field.TextField label={intl.formatMessage(nm.mailUsername)} optional autoComplete="off" dir="ltr" />
        )}
      </form.AppField>
      <form.AppField name="password">
        {(field) => (
          <field.TextField
            label={intl.formatMessage(nm.mailPassword)}
            optional
            hint={current?.passwordSet ? intl.formatMessage(nm.mailPasswordKeep) : undefined}
            type="password"
            autoComplete="new-password"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Back to the platform's mail server, after a confirmation that says what is removed. */
function PlatformDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const refusal = useMailRefusal()
  return (
    <FormDialog
      title={intl.formatMessage(sm.platformConfirmTitle)}
      description={intl.formatMessage(sm.platformConfirmLead)}
      submitLabel={intl.formatMessage(nm.remove)}
      cancelLabel={intl.formatMessage(sm.keepMine)}
      problemMessage={refusal}
      onSubmit={async () => {
        await withStepUp(() => removeMailSettings({ throwOnError: true }))
        toast.show(intl.formatMessage(nm.mailRemoved))
        onClose()
        await queryClient.invalidateQueries({ queryKey: getMailSettingsQueryKey() })
      }}
      onClose={onClose}
    />
  )
}

/** The delivery log, newest first, with All and Failed (E07-c) and Show more. */
function MailLog({ opensOn }: { opensOn: LogTab }) {
  const intl = useIntl()
  const [tab, setTab] = useState<LogTab>(opensOn)
  const [address, setAddress] = useState('')
  const status = tab === 'failed' ? 'FAILED' : undefined
  const log = useShowMore(
    (limit) => mailLogOptions({ limit, ...(status ? { status } : {}), ...(address ? { address } : {}) }),
    (page) => ({ items: page.entries, next: page.nextCursor }),
  )
  // The tabs' counts: the first page's total of all the emails and of the failed ones (E07-c; owner feedback
  // 2026-12-19: every tab or none).
  const total = useQuery(mailCountOptions({}))
  const failed = useQuery(mailCountOptions({ status: 'FAILED' }))
  const columns: DataTableColumn<MailLogEntry>[] = [
    {
      id: 'to',
      phone: 'title',
      header: intl.formatMessage(nm.colTo),
      cell: ({ row }) => (
        <span dir="ltr" className="font-mono text-meta">
          {row.original.to}
        </span>
      ),
    },
    {
      id: 'template',
      phone: 'meta',
      header: intl.formatMessage(nm.colTemplate),
      cell: ({ row }) => templateLabel(intl, row.original.template),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(nm.colStatus),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={row.original.status === 'SENT' ? 'ok' : row.original.status === 'FAILED' ? 'danger' : 'info'}>
            {statusLabel(intl, row.original.status)}
          </Badge>
          {row.original.smtpCode ? (
            <span className="text-xs text-muted-foreground">{row.original.smtpCode}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'attempts',
      phone: 'meta',
      phoneLabel: true,
      header: intl.formatMessage(nm.colAttempts),
      cell: ({ row }) => intl.formatNumber(row.original.attempts),
    },
    {
      id: 'when',
      phone: 'meta',
      header: intl.formatMessage(nm.colWhen),
      cell: ({ row }) => intl.formatDate(row.original.createdAt, { dateStyle: 'medium', timeStyle: 'short' }),
    },
  ]
  return (
    <section aria-labelledby="mail-log-title" className="flex flex-col gap-3">
      <h2 id="mail-log-title" className="text-base font-semibold">
        {intl.formatMessage(nm.logTitle)}
      </h2>
      <AdminList
        tabs={{
          label: intl.formatMessage(sm.logTabs),
          value: tab,
          onValueChange: (value) => {
            setTab(value as LogTab)
          },
          items: [
            { value: 'all', label: intl.formatMessage(sm.tabAll), count: total.data },
            { value: 'failed', label: intl.formatMessage(sm.tabFailed), count: failed.data },
          ],
        }}
        filter={{
          label: intl.formatMessage(sm.logSearch),
          placeholder: intl.formatMessage(sm.logSearchPlaceholder),
          value: address,
          onValueChange: setAddress,
        }}
        results={log.query.data?.pages[0]?.total ?? undefined}
        caption={intl.formatMessage(nm.logCaption)}
        columns={columns}
        getRowId={(r) => r.id}
        {...log.table}
        empty={{ title: intl.formatMessage(nm.logEmpty), description: intl.formatMessage(sm.logEmptyLead) }}
        noMatch={
          address
            ? { title: intl.formatMessage(sm.noAddress), description: intl.formatMessage(sm.noAddressLead) }
            : { title: intl.formatMessage(sm.noFailed), description: intl.formatMessage(sm.noFailedLead) }
        }
      />
      <p className="text-sm text-muted-foreground">{intl.formatMessage(smv.retries, { count: MAX_ATTEMPTS })}</p>
    </section>
  )
}
