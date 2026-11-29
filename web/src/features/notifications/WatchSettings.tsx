import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getWatchSettingsOptions, getWatchSettingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { saveWatchSettings } from '@/api/generated/sdk.gen'
import type { WatchSettings as Settings } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/toast-context'
import { nm } from './notification-messages'

type Email = NonNullable<Settings['email']>
const EMAILS: Email[] = ['DIGEST', 'IMMEDIATE', 'OFF']
const EMAIL_LABEL = { DIGEST: nm.watchEmailDIGEST, IMMEDIATE: nm.watchEmailIMMEDIATE, OFF: nm.watchEmailOFF }

/**
 * Following memos (flow J, design E05 §4): follow memos I create or act on (on by default), and email about followed
 * memos as a daily digest (default), at once or never. Each change saves at once, like the channels above.
 */
export function WatchSettings() {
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
    <section aria-labelledby="watch-settings-title" className="mt-8">
      <h2 id="watch-settings-title" className="text-base font-semibold">
        {intl.formatMessage(nm.watchTitle)}
      </h2>
      <p className="mt-1 mb-4 max-w-prose text-sm text-muted-foreground">{intl.formatMessage(nm.watchLead)}</p>
      {settings.isPending ? (
        <LoadingState rows={2} />
      ) : settings.isError ? (
        <ErrorState onRetry={() => void settings.refetch()} />
      ) : (
        <div className="flex flex-col gap-6 rounded-md border bg-card p-4">
          <div className="flex items-start gap-3">
            <Switch
              id="watch-auto"
              aria-describedby="watch-auto-hint"
              className="mt-0.5"
              checked={autoWatch}
              disabled={busy}
              onCheckedChange={(checked) => void save({ autoWatch: checked })}
            />
            <div className="flex flex-col gap-0.5">
              <label htmlFor="watch-auto" className="text-sm font-medium">
                {intl.formatMessage(nm.autoWatch)}
              </label>
              <span id="watch-auto-hint" className="text-xs text-muted-foreground">
                {intl.formatMessage(nm.autoWatchHint)}
              </span>
            </div>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend id="watch-email" className="mb-2 text-sm font-medium">
              {intl.formatMessage(nm.watchEmail)}
            </legend>
            <RadioGroup
              aria-labelledby="watch-email"
              name="watch-email"
              value={email}
              disabled={busy}
              onValueChange={(value: Email) => void save({ email: value })}
            >
              {EMAILS.map((value) => (
                <label key={value} className="flex items-center gap-3 py-1 text-sm">
                  <RadioGroupItem value={value} />
                  <span>{intl.formatMessage(EMAIL_LABEL[value])}</span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
        </div>
      )}
    </section>
  )
}
