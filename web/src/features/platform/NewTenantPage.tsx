import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMemo, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listPlatformTenantsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createPlatformTenant } from '@/api/generated/sdk.gen'
import { PROBLEM, problemType } from '@/api/http'
import { BackLink } from '@/components/page/BackLink'
import { FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { all, defaultRefusal, email as emailAddress, required, useAppForm } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { browserTimeZone, timeZoneOptions } from '@/lib/time-zones'
import { pm } from './platform-messages'
import { usePlatformSession } from './platform-session'
import { hostFor, tm, tmr, tmv } from './tenants-messages'

const LOCALES = ['en', 'ar'] as const

/** Each language in its own words, as language pickers show them. */
function nativeName(code: string): string {
  return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
}

/** The server's rule for an address (TenantLifecycle.SLUG); the server checks it again, with reserved and taken. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/

/** A group of the form: a card with its heading (the board's "The organisation", "Its first administrator"). */
function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg border bg-card p-5">
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/**
 * `/platform/tenants/new` (redesign E08 T3, design §4.3, board `OpNewTenant`): a page in two groups, the organisation
 * and its first administrator, with the address as it is typed and "What happens" beside the form from 1024 px (below
 * it on phones). Create and invite checks the fields, then asks for step-up; a cancelled step-up does nothing.
 */
export function NewTenantPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const session = usePlatformSession()
  const template = session.data?.tenantAddress
  const form = useAppForm({
    defaultValues: {
      name: '',
      slug: '',
      locale: 'en',
      timeZone: browserTimeZone(),
      adminName: '',
      adminEmail: '',
    },
  })
  const slug = useSelector(form.store, (s) => s.values.slug)
  const adminEmail = useSelector(form.store, (s) => s.values.adminEmail.trim())
  const zone = useSelector(form.store, (s) => s.values.timeZone)
  const zones = useMemo(() => timeZoneOptions(zone), [zone])
  const host = hostFor(template, slug)
  const slugRule = ({ value }: { value: string }) =>
    required({ value }) ?? (SLUG.test(value) ? undefined : intl.formatMessage(tm.slugFormat))

  const steps = [
    intl.formatMessage(tm.whatStepUp),
    intl.formatMessage(tmv.whatCreated, { host }),
    adminEmail ? intl.formatMessage(tmv.whatInvite, { email: adminEmail }) : intl.formatMessage(tm.whatInviteSomeone),
    intl.formatMessage(tm.whatSetUp),
    intl.formatMessage(tm.whatRegistry),
  ]

  return (
    <section aria-labelledby="new-tenant-title" className="flex flex-col">
      <BackLink to="/platform" className="self-start">
        {intl.formatMessage(pm.back)}
      </BackLink>
      <PageHeader
        title={<span id="new-tenant-title">{intl.formatMessage(tm.newTitle)}</span>}
        description={intl.formatMessage(tm.newLead)}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <FormPage
          form={form}
          className="flex min-w-0 flex-col gap-4"
          submitLabel={intl.formatMessage(tm.create)}
          // Cancel goes back. The page leaves for the new organisation while the save is still on its way, when the
          // unsaved-changes guard is off.
          discard={false}
          actions={
            <Button variant="outline" render={<Link to="/platform" />}>
              {intl.formatMessage(pm.cancel)}
            </Button>
          }
          // A cancelled step-up does nothing; the server's field problems (the address's FORMAT, RESERVED and TAKEN in
          // its words) go under their fields, anything else in "Not done".
          problemMessage={(err) => (problemType(err) === PROBLEM.stepUpRequired ? {} : defaultRefusal(intl, err))}
          onSubmit={async (value) => {
            const body = {
              ...value,
              name: value.name.trim(),
              adminName: value.adminName.trim(),
              adminEmail: value.adminEmail.trim(),
            }
            const { data } = await withStepUp(() => createPlatformTenant({ body, throwOnError: true }))
            await queryClient.invalidateQueries({ queryKey: listPlatformTenantsQueryKey() })
            toast.show(intl.formatMessage(tm.created))
            await navigate({ to: '/platform/tenants/$tenantId', params: { tenantId: data.id } })
          }}
        >
          <Group id="new-tenant-org" title={intl.formatMessage(tm.groupTenant)}>
            <form.AppField name="name" validators={{ onDynamic: required }}>
              {(field) => <field.TextField label={intl.formatMessage(tm.name)} required autoComplete="organization" />}
            </form.AppField>
            <form.AppField name="slug" validators={{ onDynamic: slugRule }}>
              {(field) => (
                <field.CustomField
                  label={intl.formatMessage(tm.slug)}
                  required
                  hint={intl.formatMessage(tmr.slugHint, {
                    host: (
                      <span dir="ltr" className="font-mono">
                        {host}
                      </span>
                    ),
                  })}
                >
                  {(p) => (
                    <Input
                      {...p}
                      name={field.name}
                      dir="ltr"
                      className="font-mono"
                      value={field.state.value}
                      onChange={(e) => {
                        field.handleChange(e.target.value.toLowerCase())
                      }}
                      onBlur={field.handleBlur}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                  )}
                </field.CustomField>
              )}
            </form.AppField>
            <form.AppField name="locale" validators={{ onDynamic: required }}>
              {(field) => (
                <field.RadioField
                  label={intl.formatMessage(tm.locale)}
                  required
                  inline
                  options={LOCALES.map((code) => ({
                    value: code,
                    label: <span lang={code}>{nativeName(code)}</span>,
                  }))}
                />
              )}
            </form.AppField>
            <form.AppField name="timeZone" validators={{ onDynamic: required }}>
              {(field) => (
                // Hundreds of zones: a combobox that filters as one types (lib/time-zones), the ids left to right.
                <field.ComboboxField
                  label={intl.formatMessage(tm.timeZone)}
                  required
                  options={zones}
                  searchLabel={intl.formatMessage(tm.searchTimeZones)}
                  emptyText={intl.formatMessage(tm.noTimeZones)}
                  dir="ltr"
                />
              )}
            </form.AppField>
          </Group>
          <Group id="new-tenant-admin" title={intl.formatMessage(tm.groupAdmin)}>
            <form.AppField name="adminName" validators={{ onDynamic: required }}>
              {(field) => <field.TextField label={intl.formatMessage(tm.adminName)} required autoComplete="off" />}
            </form.AppField>
            <form.AppField name="adminEmail" validators={{ onDynamic: all(required, emailAddress) }}>
              {(field) => (
                <field.TextField label={intl.formatMessage(tm.adminEmail)} required type="email" autoComplete="off" />
              )}
            </form.AppField>
          </Group>
        </FormPage>
        <aside aria-labelledby="new-tenant-what" className="rounded-lg border bg-muted/40 p-5">
          <h2 id="new-tenant-what" className="mb-3 text-base font-semibold">
            {intl.formatMessage(tm.whatTitle)}
          </h2>
          <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm text-text-2">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  )
}
