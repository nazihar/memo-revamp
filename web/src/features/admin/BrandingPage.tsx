import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getAdminBrandingOptions,
  getAdminBrandingQueryKey,
  getBrandingQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { updateBranding } from '@/api/generated/sdk.gen'
import type { Branding } from '@/api/generated/types.gen'
import { problemType, PROBLEM, type Problem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { defaultRefusal, useAppForm, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { BRAND_CHECKS, contrast, isColour } from '@/lib/contrast'
import { am, amv } from './admin-messages'

/** The default colours, as examples of the format. */
const LIGHT_EXAMPLE = '#1f4e8c'
const DARK_EXAMPLE = '#8db2ea'

/** What each contrast check is about (`BRAND_CHECKS`). */
const USE_LABEL = { button: am.contrastButton, page: am.contrastPage, panel: am.contrastPanel } as const

/** `/admin/branding` (design E07 §6, §7): logo upload and the two theme colours with live contrast. */
export function BrandingPage() {
  const intl = useIntl()
  const branding = useQuery(getAdminBrandingOptions())
  return (
    <section aria-labelledby="branding-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="branding-title">{intl.formatMessage(am.brandingTitle)}</span>}
        description={intl.formatMessage(am.brandingLead)}
      />
      {branding.isPending ? (
        <LoadingState rows={3} />
      ) : branding.isError ? (
        <ErrorState onRetry={() => void branding.refetch()} />
      ) : (
        <BrandingForm key={branding.data.version} view={branding.data} />
      )}
    </section>
  )
}

function ContrastReport({ colour, theme }: { colour: string; theme: 'light' | 'dark' }) {
  const intl = useIntl()
  if (!isColour(colour)) return null
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {BRAND_CHECKS[theme].map(({ use, against, minimum }) => {
        const ratio = contrast(colour, against)
        const ok = ratio >= minimum
        return (
          <li key={use} className="flex flex-wrap items-center gap-2">
            <span className="min-w-28">{intl.formatMessage(USE_LABEL[use])}</span>
            <Badge tone={ok ? 'ok' : 'danger'}>{intl.formatMessage(ok ? am.contrastOk : am.contrastLow)}</Badge>
            {intl.formatMessage(amv.contrast, {
              ratio: intl.formatNumber(ratio, { maximumFractionDigits: 2 }),
              minimum: intl.formatNumber(minimum, { maximumFractionDigits: 1 }),
            })}
          </li>
        )
      })}
    </ul>
  )
}

function BrandingForm({ view }: { view: Branding }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { colourLight: view.colourLight ?? '', colourDark: view.colourDark ?? '' } })
  const light = useSelector(form.store, (s) => s.values.colourLight)
  const dark = useSelector(form.store, (s) => s.values.colourDark)
  const [logo, setLogo] = useState(view.logoFileId ?? undefined)
  const [logoError, setLogoError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: getAdminBrandingQueryKey() })
    await queryClient.invalidateQueries({ queryKey: getBrandingQueryKey() })
  }
  const send = (colours: { colourLight: string; colourDark: string }, logoFileId: string | undefined) =>
    updateBranding({
      headers: { 'If-Match': `"${String(view.version)}"` },
      body: {
        colourLight: colours.colourLight.trim() || undefined,
        colourDark: colours.colourDark.trim() || undefined,
        logoFileId,
      },
      throwOnError: true,
    })
  // A refusal on its fields; a field's first problem is kept, as the server checks in BRAND_CHECKS order, the strictest
  // first.
  const refusal = (err: unknown): Refusal => {
    if (problemType(err) === PROBLEM.conflict) return intl.formatMessage(am.stale)
    const problems = (err as Problem).errors ?? []
    if (problems.length === 0) return defaultRefusal(intl, err)
    return { fields: Object.fromEntries(problems.map((p): [string, string] => [p.field, p.message]).reverse()) }
  }

  // The logo saves as soon as it is uploaded or removed, with the colours as they are in the form.
  const saveLogo = async (logoFileId: string | undefined) => {
    setBusy(true)
    setLogoError(undefined)
    try {
      await send(form.state.values, logoFileId)
      toast.show(intl.formatMessage(am.saved))
    } catch (err) {
      const answer = refusal(err)
      const message =
        typeof answer === 'string' ? answer : (answer.fields?.logoFileId ?? intl.formatMessage(am.invalid))
      setLogoError(message)
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <FileUpload
          label={intl.formatMessage(am.logo)}
          hint={intl.formatMessage(am.logoHint)}
          purpose="tenant.logo"
          owner="tenant"
          accept="image/png,image/jpeg,image/webp"
          maxBytes={512 * 1024}
          onUploaded={({ fileId }) => {
            setLogo(fileId)
            void saveLogo(fileId)
          }}
        />
        {logoError ? (
          <p role="alert" className="text-sm text-destructive">
            {logoError}
          </p>
        ) : null}
        {logo ? (
          <Button variant="outline" className="self-start" disabled={busy} onClick={() => void saveLogo(undefined)}>
            {intl.formatMessage(am.logoRemove)}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(am.logoNone)}</p>
        )}
      </div>
      <FormPage
        form={form}
        submitLabel={intl.formatMessage(am.save)}
        problemMessage={(err) => {
          void refresh()
          return refusal(err)
        }}
        onSubmit={async (value) => {
          await send(value, logo)
          toast.show(intl.formatMessage(am.saved))
          await refresh()
        }}
      >
        <FormGrid>
          <div className="flex flex-col gap-2">
            <form.AppField name="colourLight">
              {(field) => (
                <field.TextField
                  label={intl.formatMessage(am.colourLight)}
                  hint={intl.formatMessage(am.colourHint)}
                  placeholder={LIGHT_EXAMPLE}
                  spellCheck={false}
                />
              )}
            </form.AppField>
            <ContrastReport colour={light.trim()} theme="light" />
          </div>
          <div className="flex flex-col gap-2">
            <form.AppField name="colourDark">
              {(field) => (
                <field.TextField
                  label={intl.formatMessage(am.colourDark)}
                  hint={intl.formatMessage(am.colourHint)}
                  placeholder={DARK_EXAMPLE}
                  spellCheck={false}
                />
              )}
            </form.AppField>
            <ContrastReport colour={dark.trim()} theme="dark" />
          </div>
        </FormGrid>
      </FormPage>
    </div>
  )
}
