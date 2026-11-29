import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getSecuritySettingsOptions, getSecuritySettingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { updateSecuritySettings } from '@/api/generated/sdk.gen'
import type { SecuritySettings, SecuritySettingsView } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { between, defaultRefusal, required, useAppForm } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { am } from './admin-messages'
import { RadioFormField } from './RadioField'

type NumberField = Exclude<keyof SecuritySettings, 'mfaRequired'>

const NUMBER_FIELDS: { field: NumberField; label: keyof typeof am }[] = [
  { field: 'idleMinutes', label: 'idleMinutes' },
  { field: 'absoluteHours', label: 'absoluteHours' },
  { field: 'stepUpMinutes', label: 'stepUpMinutes' },
  { field: 'passwordMinLength', label: 'passwordMinLength' },
  { field: 'throttleAfter', label: 'throttleAfter' },
  { field: 'lockAfter', label: 'lockAfter' },
  { field: 'lockMinutes', label: 'lockMinutes' },
]

/** `/admin/security` (design E07 §7): sign-in and lockout rules within the ranges the server allows. */
export function SecuritySettingsPage() {
  const intl = useIntl()
  const settings = useQuery(getSecuritySettingsOptions())
  return (
    <section aria-labelledby="security-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="security-title">{intl.formatMessage(am.securityTitle)}</span>}
        description={intl.formatMessage(am.securityLead)}
      />
      {settings.isPending ? (
        <LoadingState rows={4} />
      ) : settings.isError ? (
        <ErrorState onRetry={() => void settings.refetch()} />
      ) : (
        <SecurityForm key={settings.data.version} view={settings.data} />
      )}
    </section>
  )
}

function SecurityForm({ view }: { view: SecuritySettingsView }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({
    defaultValues: {
      mfaRequired: view.settings.mfaRequired,
      ...(Object.fromEntries(NUMBER_FIELDS.map(({ field }) => [field, String(view.settings[field])])) as Record<
        NumberField,
        string
      >),
    },
  })
  const limit = (field: string) => view.limits.find((l) => l.field === field)

  return (
    <FormPage
      form={form}
      className="flex max-w-2xl flex-col gap-4"
      submitLabel={intl.formatMessage(am.save)}
      problemMessage={(err) => {
        if (problemType(err) !== PROBLEM.conflict) return defaultRefusal(intl, err)
        void queryClient.invalidateQueries({ queryKey: getSecuritySettingsQueryKey() })
        return intl.formatMessage(am.stale)
      }}
      onSubmit={async (value) => {
        await withStepUp(() =>
          updateSecuritySettings({
            headers: { 'If-Match': `"${String(view.version)}"` },
            body: {
              mfaRequired: value.mfaRequired,
              ...(Object.fromEntries(NUMBER_FIELDS.map(({ field }) => [field, Number(value[field])])) as Record<
                NumberField,
                number
              >),
            },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(am.saved))
        await queryClient.invalidateQueries({ queryKey: getSecuritySettingsQueryKey() })
      }}
    >
      <form.AppField name="mfaRequired">
        {() => (
          // Two choices that stay in view: radios (redesign E02 T6b, design §5).
          <RadioFormField
            label={intl.formatMessage(am.mfa)}
            required
            options={[
              { value: 'all', label: intl.formatMessage(am.mfaAll) },
              { value: 'admins', label: intl.formatMessage(am.mfaAdmins) },
            ]}
          />
        )}
      </form.AppField>
      <FormGrid>
        {NUMBER_FIELDS.map(({ field, label }) => {
          const l = limit(field)
          const inRange = l ? between(l.min, l.max) : undefined
          return (
            <form.AppField
              key={field}
              name={field}
              validators={{ onDynamic: ({ value }) => required({ value }) ?? inRange?.({ value }) }}
            >
              {(f) => (
                <f.TextField
                  label={intl.formatMessage(am[label])}
                  required
                  hint={l ? `${intl.formatNumber(l.min)}–${intl.formatNumber(l.max)}` : undefined}
                  type="number"
                  inputMode="numeric"
                />
              )}
            </form.AppField>
          )
        })}
      </FormGrid>
    </FormPage>
  )
}
