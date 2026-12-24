import { useQuery } from '@tanstack/react-query'
import { Check, RefreshCw, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { defineMessages, useIntl, type IntlShape, type MessageDescriptor, type NoMessageValues } from 'react-intl'
import { getPlatformHealthOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ComponentHealth, PlatformHealth } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/*
 * Platform status on the operator console, `/platform/status` (ADR-0016 amendment 2026-12-12; the page of redesign E06
 * T9, design §4.6, the `Status` and `StatusPhone` boards, moved from the user app's `/status`): the overall state in
 * words, then every service with what it does and what stops for users while it is not working. The page shows only
 * what `GET /platform/health` answers (names and three states); every description is the web's copy (threat model).
 * Its words keep their `health.*` ids, in the console's catalogue part.
 */

type NoValues = NoMessageValues

const messages = defineMessages<{
  title: NoValues
  lead: NoValues
  loading: NoValues
  unreachable: NoValues
  overall: NoValues
  services: NoValues
  checkedAt: { time: string }
  checkAgain: NoValues
  upTitle: NoValues
  upText: NoValues
  degradedTitle: NoValues
  degradedText: NoValues
  degradedList: { services: string }
  downTitle: NoValues
  downText: NoValues
  downList: { services: string }
  working: NoValues
  notWorking: NoValues
  notSetUp: NoValues
}>({
  title: { id: 'health.title', defaultMessage: 'Platform status' },
  lead: { id: 'health.lead', defaultMessage: 'Whether every part of the platform is working.' },
  loading: { id: 'health.loading', defaultMessage: 'Checking platform status…' },
  unreachable: { id: 'health.unreachable', defaultMessage: 'The platform could not be reached.' },
  overall: { id: 'health.overall', defaultMessage: 'Overall' },
  services: { id: 'health.services', defaultMessage: 'Services' },
  checkedAt: { id: 'health.checkedAt', defaultMessage: 'Last checked {time}' },
  checkAgain: { id: 'health.checkAgain', defaultMessage: 'Check again' },
  upTitle: { id: 'health.banner.up.title', defaultMessage: 'Everything is working' },
  upText: { id: 'health.banner.up.text', defaultMessage: 'Every service of the platform is up.' },
  degradedTitle: { id: 'health.banner.degraded.title', defaultMessage: 'Some services are not working' },
  // For operators: what users cannot do, never "you can keep working" (ADR-0016 amendment 2026-12-12).
  degradedText: {
    id: 'health.banner.degraded.text',
    defaultMessage: 'Users cannot do everything; see below what stops.',
  },
  degradedList: {
    id: 'health.banner.degraded.list',
    defaultMessage: 'Not working: {services}. Users cannot do everything; see below what stops.',
  },
  downTitle: { id: 'health.banner.down.title', defaultMessage: 'The service is not working' },
  downText: { id: 'health.banner.down.text', defaultMessage: 'Users cannot open or save anything.' },
  downList: {
    id: 'health.banner.down.list',
    defaultMessage: 'Not working: {services}. Users cannot open or save anything.',
  },
  working: { id: 'health.state.up', defaultMessage: 'Working' },
  notWorking: { id: 'health.state.down', defaultMessage: 'Not working' },
  notSetUp: { id: 'health.state.disabled', defaultMessage: 'Not set up on this server' },
})

/**
 * Each known service: its name, what it does, what stops while it is down and, where that differs, what changes while
 * it is not set up on this server.
 */
const services = {
  database: defineMessages({
    name: { id: 'health.component.database', defaultMessage: 'Database' },
    what: { id: 'health.component.database.what', defaultMessage: 'Memos, tasks and every record' },
    impact: { id: 'health.component.database.impact', defaultMessage: 'Nothing can be opened or saved.' },
  }),
  objectStorage: defineMessages({
    name: { id: 'health.component.objectStorage', defaultMessage: 'Object storage' },
    what: {
      id: 'health.component.objectStorage.what',
      defaultMessage: 'Documents, attachments and final records',
    },
    impact: {
      id: 'health.component.objectStorage.impact',
      defaultMessage: 'Files cannot be opened or uploaded.',
    },
  }),
  documentServer: defineMessages({
    name: { id: 'health.component.documentServer', defaultMessage: 'Document server' },
    what: {
      id: 'health.component.documentServer.what',
      defaultMessage: 'Reading and editing documents in the browser',
    },
    impact: {
      id: 'health.component.documentServer.impact',
      defaultMessage: 'Documents cannot be opened or edited in the browser. Users can still download them.',
    },
  }),
  malwareScanner: defineMessages({
    name: { id: 'health.component.malwareScanner', defaultMessage: 'Malware scanner' },
    what: { id: 'health.component.malwareScanner.what', defaultMessage: 'Checks every uploaded file' },
    impact: {
      id: 'health.component.malwareScanner.impact',
      defaultMessage: 'Files cannot be uploaded until it is back. Files already uploaded still open.',
    },
  }),
  mail: defineMessages({
    name: { id: 'health.component.mail', defaultMessage: 'Mail' },
    what: { id: 'health.component.mail.what', defaultMessage: 'Email notifications' },
    impact: {
      id: 'health.component.mail.impact',
      defaultMessage: 'Emails wait and are sent when it is back. Notifications still show in memo.',
    },
    off: {
      id: 'health.component.mail.off',
      defaultMessage: 'No email is sent; notifications show in memo only.',
    },
  }),
} satisfies Record<string, { name: MessageDescriptor; what: MessageDescriptor; impact: MessageDescriptor }>

type ServiceName = keyof typeof services

/** Unknown component names (a newer backend) are shown as sent, without a description. */
function isServiceName(name: string): name is ServiceName {
  return Object.hasOwn(services, name)
}

function serviceName(intl: IntlShape, name: string): string {
  return isServiceName(name) ? intl.formatMessage(services[name].name) : name
}

/**
 * The backend answers 503 with the same body when the platform is DOWN (and it can still read the operator's session);
 * show it instead of a generic error.
 */
function isHealth(value: unknown): value is PlatformHealth {
  return typeof value === 'object' && value !== null && 'status' in value && 'components' in value
}

export function PlatformStatusPage() {
  const intl = useIntl()
  const query = useQuery({ ...getPlatformHealthOptions(), refetchInterval: 15_000 })
  // The latest answer wins: after a failed check, the 503's body (or nothing when unreachable), not the last success.
  const health = query.isError ? (isHealth(query.error) ? query.error : undefined) : query.data

  return (
    <section aria-labelledby="health-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="health-title">{intl.formatMessage(messages.title)}</span>}
        description={intl.formatMessage(messages.lead)}
        actions={
          query.isPending ? undefined : (
            <>
              {health ? (
                <span className="text-meta text-muted-foreground">
                  <time dateTime={health.checkedAt}>
                    {intl.formatMessage(messages.checkedAt, {
                      time: intl.formatTime(health.checkedAt, { timeStyle: 'medium' }),
                    })}
                  </time>
                </span>
              ) : null}
              <Button
                variant="outline"
                aria-busy={query.isFetching}
                onClick={() => {
                  void query.refetch()
                }}
              >
                <RefreshCw aria-hidden="true" className={cn(query.isFetching && 'motion-safe:animate-spin')} />
                {intl.formatMessage(messages.checkAgain)}
              </Button>
            </>
          )
        }
      />
      {query.isPending && (
        <p role="status" className="text-muted-foreground">
          {intl.formatMessage(messages.loading)}
        </p>
      )}
      {!query.isPending && !health && (
        <p role="alert" className="text-status-danger-fg">
          {intl.formatMessage(messages.unreachable)}
        </p>
      )}
      {health && <HealthDetails health={health} />}
    </section>
  )
}

const banners: Record<
  PlatformHealth['status'],
  { icon: LucideIcon; title: MessageDescriptor; text: MessageDescriptor; list?: MessageDescriptor; look: string }
> = {
  UP: {
    icon: Check,
    title: messages.upTitle,
    text: messages.upText,
    look: 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
  },
  DEGRADED: {
    icon: TriangleAlert,
    title: messages.degradedTitle,
    text: messages.degradedText,
    list: messages.degradedList,
    look: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
  },
  DOWN: {
    icon: X,
    title: messages.downTitle,
    text: messages.downText,
    list: messages.downList,
    look: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
  },
}

/** The overall state in words; when a service is down, the banner names it. */
function Banner({ health }: { health: PlatformHealth }) {
  const intl = useIntl()
  const banner = banners[health.status]
  const down = health.components.filter((c) => c.status === 'DOWN').map((c) => serviceName(intl, c.name))
  const text =
    banner.list && down.length > 0
      ? intl.formatMessage(banner.list, { services: intl.formatList(down, { type: 'conjunction' }) })
      : intl.formatMessage(banner.text)
  const Icon = banner.icon
  return (
    <div
      role="status"
      aria-label={intl.formatMessage(messages.overall)}
      data-status={health.status}
      className={cn('flex items-center gap-3.5 rounded-[10px] border p-4', banner.look)}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background">
        <Icon className="size-5" strokeWidth={2.5} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <strong className="text-base font-semibold">{intl.formatMessage(banner.title)}</strong>
        <span className="text-meta">{text}</span>
      </span>
    </div>
  )
}

const states: Record<ComponentHealth['status'], { tone: Tone; label: MessageDescriptor }> = {
  UP: { tone: 'ok', label: messages.working },
  DOWN: { tone: 'danger', label: messages.notWorking },
  DISABLED: { tone: 'neutral', label: messages.notSetUp },
}

/** What stops: while down, the service's impact; while not set up, its own line where it has one. */
function stopsLine(name: string, status: ComponentHealth['status']): MessageDescriptor | null {
  if (status === 'UP' || !isServiceName(name)) return null
  const service: { impact: MessageDescriptor; off?: MessageDescriptor } = services[name]
  return status === 'DISABLED' ? (service.off ?? service.impact) : service.impact
}

function HealthDetails({ health }: { health: PlatformHealth }) {
  const intl = useIntl()
  return (
    <>
      <Banner health={health} />
      <section aria-labelledby="health-services" className="flex flex-col gap-2">
        <h2 id="health-services" className="text-base font-semibold">
          {intl.formatMessage(messages.services)}
        </h2>
        {/* A list of terms: each service's name, what it does, its state in words and what stops. */}
        <dl className="grid gap-px overflow-hidden rounded-[10px] border bg-hover text-card-foreground lg:grid-cols-2">
          {health.components.map((c) => {
            const state = states[c.status]
            const stops = stopsLine(c.name, c.status)
            return (
              <div
                key={c.name}
                data-status={c.status}
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-4 gap-y-0.5 px-4 py-3',
                  // The lines between the services are the list's own ground showing through.
                  'lg:last:odd:col-span-2',
                  c.status === 'DOWN' ? 'bg-muted' : 'bg-card',
                )}
              >
                <dt className="col-start-1 row-start-1 text-sm font-medium">{serviceName(intl, c.name)}</dt>
                {isServiceName(c.name) ? (
                  <dd className="col-start-1 row-start-2 text-xs text-muted-foreground">
                    {intl.formatMessage(services[c.name].what)}
                  </dd>
                ) : null}
                <dd className="col-start-2 row-span-3 row-start-1">
                  <Badge tone={state.tone}>{intl.formatMessage(state.label)}</Badge>
                </dd>
                {stops ? (
                  <dd className="col-start-1 row-start-3 text-meta text-text-1">{intl.formatMessage(stops)}</dd>
                ) : null}
              </div>
            )
          })}
        </dl>
      </section>
    </>
  )
}
