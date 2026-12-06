// The operator's two-step pieces (redesign E08 T1, design §4.1): the code form of the sign-in's second step, and
// `TotpSetup`, the QR code beside the key with Copy the key, then the code. Both run on the platform API only. Operators
// have no recovery codes, so this is not E06's `EnrolSteps` (design §3.2); the QR and key are E06's `TotpKey`, which
// makes no call, with the console's own words.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useIntl } from 'react-intl'
import { confirmPlatformMfaEnrolment, startPlatformMfaEnrolment } from '@/api/generated/sdk.gen'
import type { MfaEnrolment, PlatformSession } from '@/api/generated/types.gen'
import { problemType, PROBLEM } from '@/api/http'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormRefusal, formMessages } from '@/components/ui/form'
import { InputOTP } from '@/components/ui/input-otp'
import { AuthHeading } from '@/features/auth/AuthLayout'
import { TotpKey } from '@/features/auth/EnrolMfaPage'
import { pm } from './platform-messages'
import { sm } from './signin-messages'

/**
 * A 6-digit code and Continue, `noValidate`: nothing typed says "Required." under the boxes and the button stays
 * enabled; a wrong code says so under the boxes; too many attempts and other failures go in "Not done". [send] makes
 * the call; [after] goes under the button; [autoFocus] puts the focus in the boxes (the sign-in's code step).
 */
export function CodeForm({
  send,
  onDone,
  after,
  autoFocus = false,
}: {
  send: (code: string) => Promise<PlatformSession>
  onDone: (next: PlatformSession) => void
  after?: ReactNode
  autoFocus?: boolean
}) {
  const intl = useIntl()
  const [code, setCode] = useState('')
  const [missing, setMissing] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [notDone, setNotDone] = useState<string>()
  const [busy, setBusy] = useState(false)

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    const empty = code.trim() === ''
    setMissing(empty)
    setWrong(false)
    setNotDone(undefined)
    if (empty) return
    setBusy(true)
    try {
      onDone(await send(code.trim()))
    } catch (err) {
      const type = problemType(err)
      if (type === PROBLEM.invalidCredentials) setWrong(true)
      else setNotDone(intl.formatMessage(type === PROBLEM.rateLimited ? sm.tooMany : pm.failed))
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  const error = missing
    ? intl.formatMessage(formMessages.required)
    : wrong
      ? intl.formatMessage(sm.codeInvalid)
      : undefined
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <FormRefusal sentences={notDone ? [notDone] : []} />
      <Field label={intl.formatMessage(sm.code)} required error={error}>
        {(p) => (
          <InputOTP
            {...p}
            autoFocus={autoFocus}
            value={code}
            onValueChange={(value) => {
              setCode(value)
              if (value) setMissing(false)
            }}
            disabled={busy}
          />
        )}
      </Field>
      <Button type="submit" size="lg" aria-busy={busy || undefined}>
        {intl.formatMessage(sm.continue)}
      </Button>
      {after}
    </form>
  )
}

/**
 * Two-step setup for an operator whose password is set (the link page after Set password, and a sign-in left before
 * this step): the QR code beside the key, Copy the key, then the code. Setup starts once per visit: a second start
 * would replace the secret behind the QR code shown. [onDone] gets the complete session.
 */
export function TotpSetup({ onDone, after }: { onDone: (next: PlatformSession) => void; after?: ReactNode }) {
  const intl = useIntl()
  const [enrolment, setEnrolment] = useState<MfaEnrolment>()
  const [failed, setFailed] = useState(false)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    startPlatformMfaEnrolment({ throwOnError: true })
      .then(({ data }) => {
        setEnrolment(data)
      })
      .catch(() => {
        setFailed(true)
      })
  }, [])

  return (
    <>
      <AuthHeading title={intl.formatMessage(sm.enrolTitle)} lead={intl.formatMessage(sm.enrolLead)} />
      {failed ? (
        <FormRefusal sentences={[intl.formatMessage(pm.failed)]} />
      ) : enrolment ? (
        <div className="flex flex-col gap-5">
          <TotpKey
            qrSvg={enrolment.qrSvg}
            secret={enrolment.secret}
            words={{
              qrAlt: intl.formatMessage(sm.enrolQr),
              manual: intl.formatMessage(sm.enrolManual),
              copyKey: intl.formatMessage(sm.copyKey),
              copied: intl.formatMessage(sm.keyCopied),
              failed: intl.formatMessage(sm.copyFailed),
            }}
          />
          <CodeForm
            send={async (code) => (await confirmPlatformMfaEnrolment({ body: { code }, throwOnError: true })).data}
            onDone={onDone}
            after={after}
          />
        </div>
      ) : (
        <LoadingState rows={3} />
      )}
    </>
  )
}
