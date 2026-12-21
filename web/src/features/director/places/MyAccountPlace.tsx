import { Link } from '@tanstack/react-router'
import { useEffect, useId, useSyncExternalStore, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import type { DirectorMode } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { ENDONYMS, localeMessages } from '@/components/shell/locale-menu'
import { themeMessages } from '@/components/shell/theme-menu'
import { useMe } from '@/features/auth/session'
import { MfaSection, PasswordSection, SessionsSection } from '@/features/me/MySecurityPage'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { useLocale } from '@/i18n/LocaleProvider'
import { availableLocales, formattingLocale } from '@/i18n/locales'
import { cn } from '@/lib/utils'
import { THEMES, useTheme } from '@/theme/ThemeProvider'
import { useChooseDirectorMode, useDirectorMode } from '../mode'
import { dm } from './messages'

type Choice = DirectorMode['choice']

const CHOICES: readonly {
  value: Choice
  label: MessageDescriptor
  hint: MessageDescriptor
  saved: MessageDescriptor
}[] = [
  { value: 'ON', label: dm.looksOn, hint: dm.looksOnHint, saved: dm.savedOn },
  { value: 'OFF', label: dm.looksOff, hint: dm.looksOffHint, saved: dm.savedOff },
  { value: 'AUTO', label: dm.looksAuto, hint: dm.looksAutoHint, saved: dm.savedAuto },
]

/**
 * The saved line, kept outside the place: choosing the full app (or director mode from the full app) mounts the place
 * again in the other frame, and the line follows it there. It goes when the place is left.
 */
const said = { text: undefined as string | undefined, clearing: 0, listeners: new Set<() => void>() }

function setSaid(text: string | undefined) {
  said.text = text
  for (const listener of said.listeners) listener()
}

function useSaid(): string | undefined {
  const text = useSyncExternalStore(
    (listener) => {
      said.listeners.add(listener)
      return () => {
        said.listeners.delete(listener)
      }
    },
    () => said.text,
  )
  // Mounting again in the other frame keeps the line; leaving the place clears it.
  useEffect(() => {
    window.clearTimeout(said.clearing)
    return () => {
      said.clearing = window.setTimeout(() => {
        setSaid(undefined)
      }, 0)
    }
  }, [])
  return text
}

/** Focus back on the chosen card when the switch left it nowhere (the place mounted again in the other frame). */
function refocusChoice() {
  window.requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    document.querySelector<HTMLInputElement>('input[name="director-mode"]:checked')?.focus()
  })
}

const CARD = 'flex flex-col gap-3 rounded-xl border bg-card p-5 text-card-foreground max-sm:p-4'

/**
 * "How memo looks for you" (board D6): three radio cards; choosing saves at once (`PUT /me/director-mode`) and says so
 * in a status line, and the frame follows without a reload. "Let memo choose" is offered only where memo would choose
 * director mode; for someone else it is the full app's own default.
 */
function HowMemoLooks() {
  const intl = useIntl()
  const titleId = useId()
  const mode = useDirectorMode()
  const choose = useChooseDirectorMode()
  const text = useSaid()
  // Without a default of director mode, AUTO is the full app: it shows as that choice.
  const current = mode.data?.choice === 'AUTO' && !mode.data.byDefault ? 'OFF' : mode.data?.choice
  const offered = CHOICES.filter((c) => c.value !== 'AUTO' || mode.data?.byDefault)
  const pick = (choice: (typeof CHOICES)[number]) => {
    setSaid(undefined)
    // Not mutate's own callbacks: they do not run once the switch has mounted the place again in the other frame.
    choose.mutateAsync({ body: { choice: choice.value } }).then(
      () => {
        setSaid(intl.formatMessage(choice.saved))
        refocusChoice()
      },
      () => {
        setSaid(intl.formatMessage(dm.saveFailed))
        refocusChoice()
      },
    )
  }
  return (
    <section aria-labelledby={titleId} className={CARD}>
      <fieldset className="flex flex-col gap-2.5" disabled={choose.isPending || !mode.data}>
        <legend id={titleId} className="mb-2.5 text-lg font-semibold">
          {intl.formatMessage(dm.looksTitle)}
        </legend>
        {offered.map((c) => {
          const checked = current === c.value
          return (
            <label
              key={c.value}
              className={cn(
                'flex min-h-12 cursor-pointer items-start gap-3 rounded-[10px] border p-3.5',
                checked && 'border-foreground bg-accent',
              )}
            >
              <input
                type="radio"
                name="director-mode"
                value={c.value}
                checked={checked}
                onChange={() => {
                  pick(c)
                }}
                className="mt-1 size-5 shrink-0 accent-primary"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-base font-medium">{intl.formatMessage(c.label)}</span>
                <span className="text-sm text-text-2">{intl.formatMessage(c.hint)}</span>
              </span>
            </label>
          )
        })}
      </fieldset>
      <p role="status" className="min-h-6 text-base text-status-ok-fg">
        {text}
      </p>
    </section>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

function YourDetails() {
  const intl = useIntl()
  const me = useMe()
  return (
    <Card title={intl.formatMessage(dm.detailsTitle)}>
      <dl className="flex flex-col text-base">
        <div className="flex gap-4 border-t border-hover py-2 max-sm:flex-col max-sm:gap-0.5">
          <dt className="w-32 text-muted-foreground">{intl.formatMessage(dm.name)}</dt>
          <dd>{me.data?.displayName}</dd>
        </div>
        <div className="flex gap-4 border-t border-hover py-2 max-sm:flex-col max-sm:gap-0.5">
          <dt className="w-32 text-muted-foreground">{intl.formatMessage(dm.email)}</dt>
          <dd className="break-all">{me.data?.email}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.detailsNote)}</p>
    </Card>
  )
}

/** A row of choices as radio buttons with their words, visible rather than in a menu (board D6). */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string; lang?: string }[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-base font-medium">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-base font-medium',
              o.value === value && 'border-foreground bg-accent',
            )}
          >
            <input
              type="radio"
              name={id}
              value={o.value}
              checked={o.value === value}
              onChange={() => {
                onChange(o.value)
              }}
              className="size-4 accent-primary"
            />
            <span lang={o.lang}>{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

function LanguageAndTheme() {
  const intl = useIntl()
  const { locale, setLocale } = useLocale()
  const { theme, setTheme } = useTheme()
  return (
    <Card title={intl.formatMessage(dm.languageTheme)}>
      <Segmented
        label={intl.formatMessage(localeMessages.label)}
        value={locale}
        options={availableLocales().map((l) => ({ value: l, label: ENDONYMS[l], lang: formattingLocale(l) }))}
        onChange={setLocale}
      />
      <Segmented
        label={intl.formatMessage(themeMessages.label)}
        value={theme}
        options={THEMES.map((t) => ({ value: t, label: intl.formatMessage(themeMessages[t]) }))}
        onChange={setTheme}
      />
    </Card>
  )
}

function Account() {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={intl.formatMessage(dm.accountTitle)}
        description={intl.formatMessage(dm.accountLead)}
        className="mb-0"
      />
      <HowMemoLooks />
      <YourDetails />
      <PasswordSection />
      <MfaSection />
      <SessionsSection />
      <LanguageAndTheme />
      <Link
        to="/me/notifications"
        className="inline-flex min-h-11 w-fit items-center text-base font-medium underline underline-offset-4"
      >
        {intl.formatMessage(dm.notificationSettings)}
      </Link>
    </div>
  )
}

/**
 * My account (Phase 5 E08 T4, board D6): How memo looks for you first, then the security page's own sections (E03 §11:
 * the password, two-step sign-in with its recovery codes, the signed-in devices), the person's details, Language and
 * Theme as visible choices, and Notification settings.
 */
export function MyAccountPlace() {
  return (
    <CatalogueGate parts={['director', 'mySecurity', 'signIn']}>
      <Account />
    </CatalogueGate>
  )
}
