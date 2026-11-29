import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { listPlatformTenantsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createPlatformTenant } from '@/api/generated/sdk.gen'
import { BackLink } from '@/components/page/BackLink'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { defaultRefusal, required, useAppForm } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { pm } from './platform-messages'

const LOCALES = ['en', 'ar'] as const

/** Each language in its own words, as language pickers show them. */
function nativeName(code: string): string {
  return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/

/** The browser's zone as a default; the server checks the IANA id. */
function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/** `/platform/tenants/new` (design E07 §3): create an organisation and invite its first administrator. */
export function NewTenantPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const form = useAppForm({
    defaultValues: {
      name: '',
      slug: '',
      locale: 'en',
      timeZone: localZone(),
      adminName: '',
      adminEmail: '',
    },
  })
  const slugRule = ({ value }: { value: string }) =>
    required({ value }) ?? (SLUG.test(value) ? undefined : intl.formatMessage(pm.slugHint))

  return (
    <section aria-labelledby="new-tenant-title" className="flex flex-col gap-4">
      <BackLink to="/platform" className="mb-0 self-start">
        {intl.formatMessage(pm.back)}
      </BackLink>
      <PageHeader
        title={<span id="new-tenant-title">{intl.formatMessage(pm.newTitle)}</span>}
        description={intl.formatMessage(pm.newLead)}
      />
      <FormPage
        form={form}
        className="flex max-w-2xl flex-col gap-4"
        submitLabel={intl.formatMessage(pm.create)}
        // Cancel goes back; the page leaves for the new organisation once it is made, so no unsaved-changes guard.
        discard={false}
        guard={false}
        actions={
          <Button variant="outline" asChild>
            <Link to="/platform">{intl.formatMessage(pm.cancel)}</Link>
          </Button>
        }
        problemMessage={(err) => {
          const refusal = defaultRefusal(intl, err)
          return typeof refusal === 'string' ? refusal : { ...refusal, message: intl.formatMessage(pm.invalidForm) }
        }}
        onSubmit={async (value) => {
          const { data } = await withStepUp(() => createPlatformTenant({ body: value, throwOnError: true }))
          await queryClient.invalidateQueries({ queryKey: listPlatformTenantsQueryKey() })
          toast.show(intl.formatMessage(pm.created))
          await navigate({ to: '/platform/tenants/$tenantId', params: { tenantId: data.id } })
        }}
      >
        <FormGrid>
          <form.AppField name="name" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label={intl.formatMessage(pm.name)} required autoComplete="organization" />}
          </form.AppField>
          <form.AppField name="slug" validators={{ onDynamic: slugRule }}>
            {(field) => (
              <field.CustomField label={intl.formatMessage(pm.slug)} required hint={intl.formatMessage(pm.slugHint)}>
                {(p) => (
                  <Input
                    {...p}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => {
                      field.handleChange(e.target.value.toLowerCase())
                    }}
                    onBlur={field.handleBlur}
                    autoComplete="off"
                    spellCheck={false}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
          <form.AppField name="locale" validators={{ onDynamic: required }}>
            {(field) => (
              <field.SelectField
                label={intl.formatMessage(pm.locale)}
                required
                options={LOCALES.map((code) => ({ value: code, label: nativeName(code) }))}
              />
            )}
          </form.AppField>
          <form.AppField name="timeZone" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label={intl.formatMessage(pm.timeZone)} required autoComplete="off" />}
          </form.AppField>
          <form.AppField name="adminName" validators={{ onDynamic: required }}>
            {(field) => <field.TextField label={intl.formatMessage(pm.adminName)} required autoComplete="off" />}
          </form.AppField>
          <form.AppField name="adminEmail" validators={{ onDynamic: required }}>
            {(field) => (
              <field.TextField label={intl.formatMessage(pm.adminEmail)} required type="email" autoComplete="off" />
            )}
          </form.AppField>
        </FormGrid>
      </FormPage>
    </section>
  )
}
