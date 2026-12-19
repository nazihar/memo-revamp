import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-form'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { confirmMfaEnrolment, startMfaEnrolment } from '@/api/generated/sdk.gen'
import type { MfaEnrolment, Session } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { AuthForm, AuthHeading, FormAlert } from './AuthLayout'
import { RecoveryCodeActions, RecoveryCodeList } from './RecoveryCodeList'
import { refreshSession, safeNext } from './session'
import { useRefocus } from './use-refocus'
import { useWithStepUp } from './step-up-context'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CopyButton } from '@/components/ui/copy-button'
import { required, useLightForm } from '@/components/ui/form-core'
import { InputOTP } from '@/components/ui/input-otp'

const messages = defineMessages({
  title: { id: 'enrol.title', defaultMessage: 'Set up two-step sign-in' },
  lead: {
    id: 'enrol.lead',
    defaultMessage:
      'Scan the QR code with an authenticator app (for example Microsoft Authenticator, Google Authenticator or 1Password), then enter the code it shows.',
  },
  qrAlt: { id: 'enrol.qrAlt', defaultMessage: 'QR code for your authenticator app' },
  manual: { id: 'enrol.manual', defaultMessage: 'Cannot scan? Enter this key in the app instead:' },
  copyKey: { id: 'signIn.key.copy', defaultMessage: 'Copy the key' },
  keyCopied: { id: 'signIn.key.copied', defaultMessage: 'Key copied.' },
  copyFailed: { id: 'signIn.key.copyFailed', defaultMessage: 'Could not copy. Select the key and copy it.' },
  code: { id: 'enrol.code', defaultMessage: 'Code from the app' },
  confirm: { id: 'enrol.confirm', defaultMessage: 'Turn on two-step sign-in' },
  loading: { id: 'enrol.loading', defaultMessage: 'Preparing your setup key…' },
  failed: { id: 'enrol.failed', defaultMessage: 'Setup could not start. Sign in again and retry.' },
  codeInvalid: {
    id: 'enrol.code.invalid',
    defaultMessage: 'That code did not match. Wait for a new code and try again.',
  },
  tooMany: { id: 'enrol.tooMany', defaultMessage: 'Too many attempts. Wait a minute and try again.' },
  codesTitle: { id: 'enrol.codes.title', defaultMessage: 'Save your recovery codes' },
  codesLead: {
    id: 'enrol.codes.lead',
    defaultMessage:
      'If you lose your phone, each of these codes lets you sign in once. Store them somewhere safe, such as a password manager. They are shown only now.',
  },
  saved: { id: 'enrol.codes.saved', defaultMessage: 'I have saved my recovery codes' },
  continue: { id: 'enrol.continue', defaultMessage: 'Continue' },
})

/**
 * Setting up two-step sign-in (ADR-0024; redesign E06 T6, the SignIn boards' enrol and codes screens): the QR code
 * beside the key, a confirming code, then the recovery codes, shown once, with Copy all and Download as text. Continue
 * waits for "I have saved…", then goes to `next` (a path on this site) or Home.
 *
 * Starting asks for a step-up when the server wants one (re-enrolment from a complete session, E06-i); a first
 * enrolment during sign-in does not.
 */
export function EnrolMfaPage({ next }: { next?: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const start = useMutation({
    mutationFn: () => withStepUp(() => startMfaEnrolment({ throwOnError: true }).then((r) => r.data)),
  })
  const startNow = start.mutate
  // Once per visit: a second start (StrictMode re-runs effects) would replace the secret behind the QR code shown.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    startNow()
  }, [startNow])

  if (start.data) {
    return (
      <EnrolSteps
        enrolment={start.data}
        onConfirmed={(session) => void refreshSession(queryClient, session)}
        onFinish={() => void navigate({ to: safeNext(next) ?? '/' })}
      />
    )
  }
  return (
    <>
      <AuthHeading title={intl.formatMessage(messages.title)} lead={intl.formatMessage(messages.lead)} />
      {start.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage(messages.loading)}
        </p>
      ) : null}
      {start.isError ? <FormAlert>{intl.formatMessage(messages.failed)}</FormAlert> : null}
    </>
  )
}

/** Where [EnrolSteps] is: the key and the code, or the recovery codes. */
export type EnrolStep = 'key' | 'codes'

/**
 * The enrolment's steps after it has started (exported for My security's "Set up a new authenticator" dialog, E06
 * T7): the QR code and key with the code from the app, then the recovery codes with "I have saved…" and [finishLabel]
 * (Continue). [headings] shows each step's title and lead (the page); a dialog shows its own and follows [onStep].
 * [onConfirmed] gets the session the server answers once the code is accepted, before the codes show.
 */
export function EnrolSteps({
  enrolment,
  onConfirmed,
  onFinish,
  finishLabel,
  headings = true,
  onStep,
}: {
  enrolment: MfaEnrolment
  onConfirmed?: (session: Session) => void
  onFinish: () => void
  finishLabel?: string
  headings?: boolean
  onStep?: (step: EnrolStep) => void
}) {
  const intl = useIntl()
  const [codes, setCodes] = useState<string[]>()
  if (codes) {
    return (
      <>
        {headings ? (
          <AuthHeading title={intl.formatMessage(messages.codesTitle)} lead={intl.formatMessage(messages.codesLead)} />
        ) : null}
        <RecoveryCodesStep codes={codes} onFinish={onFinish} {...(finishLabel ? { finishLabel } : {})} />
      </>
    )
  }
  return (
    <>
      {headings ? (
        <AuthHeading title={intl.formatMessage(messages.title)} lead={intl.formatMessage(messages.lead)} />
      ) : null}
      <KeyStep
        enrolment={enrolment}
        onConfirmed={(recoveryCodes, session) => {
          setCodes(recoveryCodes)
          onConfirmed?.(session)
          onStep?.('codes')
        }}
      />
    </>
  )
}

/**
 * The QR code beside the key, the key grouped in fours with Copy the key (redesign E06 T6): presentational, no call.
 * The words are sign-in's unless [words] gives others (the operator console has its own part, E08).
 */
export function TotpKey({
  qrSvg,
  secret,
  words,
}: {
  qrSvg: string
  secret: string
  words?: { qrAlt: string; manual: string; copyKey: string; copied: string; failed: string }
}) {
  const intl = useIntl()
  const w = words ?? {
    qrAlt: intl.formatMessage(messages.qrAlt),
    manual: intl.formatMessage(messages.manual),
    copyKey: intl.formatMessage(messages.copyKey),
    copied: intl.formatMessage(messages.keyCopied),
    failed: intl.formatMessage(messages.copyFailed),
  }
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      {/* An <img> of the server's SVG, never its markup in the page (img-src data:, the strict CSP). */}
      <img
        src={`data:image/svg+xml;base64,${btoa(qrSvg)}`}
        alt={w.qrAlt}
        width={160}
        height={160}
        className="shrink-0 rounded-md border bg-white p-2"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2 self-stretch text-sm">
        <p className="text-muted-foreground">{w.manual}</p>
        <div className="flex items-start gap-2">
          <code dir="ltr" className="min-w-0 flex-1 break-words rounded-md bg-muted px-3 py-2 font-mono tracking-wider">
            {secret.replace(/(.{4})/g, '$1 ').trim()}
          </code>
          <CopyButton value={secret} iconOnly size="default" label={w.copyKey} copied={w.copied} failed={w.failed} />
        </div>
      </div>
    </div>
  )
}

function KeyStep({
  enrolment,
  onConfirmed,
}: {
  enrolment: MfaEnrolment
  onConfirmed: (codes: string[], session: Session) => void
}) {
  const intl = useIntl()
  const form = useLightForm({ defaultValues: { code: '' } })
  const busy = useSelector(form.store, (s) => s.isSubmitting)
  const box = useRefocus(busy)

  return (
    <div className="flex flex-col gap-4">
      <TotpKey qrSvg={enrolment.qrSvg} secret={enrolment.secret} />
      <AuthForm
        form={form}
        submitLabel={intl.formatMessage(messages.confirm)}
        onSubmit={async ({ code }) => {
          try {
            const { data } = await confirmMfaEnrolment({ body: { code: code.trim() }, throwOnError: true })
            onConfirmed(data.recoveryCodes, data.session)
            return undefined
          } catch (err) {
            form.setFieldValue('code', '', { dontValidate: true })
            return intl.formatMessage(
              problemType(err) === PROBLEM.rateLimited ? messages.tooMany : messages.codeInvalid,
            )
          }
        }}
      >
        <div ref={box}>
          <form.AppField name="code" validators={{ onDynamic: required }}>
            {(field) => (
              <field.CustomField label={intl.formatMessage(messages.code)} required>
                {(p) => (
                  <InputOTP
                    {...p}
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next)
                    }}
                    disabled={busy}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
        </div>
      </AuthForm>
    </div>
  )
}

/**
 * The recovery codes, shown once (exported for My security's New recovery codes, E06 T7): the list, Copy all and
 * Download as text, and [finishLabel] (Continue), which waits for "I have saved my recovery codes".
 */
export function RecoveryCodesStep({
  codes,
  onFinish,
  finishLabel,
}: {
  codes: string[]
  onFinish: () => void
  finishLabel?: string
}) {
  const intl = useIntl()
  const [saved, setSaved] = useState(false)
  return (
    <div className="flex flex-col gap-4">
      <RecoveryCodeList codes={codes} />
      <RecoveryCodeActions codes={codes} />
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={saved} onCheckedChange={setSaved} />
        {intl.formatMessage(messages.saved)}
      </label>
      <Button size="lg" className="w-full" disabled={!saved} onClick={onFinish}>
        {finishLabel ?? intl.formatMessage(messages.continue)}
      </Button>
    </div>
  )
}
