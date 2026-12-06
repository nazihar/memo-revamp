// An organisation's dialogs (redesign E08 T3, design §4.4, board `OpTenant`): Rename, Suspend (type the address) and
// Resume. Each confirms first, then the server asks for step-up where it wants one (suspend, resume); step-up never
// replaces the confirmation. Refusals stay inside the dialog ("Not done"); only success is a toast.
import type { IntlShape } from 'react-intl'
import { useIntl } from 'react-intl'
import { renamePlatformTenant, resumePlatformTenant, suspendPlatformTenant } from '@/api/generated/sdk.gen'
import type { PlatformTenant } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { defaultRefusal, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { pm } from './platform-messages'
import { tm, tmv } from './tenants-messages'

export type TenantDialog = 'rename' | 'suspend' | 'resume'

interface DialogProps {
  tenant: PlatformTenant
  /** Reloads the organisation (and the list): after a change, and after a refusal that says it changed meanwhile. */
  onChanged: () => Promise<void>
  onClose: () => void
}

/**
 * A refusal inside the dialog: nothing for a cancelled step-up (the dialog stays as it was); "Someone changed this
 * meanwhile…" for a stale version (412) or a state that moved on (409), with a reload; the organisation gone (404);
 * the server's field problems under their fields; else "That did not work. Try again.".
 */
function refusal(intl: IntlShape, err: unknown, reload: () => void): Refusal {
  if (problemType(err) === PROBLEM.stepUpRequired) return {}
  const status = isProblem(err) ? err.status : undefined
  if (status === 412 || status === 409 || problemType(err) === PROBLEM.conflict) {
    reload()
    return intl.formatMessage(pm.stale)
  }
  if (status === 404) return intl.formatMessage(tm.gone)
  if (isProblem(err) && err.errors?.length) return defaultRefusal(intl, err)
  return intl.formatMessage(pm.failed)
}

function ifMatch(tenant: PlatformTenant) {
  return { 'If-Match': `"${String(tenant.version)}"` }
}

/** Rename: the name only ("The address stays the same."). The server asks no step-up; the wrapper costs nothing. */
export function RenameDialog({ tenant, onChanged, onClose }: DialogProps) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { name: tenant.name } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tm.rename)}
      description={intl.formatMessage(tm.renameLead)}
      submitLabel={intl.formatMessage(tm.save)}
      cancelLabel={intl.formatMessage(pm.cancel)}
      saved={intl.formatMessage(tm.renamed)}
      problemMessage={(err) => refusal(intl, err, () => void onChanged())}
      onSubmit={async (value) => {
        const name = value.name.trim()
        if (name === tenant.name) return
        await withStepUp(() =>
          renamePlatformTenant({
            path: { id: tenant.id },
            headers: ifMatch(tenant),
            body: { name },
            throwOnError: true,
          }),
        )
        await onChanged()
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(tm.name)} required autoComplete="off" />}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * Suspend: what it does, then the address typed to confirm, compared trimmed and lower-cased in the browser only
 * (decision 4). A mismatch says so under the field and sends nothing; Suspend stays enabled.
 */
export function SuspendDialog({ tenant, onChanged, onClose }: DialogProps) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { address: '' } })
  const typed = ({ value }: { value: string }) =>
    required({ value }) ??
    (value.trim().toLowerCase() === tenant.slug
      ? undefined
      : intl.formatMessage(tmv.typeExactly, { slug: tenant.slug }))
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(tm.suspendTitle)}
      description={intl.formatMessage(tm.suspendEffects)}
      submitLabel={intl.formatMessage(tm.suspend)}
      cancelLabel={intl.formatMessage(pm.cancel)}
      destructive
      saved={intl.formatMessage(tm.suspended)}
      problemMessage={(err) => refusal(intl, err, () => void onChanged())}
      onSubmit={async () => {
        await withStepUp(() =>
          suspendPlatformTenant({ path: { id: tenant.id }, headers: ifMatch(tenant), throwOnError: true }),
        )
        await onChanged()
      }}
      onClose={onClose}
    >
      <form.AppField name="address" validators={{ onDynamic: typed }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(tmv.typeAddress, { slug: tenant.slug })}
            required
            dir="ltr"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Resume: a plain question with what happens, then step-up. */
export function ResumeDialog({ tenant, onChanged, onClose }: DialogProps) {
  const intl = useIntl()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(tm.resumeTitle)}
      description={intl.formatMessage(tm.resumeEffects)}
      submitLabel={intl.formatMessage(tm.resume)}
      cancelLabel={intl.formatMessage(pm.cancel)}
      saved={intl.formatMessage(tm.resumed)}
      problemMessage={(err) => refusal(intl, err, () => void onChanged())}
      onSubmit={async () => {
        await withStepUp(() =>
          resumePlatformTenant({ path: { id: tenant.id }, headers: ifMatch(tenant), throwOnError: true }),
        )
        await onChanged()
      }}
      onClose={onClose}
    />
  )
}
