import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getWatchSettingsOptions, getWatchSettingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { saveWatchSettings } from '@/api/generated/sdk.gen'
import type { WatchSettings as Settings } from '@/api/generated/types.gen'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { RadioField } from '@/components/ui/radio-field'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/toast-context'
import { EMAIL_LABEL, nm, ns, WATCH_EMAIL_ID } from './notification-messages'

type Email = NonNullable<Settings['email']>
const EMAILS: Email[] = ['DIGEST', 'IMMEDIATE', 'OFF']
const EMAIL_HINT = { DIGEST: ns.digestHint, IMMEDIATE: ns.immediateHint, OFF: ns.offHint }

/**
 * Following memos (flow J, design E05 §4; redesign E06 §4.2): follow memos I create or act on (on by default), and the
 * email about followed memos as a daily digest (default), at once or never, each with its hint. These radios are the
 * category's email control (decision 9, E06-D8). Each change saves at once, like the switches above; a failure is a
 * toast and the choice stays as it was.
 */
export function WatchSettings({ phone = false }: { phone?: boolean }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const settings = useQuery(getWatchSettingsOptions())
  const [busy, setBusy] = useState(false)
  const autoWatch = settings.data?.autoWatch ?? true
  const email = settings.data?.email ?? 'DIGEST'

  const save = async (next: Settings) => {
    setBusy(true)
    try {
      const saved = await saveWatchSettings({ body: { autoWatch, email, ...next }, throwOnError: true })
      queryClient.setQueryData(getWatchSettingsQueryKey(), saved.data)
      toast.show(intl.formatMessage(nm.saved))
    } catch {
      toast.show(intl.formatMessage(nm.saveFailed), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="watch-settings-title" className="mt-8 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="watch-settings-title" className="text-base font-semibold">
          {intl.formatMessage(nm.watchTitle)}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {intl.formatMessage(phone ? ns.watchShort : nm.watchLead)}
        </p>
      </div>
      {settings.isPending ? (
        <LoadingState rows={2} />
      ) : settings.isError ? (
        pageStateFor(settings.error, { onRetry: () => void settings.refetch() })
      ) : (
        <div className="flex flex-col gap-5 rounded-[10px] border bg-card p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <label htmlFor="watch-auto" className="text-sm font-medium">
                {intl.formatMessage(nm.autoWatch)}
              </label>
              <span id="watch-auto-hint" className="text-xs text-muted-foreground">
                {intl.formatMessage(nm.autoWatchHint)}
              </span>
            </div>
            <Switch
              id="watch-auto"
              aria-describedby="watch-auto-hint"
              className="mt-0.5"
              checked={autoWatch}
              disabled={busy}
              onCheckedChange={(checked) => void save({ autoWatch: checked })}
            />
          </div>
          <div id={WATCH_EMAIL_ID}>
            <RadioField
              label={intl.formatMessage(nm.watchEmail)}
              name="watch-email"
              value={email}
              disabled={busy}
              onValueChange={(value) => void save({ email: value })}
              look="boxed"
              inline={!phone}
              listClassName={phone ? undefined : 'grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-2'}
              options={EMAILS.map((value) => ({
                value,
                label: intl.formatMessage(EMAIL_LABEL[value]),
                detail: intl.formatMessage(EMAIL_HINT[value]),
              }))}
            />
          </div>
        </div>
      )}
    </section>
  )
}
