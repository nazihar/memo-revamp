import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getMailLogInfiniteOptions,
  getMailSettingsOptions,
  getMailSettingsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { removeMailSettings, setMailSettings, testMailSettings } from '@/api/generated/sdk.gen'
import type { MailLogEntry, MailSettingsView } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { useShowMore } from '@/components/page/use-show-more'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { ChoiceRadios } from '@/features/memo/ChoiceRadios'
import { nm, nmv, statusLabel, templateLabel } from './notification-messages'

const TLS_MODES = [
  ['STARTTLS', nm.mailTlsStarttls],
  ['TLS', nm.mailTlsTls],
  ['NONE', nm.mailTlsNone],
] as const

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

/** The server's validation message, or a generic one (Problem Details `detail`). */
function problemDetail(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail
  return typeof detail === 'string' ? detail : ''
}

/** `/admin/email` (design E06 §8): the organisation's mail relay, a test email and the delivery log. */
export function MailSettingsPage() {
  const intl = useIntl()
  const settings = useQuery(getMailSettingsOptions())
  const current = settings.data ?? undefined
  return (
    <section aria-labelledby="mail-title" className="flex flex-col gap-8">
      <PageHeader
        title={<span id="mail-title">{intl.formatMessage(nm.mailTitle)}</span>}
        description={intl.formatMessage(nm.mailLead)}
      />
      {settings.isPending ? (
        <LoadingState rows={3} />
      ) : settings.isError ? (
        <ErrorState onRetry={() => void settings.refetch()} />
      ) : (
        // A new version of the settings mounts a fresh form, so the fields always start from what is stored.
        <MailSettingsForm key={current?.version ?? 'platform'} current={current} />
      )}
      <MailLog />
    </section>
  )
}

function MailSettingsForm({ current }: { current: MailSettingsView | undefined }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  // The page's form is the kit's FormPage on TanStack Form (redesign E02 T6a): "Required." under an empty field, a
  // refusal in the "Not done" alert above the buttons.
  const form = useAppForm({ defaultValues: formOf(current) })
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }
  const remove = () =>
    run(async () => {
      await withStepUp(() => removeMailSettings({ throwOnError: true }))
      await queryClient.invalidateQueries({ queryKey: getMailSettingsQueryKey() })
      toast.show(intl.formatMessage(nm.mailRemoved))
    })
  const test = () =>
    run(async () => {
      const result = await withStepUp(() => testMailSettings({ throwOnError: true }))
      if (result.data.ok) toast.show(intl.formatMessage(nm.testOk))
      else
        toast.show(
          intl.formatMessage(nmv.testFailed, {
            detail: [result.data.smtpCode, result.data.errorClass].filter(Boolean).join(' '),
          }),
          'error',
        )
    })

  return (
    <FormPage
      form={form}
      className="flex max-w-2xl flex-col gap-4"
      submitLabel={intl.formatMessage(nm.save)}
      problemMessage={(error) => intl.formatMessage(nmv.mailInvalid, { detail: problemDetail(error) })}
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
        await queryClient.invalidateQueries({ queryKey: getMailSettingsQueryKey() })
        toast.show(intl.formatMessage(nm.mailSaved))
      }}
      actions={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void test()}>
            {intl.formatMessage(nm.test)}
          </Button>
          {current ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
              {intl.formatMessage(nm.remove)}
            </Button>
          ) : null}
        </>
      }
    >
      {current ? null : <p className="text-sm text-muted-foreground">{intl.formatMessage(nm.mailPlatform)}</p>}
      <FormGrid>
        <form.AppField name="host" validators={{ onDynamic: required }}>
          {(field) => <field.TextField label={intl.formatMessage(nm.mailHost)} required autoComplete="off" />}
        </form.AppField>
        <form.AppField name="port" validators={{ onDynamic: required }}>
          {(field) => <field.TextField label={intl.formatMessage(nm.mailPort)} required inputMode="numeric" />}
        </form.AppField>
        {/* Three choices that stay visible: radios (redesign E02 T3, design §5); one is always chosen. */}
        <form.AppField name="tlsMode">
          {(field) => (
            <ChoiceRadios
              label={intl.formatMessage(nm.mailTls)}
              required
              value={field.state.value}
              onValueChange={(value) => {
                field.handleChange(value)
              }}
              options={TLS_MODES.map(([value, label]) => ({ value, label: intl.formatMessage(label) }))}
            />
          )}
        </form.AppField>
        <form.AppField name="fromAddress" validators={{ onDynamic: required }}>
          {(field) => <field.TextField label={intl.formatMessage(nm.mailFromAddress)} required type="email" />}
        </form.AppField>
        <form.AppField name="fromName">
          {(field) => (
            <field.TextField
              label={intl.formatMessage(nm.mailFromName)}
              optionalLabel={intl.formatMessage(nm.optional)}
            />
          )}
        </form.AppField>
        <form.AppField name="username">
          {(field) => (
            <field.TextField
              label={intl.formatMessage(nm.mailUsername)}
              optionalLabel={intl.formatMessage(nm.optional)}
              autoComplete="off"
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label={intl.formatMessage(nm.mailPassword)}
              optionalLabel={intl.formatMessage(nm.optional)}
              hint={current?.passwordSet ? intl.formatMessage(nm.mailPasswordKeep) : undefined}
              type="password"
              autoComplete="new-password"
            />
          )}
        </form.AppField>
      </FormGrid>
    </FormPage>
  )
}

function MailLog() {
  const intl = useIntl()
  const log = useShowMore(
    (limit) => getMailLogInfiniteOptions({ query: { limit } }),
    (page) => ({ items: page.entries, next: page.nextCursor }),
  )
  const columns: DataTableColumn<MailLogEntry>[] = [
    {
      id: 'when',
      header: intl.formatMessage(nm.colWhen),
      cell: ({ row }) => intl.formatDate(row.original.createdAt, { dateStyle: 'medium', timeStyle: 'short' }),
    },
    {
      id: 'template',
      phone: 'title',
      header: intl.formatMessage(nm.colTemplate),
      cell: ({ row }) => templateLabel(intl, row.original.template),
    },
    { id: 'to', header: intl.formatMessage(nm.colTo), cell: ({ row }) => row.original.to },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(nm.colStatus),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={row.original.status === 'SENT' ? 'ok' : row.original.status === 'FAILED' ? 'danger' : 'neutral'}>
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
      phone: 'hidden',
      header: intl.formatMessage(nm.colAttempts),
      cell: ({ row }) => row.original.attempts,
    },
  ]
  return (
    <section aria-labelledby="mail-log-title" className="flex flex-col gap-3">
      <h2 id="mail-log-title" className="text-lg font-semibold">
        {intl.formatMessage(nm.logTitle)}
      </h2>
      <DataTable
        caption={intl.formatMessage(nm.logCaption)}
        columns={columns}
        getRowId={(r) => r.id}
        {...log.table}
        empty={intl.formatMessage(nm.logEmpty)}
      />
    </section>
  )
}
