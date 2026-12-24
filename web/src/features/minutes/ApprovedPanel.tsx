import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getMinutesQueryKey,
  listMinutesApprovalsOptions,
  listMinutesCorrectionsOptions,
  listMinutesRecordsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  checkMinutesRecord,
  decideMinutesCorrection,
  proposeMinutesCorrection,
  retryMinutesRecord,
} from '@/api/generated/sdk.gen'
import type { MinutesCorrectionResponse, MinutesRecordCheckResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ComboboxSelect } from '@/components/ui/combobox'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { all, atMost, FormRefusal, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { CardFrame } from '@/features/memo/aside/state-card'
import { sgv } from '@/features/signatures/messages'
import { RedactedCopyLine, SignaturesCard } from '@/features/signatures/SignaturesCard'
import { CopyViewer } from './CopyViewer'
import { POLL_MS, useMinutesWrite } from './data'
import { Row } from './DraftCard'
import { REFUSAL } from './look'
import { mn, mnv } from './messages'
import {
  day,
  factorWords,
  fieldProblems,
  fingerprint,
  itemName,
  moment,
  redactedWords,
  refusal,
  type Minutes,
  type MinutesItem,
} from './words'
import { useConfirm } from '@/components/ui/confirm'

const MAX_TEXT = 4_000
const MAX_REASON = 500
const MAX_NOTE = 1_000

/**
 * The approved minutes (flow AG4; the `Minutes` boards, 2026-12-17): "The record", with its version, fingerprint and
 * the approval stamps, "Check" at its title's end and the earlier versions under it, then "Corrections" (proposed by a
 * secretary, approved or declined by the chair with a fresh step-up; E06 T8). "Read the minutes" is in the header.
 * While a record version is made, the page asks again every two seconds. When what the reader reads could not be made,
 * it says so (the secretary has been told); a secretary not recused gets "Make the record again".
 */
export function ApprovedPanel({
  page,
  items,
  meetingName,
  timeZone,
}: {
  page: Minutes
  items: MinutesItem[]
  meetingName: string
  timeZone?: string
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const meetingId = page.meetingId
  const records = useQuery({
    ...listMinutesRecordsOptions({ path: { meetingId } }),
    retry: false,
    refetchInterval: (q) => (q.state.data?.some((r) => r.state === 'PENDING') ? POLL_MS : false),
  })
  const approvals = useQuery({ ...listMinutesApprovalsOptions({ path: { meetingId } }), retry: false })
  const access = useMyAccess()
  const [reading, setReading] = useState<number>()
  const [result, setResult] = useState<MinutesRecordCheckResponse>()
  const [checkFailed, setCheckFailed] = useState(false)
  const [checking, setChecking] = useState(false)
  const resultRef = useRef<HTMLDivElement>(null)
  const versions = records.data ?? []
  const current = versions.find((r) => r.current) ?? versions.find((r) => r.state === 'READY')
  const pending = versions.find((r) => r.state === 'PENDING')
  // A version made (or failed again) changes what the secretary may do: read the page again once it settles.
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && !pending) {
      void queryClient.invalidateQueries({ queryKey: getMinutesQueryKey({ path: { meetingId } }) })
    }
    wasPending.current = Boolean(pending)
  }, [pending, queryClient, meetingId])
  // What the reader reads could not be made: the record, or their own copy of it.
  const failed = !current?.file && versions.some((r) => r.failed)
  const file = current?.file
  const ready = versions.filter((r) => r.state === 'READY')
  const check = async (version: number) => {
    setChecking(true)
    setCheckFailed(false)
    try {
      const { data } = await checkMinutesRecord({ path: { meetingId, version }, throwOnError: true })
      setResult(data)
    } catch {
      setCheckFailed(true)
    } finally {
      setChecking(false)
      requestAnimationFrame(() => resultRef.current?.focus())
    }
  }
  return (
    <>
      <CardFrame
        id="minutes-record"
        title={intl.formatMessage(mn.recordTitle)}
        sub={intl.formatMessage(mn.recordLead)}
        end={
          // The check is the auditors' (owner's update 3).
          current && file && holds(access.data, PERMISSION.auditRead) ? (
            <Button variant="outline" size="sm" disabled={checking} onClick={() => void check(current.version)}>
              {intl.formatMessage(mn.check)}
            </Button>
          ) : null
        }
      >
        <p role="status" className={cn('text-sm', !pending && !page.mayRetryRecord && !failed && 'sr-only')}>
          {pending
            ? intl.formatMessage(mn.recordPending)
            : page.mayRetryRecord
              ? intl.formatMessage(mn.recordFailedOfficer)
              : failed
                ? intl.formatMessage(mn.recordFailed)
                : ''}
        </p>
        {page.mayRetryRecord && !pending ? <RetryRecord meetingId={meetingId} /> : null}
        {current && file ? (
          <dl className="flex flex-col divide-y divide-border/60 text-sm">
            <Row label={intl.formatMessage(mn.rowVersion)}>
              {intl.formatMessage(file.compliant ? mnv.recordVersion : mnv.recordVersionNot, {
                version: current.version,
              })}
            </Row>
            <Row label={intl.formatMessage(mn.rowFingerprint)}>
              <span dir="ltr" className="font-mono text-xs">
                {intl.formatMessage(mnv.sha, { fingerprint: fingerprint(file.sha256) })}
              </span>
            </Row>
            {(approvals.data ?? []).map((a) => (
              <Row
                key={a.id}
                label={intl.formatMessage(a.kind === 'CORRECTION' ? mn.rowCorrectionBy : mn.rowApprovedBy)}
              >
                <span className="flex flex-col">
                  <span>
                    {intl.formatMessage(mnv.stampWho, { name: a.by.name, role: intl.formatMessage(mn[a.role]) })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {intl.formatMessage(mnv.stampHow, {
                      date: moment(intl, a.at, timeZone),
                      factors: factorWords(intl, a),
                    })}
                  </span>
                </span>
              </Row>
            ))}
          </dl>
        ) : null}
        {current?.redacted.length ? (
          <div className="flex flex-col gap-1 border-t pt-3">
            <p className="text-meta text-muted-foreground">
              {intl.formatMessage(mnv.yourCopyLeavesOut, { items: redactedWords(intl, current.redacted) })}
            </p>
            <RedactedCopyLine fullRecordSigned={current.fullRecordSigned} />
          </div>
        ) : null}
        <div ref={resultRef} tabIndex={-1} role="status" className="text-sm outline-none">
          {checkFailed ? <p>{intl.formatMessage(mn.failed)}</p> : null}
          {result ? (
            result.matches ? (
              <p className="flex items-center gap-2 rounded-md bg-status-ok-bg p-3 text-status-ok-fg">
                <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
                {intl.formatMessage(mn.checkMatches)}
              </p>
            ) : (
              <div className={REFUSAL}>
                <p>{intl.formatMessage(mn.checkProblems)}</p>
                <ul className="list-disc ps-6">
                  {result.problems.map((p) => (
                    <li key={p.code}>{checkWords(intl, p.code)}</li>
                  ))}
                </ul>
              </div>
            )
          ) : null}
        </div>
        {ready.length > 1 ? (
          <div className="flex flex-col gap-1 border-t pt-3">
            <h3 className="text-sm font-semibold">{intl.formatMessage(mn.versions)}</h3>
            <ul className="flex flex-col divide-y divide-border/60 text-sm">
              {ready.map((r) => (
                <li key={r.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {intl.formatMessage(mnv.versionLine, {
                      version: r.version,
                      date: day(intl, r.builtAt ?? r.createdAt, timeZone),
                    })}
                    {r.current ? <span className="ms-1">{intl.formatMessage(mn.current)}</span> : null}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReading(r.version)
                    }}
                  >
                    {intl.formatMessage(mnv.readVersion, { version: r.version })}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardFrame>
      {current && !current.redacted.length ? (
        <SignaturesCard
          kind="MINUTES_RECORD"
          subjectId={current.id}
          ready={current.state === 'READY' && Boolean(file)}
          manager={page.viewerAccess === 'MANAGER' && !page.viewerRecused}
          forumId={page.forumId}
          what={intl.formatMessage(sgv.recordWhat, { version: current.version })}
          title={`${meetingName} — ${intl.formatMessage(mnv.readVersion, { version: current.version })}`}
        />
      ) : null}
      <Corrections page={page} items={items} timeZone={timeZone} />
      {reading !== undefined ? (
        <CopyViewer
          meetingId={meetingId}
          source={{ kind: 'record', version: reading }}
          title={`${meetingName} — ${intl.formatMessage(mnv.readVersion, { version: reading })}`}
          onClose={() => {
            setReading(undefined)
          }}
        />
      ) : null}
    </>
  )
}

/** "Make the record again" (a secretary not recused): the failed record and readers' copies are asked for again. */
function RetryRecord({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string>()
  const retry = async () => {
    setBusy(true)
    setRefused(undefined)
    try {
      await write(['retry-record', meetingId], (key) =>
        retryMinutesRecord({ path: { meetingId }, headers: { 'Idempotency-Key': key }, throwOnError: true }),
      )
      toast.show(intl.formatMessage(mn.recordRetried), 'success')
    } catch (problem) {
      setRefused(refusal(intl, problem))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button disabled={busy} onClick={() => void retry()}>
          {intl.formatMessage(mn.retryRecord)}
        </Button>
      </div>
      {refused ? <FormRefusal sentences={[refused]} /> : null}
    </div>
  )
}

function checkWords(intl: ReturnType<typeof useIntl>, code: string): string {
  switch (code) {
    case 'DOCUMENT_CHANGED':
    case 'DOCUMENT_MISSING':
    case 'FILE_CHANGED':
    case 'FILE_MISSING':
    case 'NOT_READY':
      return intl.formatMessage(mn[code])
    default:
      return intl.formatMessage(mn.checkOther)
  }
}

/** The corrections after approval: the list, "Propose a correction", and the approver's answer with a step-up. */
function Corrections({ page, items, timeZone }: { page: Minutes; items: MinutesItem[]; timeZone?: string }) {
  const intl = useIntl()
  const corrections = useQuery({
    ...listMinutesCorrectionsOptions({ path: { meetingId: page.meetingId } }),
    retry: false,
  })
  const [proposing, setProposing] = useState(false)
  const [said, setSaid] = useState<string>()
  const saidRef = useRef<HTMLParagraphElement>(null)
  const list = corrections.data?.corrections ?? []
  const done = (text: string) => {
    setProposing(false)
    setSaid(text)
    requestAnimationFrame(() => saidRef.current?.focus())
  }
  return (
    <CardFrame
      id="minutes-corrections"
      title={intl.formatMessage(mn.correctionsTitle)}
      end={
        page.mayProposeCorrection || corrections.data?.mayPropose ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setProposing(true)
            }}
          >
            {intl.formatMessage(mn.proposeCorrection)}
          </Button>
        ) : null
      }
    >
      <p ref={saidRef} tabIndex={-1} role="status" className={cn('text-sm outline-none', !said && 'sr-only')}>
        {said}
      </p>
      {corrections.isSuccess && !list.length ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mn.correctionsNone)}</p>
      ) : null}
      {list.length ? (
        <ul className="flex flex-col divide-y divide-border/60 text-sm">
          {list.map((c) => (
            <Correction
              key={c.id}
              page={page}
              correction={c}
              mayDecide={Boolean(corrections.data?.mayDecide)}
              timeZone={timeZone}
              onDone={done}
            />
          ))}
        </ul>
      ) : null}
      {proposing ? (
        <ProposeDialog
          page={page}
          items={items}
          onDone={done}
          onClose={() => {
            setProposing(false)
          }}
        />
      ) : null}
    </CardFrame>
  )
}

function Correction({
  page,
  correction: c,
  mayDecide,
  timeZone,
  onDone,
}: {
  page: Minutes
  correction: MinutesCorrectionResponse
  mayDecide: boolean
  timeZone?: string
  onDone: (said: string) => void
}) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const withStepUp = useWithStepUp()
  const toast = useToast()
  const [declining, setDeclining] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const [refused, setRefused] = useState<string>()
  const [busy, setBusy] = useState(false)
  const part = c.itemNumber ? intl.formatMessage(mnv.item, { number: c.itemNumber }) : intl.formatMessage(mn.inGeneral)
  const decide = async (decision: 'APPROVE' | 'DECLINE', note?: string): Promise<string | undefined> => {
    try {
      const body = { decision, ...(note ? { note } : {}) }
      await write([c.id, body], (key) =>
        withStepUp(() =>
          decideMinutesCorrection({
            path: { meetingId: page.meetingId, correctionId: c.id },
            headers: { 'Idempotency-Key': key },
            body,
            throwOnError: true,
          }),
        ),
      )
      const text = intl.formatMessage(decision === 'APPROVE' ? mn.correctionApproved : mn.correctionDeclined)
      toast.show(text, 'success')
      onDone(text)
      return undefined
    } catch (problem) {
      return refusal(intl, problem)
    }
  }
  const state = c.state === 'APPROVED' ? intl.formatMessage(mn.APPROVED) : intl.formatMessage(mn[c.state])
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge tone={c.state === 'APPROVED' ? 'ok' : c.state === 'DECLINED' ? 'danger' : 'info'}>{state}</Badge>
        {intl.formatMessage(mnv.correctionLine, {
          part,
          name: c.proposedBy.name,
          date: day(intl, c.proposedAt, timeZone),
        })}
      </p>
      {c.withheld ? (
        <p>{intl.formatMessage(mnv.correctionWithheld, { number: c.itemNumber ?? '?' })}</p>
      ) : (
        <>
          <p dir="auto" className="whitespace-pre-line">
            {c.text}
          </p>
          {c.reason ? (
            <p className="text-sm">{intl.formatMessage(mnv.correctionReasonLine, { reason: c.reason })}</p>
          ) : null}
        </>
      )}
      {c.decidedBy && c.decidedAt ? (
        <p className="text-sm">
          {c.note
            ? intl.formatMessage(mnv.correctionDecidedNote, {
                state,
                name: c.decidedBy.name,
                date: day(intl, c.decidedAt, timeZone),
                note: c.note,
              })
            : intl.formatMessage(mnv.correctionDecided, {
                state,
                name: c.decidedBy.name,
                date: day(intl, c.decidedAt, timeZone),
              })}
        </p>
      ) : null}
      {mayDecide && c.state === 'PROPOSED' ? (
        <div className="flex flex-wrap justify-end gap-2">
          {/* Decline red, Approve the correction green: the colours of their states (owner feedback 2026-12-19). */}
          <Button
            variant="reject"
            size="sm"
            disabled={busy}
            onClick={() => {
              setDeclining(true)
            }}
          >
            {intl.formatMessage(mn.declineCorrection)}
          </Button>
          <Button
            variant="approve"
            size="sm"
            disabled={busy}
            onClick={() => {
              confirm({
                title: intl.formatMessage(mn.approveCorrectionTitle),
                description: intl.formatMessage(mn.approveCorrectionText),
                confirmLabel: intl.formatMessage(mn.approveCorrection),
                tone: 'approve',
                onConfirm: () => {
                  setBusy(true)
                  setRefused(undefined)
                  void decide('APPROVE').then((r) => {
                    setRefused(r)
                    setBusy(false)
                  })
                },
              })
            }}
          >
            {intl.formatMessage(mn.approveCorrection)}
          </Button>
        </div>
      ) : null}
      {refused ? <FormRefusal sentences={[refused]} /> : null}
      {confirmDialog}
      {declining ? (
        <DeclineDialog
          onSubmit={(note) => decide('DECLINE', note)}
          onClose={() => {
            setDeclining(false)
          }}
        />
      ) : null}
    </li>
  )
}

function DeclineDialog({
  onSubmit,
  onClose,
}: {
  onSubmit: (note?: string) => Promise<string | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { note: '' } })
  return (
    <FormDialog
      destructive
      form={form}
      title={intl.formatMessage(mn.declineTitle)}
      description={intl.formatMessage(mn.approveStepUp)}
      submitLabel={intl.formatMessage(mn.declineConfirm)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={({ note }) => onSubmit(note.trim() || undefined)}
    >
      <form.AppField name="note" validators={{ onDynamic: atMost(MAX_NOTE) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(mn.declineNote)} optional rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}

/** "Propose a correction": which part, the correction and why; the chair approves it (flow AG4). */
function ProposeDialog({
  page,
  items,
  onDone,
  onClose,
}: {
  page: Minutes
  items: MinutesItem[]
  onDone: (said: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const form = useAppForm({ defaultValues: { itemId: '', text: '', reason: '' } })
  return (
    <FormDialog
      side
      form={form}
      title={intl.formatMessage(mn.proposeCorrection)}
      description={intl.formatMessage(mn.proposeLead)}
      submitLabel={intl.formatMessage(mn.propose)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      onClose={onClose}
      onSubmit={async ({ itemId, text, reason }) => {
        try {
          const body = { text: text.trim(), reason: reason.trim(), ...(itemId ? { itemId } : {}) }
          await write(body, (key) =>
            proposeMinutesCorrection({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone(intl.formatMessage(mn.proposed))
          return undefined
        } catch (problem) {
          const fields = fieldProblems(intl, problem)
          return Object.keys(fields).length ? { fields } : refusal(intl, problem)
        }
      }}
    >
      <form.AppField name="itemId">
        {(field) => (
          <field.CustomField label={intl.formatMessage(mn.whichPart)}>
            {(p) => (
              // The meeting's items, as many as the agenda has: a Combobox (redesign E02 design §5). "The minutes in
              // general" is the '' option, so it shows as chosen (ComboboxField reads '' as nothing chosen).
              <ComboboxSelect
                {...p}
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(mn.inGeneral) },
                  ...items.map((i) => ({ value: i.itemId, label: itemName(intl, i) })),
                ]}
                searchLabel={intl.formatMessage(mn.searchItems)}
                emptyText={intl.formatMessage(mn.noItemsFound)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="text" validators={{ onDynamic: all(required, atMost(MAX_TEXT)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(mn.correctionText)} required rows={5} />}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(mn.correctionReason)} required rows={2} />}
      </form.AppField>
    </FormDialog>
  )
}
