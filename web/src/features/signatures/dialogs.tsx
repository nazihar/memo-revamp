import { useQuery } from '@tanstack/react-query'
import { Download, FileSignature, ShieldCheck } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getMySigningCertificateOptions, listForumMembersOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  cancelSignatureRequest,
  checkSignatureRequest,
  getSignatureDocument,
  nameSignatureSigner,
  signSignatureRequest,
} from '@/api/generated/sdk.gen'
import type { SignatureRequestView, SignatureSlotView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DocViewer, type Opening } from '@/components/doc-viewer/DocViewer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Dialog } from '@/components/ui/dialog'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { useInDirectorFrame } from '@/features/director/mode'
import { cn } from '@/lib/utils'
import {
  failureWords,
  ifMatch,
  refusalWords,
  shortFingerprint,
  useSigningStatus,
  useSignatureWrite,
  type SubjectKind,
} from './data'
import { sg, sgv } from './messages'
import { documentUrl, roleWords, signedWhen } from './words'

const MAX_REASON = 500

/**
 * Refusals that mean the view is out of date, so the card reads it again: 409 (the slot or request moved on), 412 (a newer
 * version), and 403 (`CANNOT_READ` or `NOT_A_SIGNER`: the signer's access or slot changed since the view was read).
 */
const STALE = new Set<number | undefined>([403, 409, 412])

/** A slot's state as a badge: Signed with its time, Waiting, Signing…, Signing failed, Not needed. */
export function SlotState({ slot }: { slot: SignatureSlotView }) {
  const intl = useIntl()
  switch (slot.state) {
    case 'SIGNED':
      return (
        <Badge tone="ok">
          {slot.signedAt ? intl.formatMessage(sgv.signedAt, { date: signedWhen(intl, slot.signedAt) }) : null}
        </Badge>
      )
    case 'APPLYING':
      return <Badge tone="info">{intl.formatMessage(sg.applying)}</Badge>
    case 'FAILED':
      return <Badge tone="danger">{intl.formatMessage(sg.failedSlot)}</Badge>
    case 'VOID':
      return <Badge tone="neutral">{intl.formatMessage(sg.voidSlot)}</Badge>
    default:
      return <Badge tone="warn">{intl.formatMessage(sg.waiting)}</Badge>
  }
}

/** Where the signed document's first byte is: ready, gone (404 to someone who no longer reads it) or failed. */
async function probe(requestId: string): Promise<Opening> {
  const result = await getSignatureDocument({
    path: { id: requestId },
    headers: { Range: 'bytes=0-0' },
    parseAs: 'blob',
  })
  const status = result.response?.status
  if (status === 200 || status === 206) return { state: 'ready', url: documentUrl(requestId) }
  if (status === 403 || status === 404) return { state: 'notAvailable' }
  return { state: 'failed' }
}

/** The request's newest revision (the signed PDF, or the source before any signature) in the document viewer. */
export function SignedViewer({
  kind,
  requestId,
  title,
  onClose,
}: {
  kind: SubjectKind
  requestId: string
  title: string
  onClose: () => void
}) {
  return (
    <DocViewer
      key={requestId}
      use={kind === 'MINUTES_RECORD' ? 'record' : 'extract'}
      title={title}
      open={() => probe(requestId)}
      onClose={onClose}
    />
  )
}

/**
 * The signer's own certificate (`GET /me/signing-certificate`, the lead with E06 T6): its subject, issuer, validity and
 * the start of its fingerprint. Nothing when they have none (404): the card already says why they cannot sign.
 */
function MyCertificate() {
  const intl = useIntl()
  const mine = useQuery({ ...getMySigningCertificateOptions(), retry: false, staleTime: 5 * 60_000 })
  const c = mine.data
  if (!c) return null
  return (
    <section aria-labelledby="my-certificate" className="flex flex-col gap-2 text-sm">
      <h3 id="my-certificate" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {intl.formatMessage(sg.myCertificate)}
        {c.test ? <Badge tone="neutral">{intl.formatMessage(sg.testCertificate)}</Badge> : null}
      </h3>
      <dl className="flex flex-col divide-y divide-border/60">
        <Row label={intl.formatMessage(sg.rowCertificate)}>
          <span dir="ltr">{c.subject}</span>
        </Row>
        <Row label={intl.formatMessage(sg.rowIssuer)}>
          <span dir="ltr">{c.issuer}</span>
        </Row>
        <Row label={intl.formatMessage(sg.rowValidUntil)}>{intl.formatDate(c.notAfter, { dateStyle: 'medium' })}</Row>
        <Row label={intl.formatMessage(sg.rowFingerprint)}>
          <span dir="ltr" className="font-mono text-xs">
            {shortFingerprint(c.sha256)}
          </span>
        </Row>
      </dl>
    </section>
  )
}

/**
 * Sign (flow S1): what is signed (the version, its pages and the start of its fingerprint), how, the signer's own
 * certificate, and Read the record;
 * Sign sends `expectedHeadSha256` and `If-Match`, through the step-up when the server asks for it. The 202 leaves the
 * slot APPLYING: the card follows it until it is signed or failed.
 */
export function SignDialog({
  view,
  slot,
  what,
  test,
  onRead,
  onSigned,
  onRefused,
  onClose,
}: {
  view: SignatureRequestView
  slot: SignatureSlotView
  /** "version 1 of the minutes record", "the certified extract of BRC/2026/014". */
  what: string
  test: boolean
  onRead: () => void
  onSigned: () => void
  /** A refusal that means the view is out of date: read it again. */
  onRefused: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useSignatureWrite()
  const withStepUp = useWithStepUp()
  const record = view.subject.kind === 'MINUTES_RECORD'
  const inFrame = useInDirectorFrame()
  return (
    <FormDialog
      large={inFrame}
      title={intl.formatMessage(record ? sg.signTitleRecord : sg.signTitleExtract)}
      description={intl.formatMessage(sgv.signWhat, {
        label: what,
        pages: view.head.pages,
        fingerprint: shortFingerprint(view.head.sha256),
      })}
      submitLabel={intl.formatMessage(sg.sign)}
      cancelLabel={intl.formatMessage(sg.cancel)}
      onClose={onClose}
      onSubmit={async () => {
        const body = { slotId: slot.id, expectedHeadSha256: view.head.sha256 }
        try {
          await write([view.id, view.version, body], (key) =>
            withStepUp(() =>
              signSignatureRequest({
                path: { id: view.id },
                headers: { 'Idempotency-Key': key, ...ifMatch(view) },
                body,
                throwOnError: true,
              }),
            ),
          )
          onSigned()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && STALE.has(problem.status)) onRefused()
          return refusalWords(intl, problem)
        }
      }}
    >
      <p className="text-sm director:text-base">{intl.formatMessage(sg.signHow)}</p>
      {test ? (
        <p className="text-sm text-muted-foreground director:text-base">{intl.formatMessage(sg.testLine)}</p>
      ) : null}
      <MyCertificate />
      <div>
        <Button variant="outline" onClick={onRead}>
          {intl.formatMessage(record ? sg.readRecord : sg.readExtract)}
        </Button>
      </div>
    </FormDialog>
  )
}

/**
 * Name a signer (flow S2): someone of the committee in office for an open slot, or someone else for a waiting slot whose
 * signer can no longer read the whole document (the lead, E06 T5). The server decides who may sign: 422 `NOT_ELIGIBLE`
 * shows under the field, 409 `SLOT_TAKEN` above the buttons.
 */
export function NameDialog({
  view,
  slot,
  forumId,
  officersOnly,
  onNamed,
  onClose,
}: {
  view: SignatureRequestView
  slot: SignatureSlotView
  forumId: string
  /** An extract's signers are its officers (chair, vice-chair, secretary). */
  officersOnly: boolean
  onNamed: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useSignatureWrite()
  const members = useQuery({ ...listForumMembersOptions({ path: { forumId } }), retry: false })
  const form = useAppForm({ defaultValues: { userId: '' } })
  const roles = officersOnly ? ['CHAIR', 'VICE_CHAIR', 'SECRETARY'] : ['CHAIR', 'VICE_CHAIR', 'SECRETARY', 'MEMBER']
  const memberRole = {
    CHAIR: sg.CHAIR,
    VICE_CHAIR: sg.viceChair,
    SECRETARY: sg.SECRETARY,
    MEMBER: sg.member,
  } as const
  const options = (members.data ?? [])
    .filter((m) => m.state === 'IN_OFFICE' && m.person && roles.includes(m.role) && m.person.id !== slot.signer?.id)
    .map((m) => ({
      value: m.person?.id ?? '',
      label: intl.formatMessage(sgv.memberOption, {
        name: m.person?.name ?? '',
        role: intl.formatMessage(memberRole[m.role as keyof typeof memberRole]),
      }),
    }))
  const renaming = Boolean(slot.signer)
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(renaming ? sg.changeSigner : sg.nameTitle)}
      description={intl.formatMessage(renaming ? sg.changeLead : sg.nameLead)}
      submitLabel={intl.formatMessage(sg.name)}
      cancelLabel={intl.formatMessage(sg.cancel)}
      onClose={onClose}
      onSubmit={async ({ userId }) => {
        const body = { userId }
        try {
          await write([view.id, slot.id, body], (key) =>
            nameSignatureSigner({
              path: { id: view.id, slotId: slot.id },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onNamed()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && problem.status === 422) {
            return { fields: { userId: intl.formatMessage(sg.NOT_ELIGIBLE) } }
          }
          return refusalWords(intl, problem)
        }
      }}
    >
      <p className="text-sm">
        {intl.formatMessage(sgv.slotLine, {
          role: roleWords(intl, slot.role),
          name: slot.signer?.name ?? intl.formatMessage(sg.noSigner),
        })}
      </p>
      <form.AppField name="userId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(sg.signer)} required>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next ?? '')
                }}
                options={options}
                searchLabel={intl.formatMessage(sg.searchPeople)}
                emptyText={intl.formatMessage(sg.noPeople)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** Cancel signatures (flow S2): with a reason; the signatures already made stay in the document. */
export function CancelDialog({
  view,
  onCancelled,
  onRefused,
  onClose,
}: {
  view: SignatureRequestView
  onCancelled: () => void
  onRefused: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useSignatureWrite()
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      destructive
      form={form}
      title={intl.formatMessage(sg.cancelTitle)}
      description={intl.formatMessage(sg.cancelLead)}
      submitLabel={intl.formatMessage(sg.cancelRequest)}
      cancelLabel={intl.formatMessage(sg.keep)}
      onClose={onClose}
      onSubmit={async ({ reason }) => {
        const body = { reason: reason.trim() }
        try {
          await write([view.id, view.version, body], (key) =>
            cancelSignatureRequest({
              path: { id: view.id },
              headers: { 'Idempotency-Key': key, ...ifMatch(view) },
              body,
              throwOnError: true,
            }),
          )
          onCancelled()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && STALE.has(problem.status)) onRefused()
          return refusalWords(intl, problem)
        }
      }}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(sg.cancelReason)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}

/** A term and its value in the details sheet. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2.5 py-2 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/**
 * Signature details (flow S3), a sheet: per signature the signer, role, claimed time, certificate, issuer, fingerprint,
 * level, revocation and the status in words; Check signatures (the job's answer arrives as the view's last check);
 * Open the signed PDF in the viewer and Download it; how to check it in Adobe Acrobat, with Download the test root on a
 * test installation.
 */
export function DetailsSheet({
  view,
  onOpen,
  onChecked,
  onClose,
}: {
  view: SignatureRequestView
  onOpen: () => void
  /** The check is under way: the card follows the view until its last check moves on from [before]. */
  onChecked: (before: string | undefined) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const status = useSigningStatus()
  const [checking, setChecking] = useState(false)
  const [refused, setRefused] = useState<string>()
  const [asked, setAsked] = useState<string | undefined>(undefined)
  const said = useRef<HTMLParagraphElement>(null)
  const statuses = view.lastCheck?.statuses ?? []
  const signed = view.slots.filter((s) => s.state === 'SIGNED')
  const arrived = asked !== undefined && (view.lastCheck?.at ?? '') !== asked
  const check = async () => {
    setChecking(true)
    setRefused(undefined)
    try {
      await checkSignatureRequest({ path: { id: view.id }, throwOnError: true })
      setAsked(view.lastCheck?.at ?? '')
      onChecked(view.lastCheck?.at)
    } catch (problem) {
      setRefused(refusalWords(intl, problem))
    } finally {
      setChecking(false)
      requestAnimationFrame(() => said.current?.focus())
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      side="end"
      title={intl.formatMessage(sg.detailsTitle)}
      description={view.subject.label}
    >
      <div className="flex flex-col gap-5 text-sm">
        {status.test ? (
          <p className="text-muted-foreground director:text-base">{intl.formatMessage(sg.testLine)}</p>
        ) : null}
        {signed.length === 0 ? <p>{intl.formatMessage(sg.none)}</p> : null}
        {signed.map((slot) => {
          const i = signed.indexOf(slot)
          const checked = statuses[i]
          const c = slot.certificate
          return (
            <section key={slot.id} aria-labelledby={`sig-${slot.id}`} className="flex flex-col gap-2">
              <h3 id={`sig-${slot.id}`} className="text-sm font-semibold">
                {intl.formatMessage(sgv.slotLine, {
                  role: roleWords(intl, slot.role),
                  name: slot.signer?.name ?? '',
                })}
              </h3>
              <dl className="flex flex-col divide-y divide-border/60">
                <Row label={intl.formatMessage(sg.rowStatus)}>
                  <span className="flex items-center gap-1.5">
                    {checked === 'VALID' || checked === 'VALID_TEST' ? (
                      <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-status-ok-fg" />
                    ) : null}
                    {intl.formatMessage(checked ? sg[checked] : sg.notChecked)}
                  </span>
                </Row>
                <Row label={intl.formatMessage(sg.rowSigner)}>{slot.signer?.name}</Row>
                <Row label={intl.formatMessage(sg.rowRole)}>{roleWords(intl, slot.role)}</Row>
                {slot.signedAt ? (
                  <Row label={intl.formatMessage(sg.rowSignedAt)}>{signedWhen(intl, slot.signedAt)}</Row>
                ) : null}
                {c ? (
                  <>
                    <Row label={intl.formatMessage(sg.rowCertificate)}>
                      <span dir="ltr">{c.subject}</span>
                    </Row>
                    <Row label={intl.formatMessage(sg.rowIssuer)}>
                      <span dir="ltr">{c.issuer}</span>
                    </Row>
                    <Row label={intl.formatMessage(sg.rowFingerprint)}>
                      <span dir="ltr" className="font-mono text-xs">
                        {shortFingerprint(c.sha256)}
                      </span>
                    </Row>
                  </>
                ) : null}
                <Row label={intl.formatMessage(sg.rowLevel)}>{intl.formatMessage(sg.level)}</Row>
                <Row label={intl.formatMessage(sg.rowRevocation)}>{intl.formatMessage(sg.revocation)}</Row>
              </dl>
            </section>
          )
        })}
        <div className="flex flex-col gap-2 border-t pt-4">
          <p ref={said} tabIndex={-1} role="status" className="outline-none">
            {asked !== undefined
              ? intl.formatMessage(arrived ? sg.checkedNow : sg.checking)
              : view.lastCheck
                ? intl.formatMessage(sgv.checkedAt, { date: signedWhen(intl, view.lastCheck.at) })
                : ''}
          </p>
          {refused ? <p className="text-status-danger-fg">{refused}</p> : null}
          <div className="flex flex-wrap gap-2">
            {signed.length ? (
              <Button variant="outline" disabled={checking} onClick={() => void check()}>
                <ShieldCheck aria-hidden="true" />
                {intl.formatMessage(sg.check)}
              </Button>
            ) : null}
            <Button variant="outline" onClick={onOpen}>
              <FileSignature aria-hidden="true" />
              {intl.formatMessage(sg.openSigned)}
            </Button>
            <Button variant="outline" render={<a href={documentUrl(view.id)} download />}>
              <Download aria-hidden="true" />
              {intl.formatMessage(sg.download)}
            </Button>
          </div>
        </div>
        <details className="border-t pt-4">
          <summary className="flex cursor-pointer items-center py-1 font-medium touch:min-h-11">
            {intl.formatMessage(sg.acrobatTitle)}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <p>{intl.formatMessage(sg.acrobatText)}</p>
            {status.root?.id ? (
              <>
                <p>{intl.formatMessage(sg.acrobatTestText)}</p>
                <div>
                  <Button
                    variant="outline"
                    render={
                      <a
                        href={`/api/v1/signatures/anchors/${encodeURIComponent(status.root.id)}/certificate`}
                        download
                      />
                    }
                  >
                    <Download aria-hidden="true" />
                    {intl.formatMessage(sg.downloadRoot)}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </details>
      </div>
    </Dialog>
  )
}

/** The failure under a slot that could not be signed, in words. */
export function FailureLine({ slot, className }: { slot: SignatureSlotView; className?: string }) {
  const intl = useIntl()
  if (slot.state !== 'FAILED') return null
  return <span className={cn('text-meta text-status-danger-fg', className)}>{failureWords(intl, slot.error)}</span>
}
