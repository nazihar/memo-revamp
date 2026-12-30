import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import {
  getMyNotificationPreferencesOptions,
  getMyNotificationPreferencesQueryKey,
  getWatchSettingsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { setMyNotificationPreferences } from '@/api/generated/sdk.gen'
import type { PreferenceView } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast-context'
import { useMe } from '@/features/auth/session'
import { usePhone } from '@/lib/use-media-query'
import { categoryLabel, EMAIL_LABEL, nm, nmv, ns, nsv, WATCH_EMAIL_ID } from './notification-messages'
import { WatchSettings } from './WatchSettings'

const CHANNELS = ['IN_APP', 'EMAIL', 'PUSH'] as const
type Channel = (typeof CHANNELS)[number]

/** The board's order; a category the web does not know yet goes last, without a description. */
const ORDER = ['WORKFLOW', 'WATCHING', 'CALENDAR', 'ADMINISTRATION', 'SECURITY']
const rank = (category: string) => {
  const at = ORDER.indexOf(category)
  return at < 0 ? ORDER.length : at
}

const CHANNEL_LABEL: Record<Channel, MessageDescriptor> = {
  IN_APP: nm.channelInApp,
  EMAIL: nm.channelEmail,
  PUSH: nm.channelPhone,
}

const DESCRIPTIONS: Record<string, MessageDescriptor | undefined> = {
  WORKFLOW: ns.descWORKFLOW,
  WATCHING: ns.descWATCHING,
  CALENDAR: ns.descCALENDAR,
  ADMINISTRATION: ns.descADMINISTRATION,
  SECURITY: ns.descSECURITY,
}

const key = (category: string, channel: string) => `${category}:${channel}`

/**
 * `/me/notifications` (redesign E06 §4.2): In memo and Email per category as switches, each category with its
 * description; Security always on, locked and saying why. A switch saves at once ("Notification settings saved."); a
 * failure turns it back and says so in its row. Phone (phase 6 E04) shows while the person has a phone that gets
 * notifications; it counts the items in memo, so a category that is off there is off on the phone. Memos you follow take their email from the radios below (decision 9,
 * E06-D8): their Email cell leads there. On phones, one card per category.
 */
export function NotificationPreferencesPage() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toast = useToast()
  const phone = usePhone()
  const me = useMe()
  const prefs = useQuery(getMyNotificationPreferencesOptions())
  const watch = useQuery(getWatchSettingsOptions())
  // A switch shows its new value while it saves; a failure drops it, so the switch turns back.
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})

  const categories = [...new Set((prefs.data ?? []).map((p) => p.category))].sort((a, b) => rank(a) - rank(b))
  const find = (category: string, channel: string): PreferenceView | undefined =>
    prefs.data?.find((p) => p.category === category && p.channel === channel)
  const channels = CHANNELS.filter((channel) => channel !== 'PUSH' || prefs.data?.some((p) => p.channel === channel))
  const enabled = (category: string, channel: Channel) =>
    pending[key(category, channel)] ?? find(category, channel)?.enabled ?? true
  const mandatory = (category: string) => find(category, 'IN_APP')?.mandatory ?? false
  const change = async (category: string, channel: Channel, enabled: boolean) => {
    const k = key(category, channel)
    setPending((p) => ({ ...p, [k]: enabled }))
    setFailed((f) => ({ ...f, [category]: false }))
    try {
      const updated = await setMyNotificationPreferences({ body: [{ category, channel, enabled }], throwOnError: true })
      queryClient.setQueryData(getMyNotificationPreferencesQueryKey(), updated.data)
      toast.show(intl.formatMessage(nm.saved))
    } catch {
      setFailed((f) => ({ ...f, [category]: true }))
    } finally {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([at]) => at !== k)))
    }
  }
  const channelLabel = (channel: Channel) => intl.formatMessage(CHANNEL_LABEL[channel])
  const lead = me.data?.email
    ? intl.formatMessage(nsv.emailsGoTo, { email: me.data.email })
    : intl.formatMessage(ns.savesAsYouGo)

  /** One channel's control: a switch, or for Memos you follow's email the way to the radios that decide it. */
  const control = (category: string, channel: Channel): ReactNode => {
    if (category === 'WATCHING' && channel === 'EMAIL') {
      const choice = intl.formatMessage(EMAIL_LABEL[watch.data?.email ?? 'DIGEST'])
      return (
        <Button
          variant="link"
          // Shrinks and wraps beside its channel name on a 320 px card (WCAG 1.4.10); the kit's Button never shrinks.
          className="min-w-0 shrink text-sm whitespace-normal"
          onClick={() => {
            const group = document.getElementById(WATCH_EMAIL_ID)
            group?.querySelector<HTMLElement>('[data-checked]')?.focus()
          }}
        >
          {intl.formatMessage(nsv.watchEmailCell, { choice })}
        </Button>
      )
    }
    const pref = find(category, channel)
    const locked = pref?.mandatory ?? false
    const notInMemo = channel === 'PUSH' && !enabled(category, 'IN_APP')
    return (
      <Switch
        aria-label={intl.formatMessage(nmv.prefCell, {
          category: categoryLabel(intl, category),
          channel: channelLabel(channel),
        })}
        aria-describedby={
          [locked ? `pref-${category}-hint` : undefined, failed[category] ? `pref-${category}-error` : undefined]
            .filter(Boolean)
            .join(' ') || undefined
        }
        checked={enabled(category, channel) && !notInMemo}
        disabled={locked || notInMemo}
        onCheckedChange={(checked) => void change(category, channel, checked)}
      />
    )
  }

  /** The category's name, lock and description and, after a failed save, the refusal. */
  const heading = (category: string, Tag: 'span' | 'h2') => {
    const description = DESCRIPTIONS[category]
    return (
      <>
        <Tag className="flex items-center gap-1.5 text-sm font-medium">
          {categoryLabel(intl, category)}
          {mandatory(category) ? <Lock aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
        </Tag>
        {description ? (
          <span className="block text-xs leading-4 text-muted-foreground">{intl.formatMessage(description)}</span>
        ) : null}
        {mandatory(category) ? (
          <span id={`pref-${category}-hint`} className="block text-xs leading-4 text-muted-foreground">
            {intl.formatMessage(nm.mandatory)}
          </span>
        ) : null}
        {failed[category] ? (
          // The look of the kit's field error (owner feedback 2026-12-19), named by the category's switches.
          <span id={`pref-${category}-error`} role="alert" className="block text-xs font-medium text-destructive">
            {intl.formatMessage(nm.saveFailed)}
          </span>
        ) : null}
      </>
    )
  }

  // The kit's table parts on DataTable's card, no header fill (owner feedback 2026-12-19).
  const table = (
    <div className="rounded-lg border bg-card">
      <Table>
        <caption className="sr-only">{intl.formatMessage(nm.prefsCaption)}</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="px-4">
              {intl.formatMessage(nm.colCategory)}
            </TableHead>
            {channels.map((channel) => (
              <TableHead key={channel} scope="col" className="w-40 px-4 text-center">
                {channelLabel(channel)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {categories.map((category) => (
            <TableRow key={category} className="hover:bg-transparent">
              <TableRowHead className="px-4 py-3 font-normal">
                <span className="flex flex-col gap-0.5">{heading(category, 'span')}</span>
              </TableRowHead>
              {channels.map((channel) => (
                <TableCell key={channel} className="px-4 py-3 text-center">
                  {control(category, channel)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
  const cards = (
    <div className="flex flex-col gap-3">
      {categories.map((category) => (
        <section key={category} className="flex flex-col gap-2 rounded-[10px] border bg-card p-4">
          <div className="flex flex-col gap-0.5">{heading(category, 'h2')}</div>
          {channels.map((channel) => (
            <div key={channel} className="flex min-h-11 items-center justify-between gap-3 border-t pt-2">
              <span className="text-sm">{channelLabel(channel)}</span>
              {control(category, channel)}
            </div>
          ))}
        </section>
      ))}
    </div>
  )

  return (
    <section aria-labelledby="prefs-title">
      <PageHeader
        title={<span id="prefs-title">{intl.formatMessage(nm.prefsTitle)}</span>}
        description={intl.formatMessage(nm.prefsLead)}
      />
      <section aria-labelledby="prefs-kinds" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="prefs-kinds" className={phone ? 'sr-only' : 'text-base font-semibold'}>
            {intl.formatMessage(ns.byKind)}
          </h2>
          <p className="text-sm text-muted-foreground">{lead}</p>
        </div>
        {channels.includes('PUSH') ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(ns.phoneNote)}</p>
        ) : null}
        {prefs.isPending ? (
          <LoadingState rows={5} />
        ) : prefs.isError ? (
          pageStateFor(prefs.error, { onRetry: () => void prefs.refetch() })
        ) : phone ? (
          cards
        ) : (
          table
        )}
      </section>
      <WatchSettings phone={phone} />
    </section>
  )
}
