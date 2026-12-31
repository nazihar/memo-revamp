import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl, type IntlShape } from 'react-intl'
import { getSecuritySettingsOptions, getSecuritySettingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { updateSecuritySettings } from '@/api/generated/sdk.gen'
import type { SecuritySettings, SecuritySettingsView } from '@/api/generated/types.gen'
import { SaveBarForm } from '@/components/admin/SaveBar'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { between, required, useAppForm, type FormError } from '@/components/ui/form'
import { SettingsCard } from './SettingsCard'
import { sm, smv } from './settings-messages'

type NumberField = Exclude<
  keyof SecuritySettings,
  'mfaRequired' | 'biometricStepUp' | 'phoneNotifications' | 'phoneScreenshots'
>
interface Values extends Record<NumberField, string> {
  mfaRequired: string
  biometricStepUp: boolean
  phoneNotifications: boolean
  phoneScreenshots: boolean
}

/** The number fields by card, in the board's order (OrgSecurity). */
const SESSION_FIELDS = ['idleMinutes', 'absoluteHours', 'stepUpMinutes'] as const satisfies readonly NumberField[]
const PASSWORD_FIELDS = [
  'passwordMinLength',
  'throttleAfter',
  'lockAfter',
  'lockMinutes',
] as const satisfies readonly NumberField[]
const PHONE_FIELDS = ['savedMemoDays'] as const satisfies readonly NumberField[]
const NUMBER_FIELDS: readonly NumberField[] = [...SESSION_FIELDS, ...PASSWORD_FIELDS, ...PHONE_FIELDS]

/** A whole number: "Between 5 and 480." for anything else, as the server takes whole numbers only. */
function wholeBetween(min: number, max: number) {
  const inRange = between(min, max)
  return ({ value }: { value: string }): FormError | undefined =>
    value.trim() !== '' && !/^\d+$/.test(value.trim()) ? inRange({ value: Number.NaN }) : inRange({ value })
}

/** "30 minutes", "2 hours": a number of minutes as people say it. */
function duration(intl: IntlShape, minutes: number): string {
  return minutes >= 60 && minutes % 60 === 0
    ? intl.formatMessage(smv.hours, { count: minutes / 60 })
    : intl.formatMessage(smv.minutes, { count: minutes })
}

/** `/admin/security` (design E07 §4.8): sign-in and lockout rules within the ranges the server allows. */
export function SecuritySettingsPage() {
  const intl = useIntl()
  const settings = useQuery(getSecuritySettingsOptions())
  return (
    <section aria-labelledby="security-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="security-title">{intl.formatMessage(sm.securityTitle)}</span>}
        description={intl.formatMessage(sm.securityLead)}
        className="mb-0"
      />
      {settings.isPending ? (
        <LoadingState rows={4} />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <SecurityForm key={settings.data.version} view={settings.data} />
      )}
    </section>
  )
}

function SecurityForm({ view }: { view: SecuritySettingsView }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm<Values>({
    defaultValues: {
      mfaRequired: view.settings.mfaRequired,
      biometricStepUp: view.settings.biometricStepUp,
      phoneNotifications: view.settings.phoneNotifications,
      phoneScreenshots: view.settings.phoneScreenshots,
      ...(Object.fromEntries(NUMBER_FIELDS.map((field) => [field, String(view.settings[field])])) as Record<
        NumberField,
        string
      >),
    },
  })
  const values = useSelector(form.store, (s) => s.values)
  const limit = (field: NumberField) => view.limits.find((l) => l.field === field)
  const refresh = () => queryClient.invalidateQueries({ queryKey: getSecuritySettingsQueryKey() })

  /** The value typed when it is a whole number in range, else the saved one: what people would notice. */
  const effective = (field: NumberField): number => {
    const typed = values[field].trim()
    const l = limit(field)
    const n = Number(typed)
    return /^\d+$/.test(typed) && (!l || (n >= l.min && n <= l.max)) ? n : view.settings[field]
  }

  const numberField = (field: NumberField) => {
    const l = limit(field)
    const inRange = l ? wholeBetween(l.min, l.max) : undefined
    return (
      <form.AppField
        key={field}
        name={field}
        validators={{
          onDynamic: ({ value, fieldApi }) => {
            const problem = required({ value }) ?? inRange?.({ value })
            if (problem) return problem
            // The server's rule (SecuritySettingsController): the lock comes after the waiting starts.
            if (field === 'lockAfter') {
              const throttle = Number(fieldApi.form.getFieldValue('throttleAfter'))
              if (Number.isFinite(throttle) && Number(value) <= throttle) {
                return intl.formatMessage(sm.lockAfterThrottle)
              }
            }
            return undefined
          },
        }}
      >
        {(f) => (
          <f.TextField
            label={intl.formatMessage(sm[field])}
            required
            hint={l ? `${intl.formatNumber(l.min)}–${intl.formatNumber(l.max)}` : undefined}
            inputMode="numeric"
            autoComplete="off"
            controlClassName="w-28"
          />
        )}
      </form.AppField>
    )
  }

  const notices = [
    intl.formatMessage(values.mfaRequired === 'all' ? sm.noticeMfaAll : sm.noticeMfaAdmins),
    intl.formatMessage(smv.noticeSessions, {
      idle: duration(intl, effective('idleMinutes')),
      longest: intl.formatMessage(smv.hours, { count: effective('absoluteHours') }),
    }),
    intl.formatMessage(smv.noticeStepUp, { duration: duration(intl, effective('stepUpMinutes')) }),
    intl.formatMessage(smv.noticePassword, { count: effective('passwordMinLength') }),
    intl.formatMessage(smv.noticeLockout, {
      throttle: effective('throttleAfter'),
      lock: effective('lockAfter'),
      duration: duration(intl, effective('lockMinutes')),
    }),
    intl.formatMessage(values.biometricStepUp ? sm.noticeBiometricOn : sm.noticeBiometricOff),
    intl.formatMessage(values.phoneNotifications ? sm.noticePhonesOn : sm.noticePhonesOff),
  ]

  // The impact warning (design §3.6): two-step sign-in for everyone stops people at their next sign-in.
  const warning =
    values.mfaRequired === 'all' && view.settings.mfaRequired !== 'all' ? intl.formatMessage(sm.warnMfaAll) : undefined

  return (
    <SaveBarForm
      form={form}
      label={intl.formatMessage(sm.securityBar)}
      stepUp
      note={intl.formatMessage(sm.securityLead)}
      warning={warning}
      onReload={refresh}
      onSaved={refresh}
      onSave={(value) =>
        updateSecuritySettings({
          headers: { 'If-Match': `"${String(view.version)}"` },
          body: {
            mfaRequired: value.mfaRequired,
            biometricStepUp: value.biometricStepUp,
            phoneNotifications: value.phoneNotifications,
            phoneScreenshots: value.phoneScreenshots,
            ...(Object.fromEntries(NUMBER_FIELDS.map((field) => [field, Number(value[field])])) as Record<
              NumberField,
              number
            >),
          },
          throwOnError: true,
        })
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21.25rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <SettingsCard title={intl.formatMessage(sm.cardMfa)}>
            <form.AppField name="mfaRequired">
              {(field) => (
                // Two choices that stay in view: radios (redesign E02 T6b, design §5).
                <field.RadioField
                  label={intl.formatMessage(sm.mfa)}
                  options={[
                    { value: 'all', label: intl.formatMessage(sm.mfaAll) },
                    { value: 'admins', label: intl.formatMessage(sm.mfaAdmins) },
                  ]}
                />
              )}
            </form.AppField>
          </SettingsCard>
          <SettingsCard title={intl.formatMessage(sm.cardSessions)}>
            <div className="grid gap-4 md:grid-cols-2">{SESSION_FIELDS.map(numberField)}</div>
          </SettingsCard>
          <SettingsCard title={intl.formatMessage(sm.cardPasswords)}>
            <div className="grid gap-4 md:grid-cols-2">{PASSWORD_FIELDS.map(numberField)}</div>
          </SettingsCard>
          <SettingsCard title={intl.formatMessage(sm.cardPhones)}>
            <div className="flex flex-col gap-4">
              <form.AppField name="biometricStepUp">
                {(field) => (
                  <field.CheckboxField
                    label={intl.formatMessage(sm.biometricStepUp)}
                    hint={intl.formatMessage(sm.biometricHint)}
                  />
                )}
              </form.AppField>
              <form.AppField name="phoneNotifications">
                {(field) => (
                  <field.CheckboxField
                    label={intl.formatMessage(sm.phoneNotifications)}
                    hint={intl.formatMessage(sm.phoneNotificationsHint)}
                  />
                )}
              </form.AppField>
              <form.AppField name="phoneScreenshots">
                {(field) => (
                  <field.CheckboxField
                    label={intl.formatMessage(sm.phoneScreenshots)}
                    hint={intl.formatMessage(sm.phoneScreenshotsHint)}
                  />
                )}
              </form.AppField>
              {PHONE_FIELDS.map(numberField)}
            </div>
          </SettingsCard>
        </div>
        <aside
          aria-labelledby="security-notice-title"
          className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm lg:sticky lg:top-4"
        >
          <h2 id="security-notice-title" className="text-base font-semibold">
            {intl.formatMessage(sm.noticeTitle)}
          </h2>
          <ul className="flex list-disc flex-col gap-2 ps-5 text-text-2">
            {notices.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </aside>
      </div>
    </SaveBarForm>
  )
}
