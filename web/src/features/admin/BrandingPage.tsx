import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { CSSProperties } from 'react'
import { useIntl } from 'react-intl'
import {
  getAdminBrandingOptions,
  getAdminBrandingQueryKey,
  getBrandingQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { updateBranding } from '@/api/generated/sdk.gen'
import type { Branding } from '@/api/generated/types.gen'
import { SaveBarForm } from '@/components/admin/SaveBar'
import { FileUpload } from '@/components/page/FileUpload'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAppForm } from '@/components/ui/form'
import { BRAND_CHECKS, brandFitsPrimary, contrast, isColour, PRIMARY_TEXT } from '@/lib/contrast'
import { cn } from '@/lib/utils'
import { logoUrl } from './branding'
import { SettingsCard } from './SettingsCard'
import { sm, smv } from './settings-messages'

type Theme = 'light' | 'dark'

/** The default colours, as examples of the format. */
const EXAMPLE: Record<Theme, string> = { light: '#1f4e8c', dark: '#8db2ea' }

/** Each theme's page and its neutral primary (tokens.css), for the preview. */
const THEME: Record<Theme, { page: string; text: string; muted: string; primary: string }> = {
  light: { page: '#ffffff', text: '#0a0a0a', muted: '#6d6d6d', primary: '#171717' },
  dark: { page: '#09090b', text: '#fafafa', muted: '#a1a1aa', primary: '#fafafa' },
}

/** What each contrast check is about (`BRAND_CHECKS`, D9): text on the colour, links on the page, the sidebar. */
const USE_LABEL = { button: sm.contrastButton, page: sm.contrastPage, panel: sm.contrastPanel } as const

interface Values {
  colourLight: string
  colourDark: string
  logoFileId: string
}

/** Whether a typed colour passes every check of its theme (the server refuses it otherwise). */
function readable(colour: string, theme: Theme): boolean {
  return BRAND_CHECKS[theme].every(({ against, minimum }) => contrast(colour, against) >= minimum)
}

/** `/admin/branding` (design E07 §4.8): the logo and the two theme colours with three contrast checks and a preview. */
export function BrandingPage() {
  const intl = useIntl()
  const branding = useQuery(getAdminBrandingOptions())
  return (
    <section aria-labelledby="branding-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="branding-title">{intl.formatMessage(sm.brandingTitle)}</span>}
        description={intl.formatMessage(sm.brandingLead)}
        className="mb-0"
      />
      {branding.isPending ? (
        <LoadingState rows={3} />
      ) : branding.isError ? (
        <ErrorState error={branding.error} onRetry={() => void branding.refetch()} />
      ) : (
        <BrandingForm key={branding.data.version} view={branding.data} />
      )}
    </section>
  )
}

/** The three checks of a theme's colour, as the person types (`lib/contrast`, the server's rule). */
function ContrastReport({ colour, theme }: { colour: string; theme: Theme }) {
  const intl = useIntl()
  if (!isColour(colour)) return null
  return (
    <ul
      className="flex flex-col gap-1.5 text-xs"
      aria-label={intl.formatMessage(sm[theme === 'light' ? 'colourLight' : 'colourDark'])}
    >
      {BRAND_CHECKS[theme].map(({ use, against, minimum }) => {
        const ratio = contrast(colour, against)
        const ok = ratio >= minimum
        return (
          <li key={use} className="flex flex-wrap items-center gap-2">
            <span className="min-w-36">{intl.formatMessage(USE_LABEL[use])}</span>
            <Badge tone={ok ? 'ok' : 'danger'}>{intl.formatMessage(ok ? sm.contrastOk : sm.contrastLow)}</Badge>
            <span className="text-muted-foreground">
              {intl.formatMessage(smv.contrast, {
                ratio: intl.formatNumber(ratio, { maximumFractionDigits: 2 }),
                minimum: intl.formatNumber(minimum, { maximumFractionDigits: 1 }),
              })}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The sign-in tile in one theme with the colour as it would apply: a colour that fails its button check leaves the
 * neutral primary, as `BrandingApplier` does. The colours are custom properties on the element's style object, which
 * the CSP allows (no style attribute in the markup).
 */
function Preview({ theme, colour, organisation }: { theme: Theme; colour: string; organisation: string }) {
  const intl = useIntl()
  const t = THEME[theme]
  const brand = brandFitsPrimary(colour, theme) ? colour : t.primary
  const style = {
    '--preview-page': t.page,
    '--preview-text': t.text,
    '--preview-muted': t.muted,
    '--preview-brand': brand,
    '--preview-on-brand': PRIMARY_TEXT[theme],
  } as CSSProperties
  const label = intl.formatMessage(theme === 'light' ? sm.previewLight : sm.previewDark)
  return (
    <figure className="m-0 flex min-w-0 flex-1 flex-col gap-2">
      <div
        style={style}
        aria-hidden="true"
        className="flex flex-col gap-3 rounded-lg border bg-(--preview-page) p-4 text-(--preview-text)"
      >
        <span className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-(--preview-brand) text-sm font-bold text-(--preview-on-brand)">
            {organisation.slice(0, 1).toLocaleUpperCase()}
          </span>
          <span className="truncate text-sm font-semibold">{organisation}</span>
        </span>
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-(--preview-brand) underline underline-offset-2">
            {intl.formatMessage(sm.previewForgot)}
          </span>
          <span className="inline-flex h-8 items-center rounded-md bg-(--preview-brand) px-3 text-sm font-medium text-(--preview-on-brand)">
            {intl.formatMessage(sm.previewSignIn)}
          </span>
        </span>
      </div>
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  )
}

function BrandingForm({ view }: { view: Branding }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const saved: Values = {
    colourLight: view.colourLight ?? '',
    colourDark: view.colourDark ?? '',
    logoFileId: view.logoFileId ?? '',
  }
  const form = useAppForm<Values>({ defaultValues: saved })
  const light = useSelector(form.store, (s) => s.values.colourLight.trim())
  const dark = useSelector(form.store, (s) => s.values.colourDark.trim())

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: getAdminBrandingQueryKey() })
    await queryClient.invalidateQueries({ queryKey: getBrandingQueryKey() })
  }

  const colourCheck = (theme: Theme) => ({
    onDynamic: ({ value }: { value: string }) => {
      const colour = value.trim()
      if (!colour) return undefined
      if (!isColour(colour)) return intl.formatMessage(sm.colourFormat)
      return readable(colour, theme)
        ? undefined
        : intl.formatMessage(theme === 'light' ? sm.colourLowLight : sm.colourLowDark)
    },
  })

  const tooHard = (colour: string, theme: Theme) => isColour(colour) && !readable(colour, theme)

  return (
    <SaveBarForm
      form={form}
      label={intl.formatMessage(sm.brandingBar)}
      note={intl.formatMessage(sm.brandingNote)}
      warning={tooHard(light, 'light') || tooHard(dark, 'dark') ? intl.formatMessage(sm.brandingWarn) : undefined}
      onReload={refresh}
      onSaved={refresh}
      onSave={(value) =>
        updateBranding({
          headers: { 'If-Match': `"${String(view.version)}"` },
          body: {
            colourLight: value.colourLight.trim() || undefined,
            colourDark: value.colourDark.trim() || undefined,
            logoFileId: value.logoFileId || undefined,
          },
          throwOnError: true,
        })
      }
    >
      <SettingsCard title={intl.formatMessage(sm.logo)} description={intl.formatMessage(sm.logoLead)}>
        <form.Field name="logoFileId">
          {(field) => {
            const logo = field.state.value
            const current = logo !== '' && logo === saved.logoFileId && view.logoVersion ? view.logoVersion : undefined
            return (
              <div className="flex flex-col gap-3">
                {current ? (
                  <div className="flex flex-wrap gap-3">
                    {(['light', 'dark'] as const).map((theme) => (
                      <span
                        key={theme}
                        className={cn(
                          'flex h-16 min-w-48 items-center justify-center rounded-lg border px-4',
                          theme === 'dark' ? 'dark bg-background' : 'bg-white',
                        )}
                      >
                        <img
                          src={logoUrl(current)}
                          alt={intl.formatMessage(theme === 'light' ? sm.logoOnLight : sm.logoOnDark)}
                          className="max-h-10 max-w-40 object-contain"
                        />
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{intl.formatMessage(logo ? sm.logoNew : sm.logoNone)}</p>
                )}
                <FileUpload
                  label={intl.formatMessage(sm.logoUpload)}
                  hint={intl.formatMessage(sm.logoHint)}
                  purpose="tenant.logo"
                  owner="tenant"
                  accept="image/png,image/jpeg,image/webp"
                  maxBytes={512 * 1024}
                  onUploaded={({ fileId }) => {
                    field.handleChange(fileId)
                  }}
                />
                {logo ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start"
                    onClick={() => {
                      field.handleChange('')
                    }}
                  >
                    {intl.formatMessage(sm.logoRemove)}
                  </Button>
                ) : null}
              </div>
            )
          }}
        </form.Field>
      </SettingsCard>

      <SettingsCard title={intl.formatMessage(sm.colours)} description={intl.formatMessage(sm.coloursLead)}>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <form.AppField name="colourLight" validators={colourCheck('light')}>
              {(field) => (
                <field.TextField
                  label={intl.formatMessage(sm.colourLight)}
                  optional
                  hint={intl.formatMessage(sm.colourHint)}
                  placeholder={EXAMPLE.light}
                  spellCheck={false}
                  autoComplete="off"
                  dir="ltr"
                  controlClassName="w-36 font-mono"
                />
              )}
            </form.AppField>
            <ContrastReport colour={light} theme="light" />
          </div>
          <div className="flex flex-col gap-3">
            <form.AppField name="colourDark" validators={colourCheck('dark')}>
              {(field) => (
                <field.TextField
                  label={intl.formatMessage(sm.colourDark)}
                  optional
                  hint={intl.formatMessage(sm.colourHint)}
                  placeholder={EXAMPLE.dark}
                  spellCheck={false}
                  autoComplete="off"
                  dir="ltr"
                  controlClassName="w-36 font-mono"
                />
              )}
            </form.AppField>
            <ContrastReport colour={dark} theme="dark" />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title={intl.formatMessage(sm.preview)}>
        <div className="flex flex-wrap gap-4">
          <Preview theme="light" colour={light} organisation={view.organisation} />
          <Preview theme="dark" colour={dark} organisation={view.organisation} />
        </div>
      </SettingsCard>
    </SaveBarForm>
  )
}
