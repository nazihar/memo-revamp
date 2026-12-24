import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  listMemoCopiesOptions,
  listMemoCopiesQueryKey,
  listMemoSharesOptions,
  listMemoSharesQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { revokeMemoShare, shareMemo } from '@/api/generated/sdk.gen'
import type { CopyView, MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, notAfter, notBefore, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { am, amv } from './access-messages'
import { CopyToDialog } from './CopyToDialog'
import { ENDED } from '../page/memo-page-state'
import { AsideCard, PersonLine } from './PersonLine'
import { ReceiptsDialog } from './ReceiptsDialog'
import { useConfirm } from '@/components/ui/confirm'
import { isoDay, orgToday, orgTodayDate } from '@/lib/org-today'
import { useMemoRefusal } from '../page/use-memo-view'

/** The most a sharing reason takes (the server's limit). */
const REASON_MAX = 500

/** Ended without an approval: copies due after approval never go. */
const UNAPPROVED = new Set<MemoView['status']>(['REJECTED', 'WITHDRAWN', 'CANCELLED', 'DISCARDED'])

/**
 * People with access (design §12, D9; ADR-0050, flow D1), in the right column of every memo page: the **Authors**
 * (initiator and co-authors), the **Copies** (a person, position or list, with when it goes and whether it went) and the
 * people it is **Shared with** (by whom, until when, why, with Revoke). Then who else reads it, and the buttons Share,
 * Copy to… and Copies and receipts. Everyone who reads the memo sees the card; the buttons show only to those the
 * server lets act.
 */
export function PeopleWithAccess({
  memo,
  me,
  onProblem,
}: {
  memo: MemoView
  me: string | undefined
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const [confirm, confirmDialog] = useConfirm()
  const queryClient = useQueryClient()
  const copies = useQuery(listMemoCopiesOptions({ path: { id: memo.id } }))
  const shares = useQuery(listMemoSharesOptions({ path: { id: memo.id } }))
  const [dialog, setDialog] = useState<'share' | 'copy' | 'receipts' | undefined>()
  // The receipts are the authors' and the auditors' (design E03 §7); others are not offered them.
  const author = memo.readingAs === 'INITIATOR' || memo.readingAs === 'COAUTHOR'
  // Authors and approvers share while it is live; once it has ended, its authors (the ended boards), and a discarded
  // draft nobody.
  const ended = ENDED.has(memo.status)
  const sharer = memo.status !== 'DISCARDED' && (author || (memo.readingAs === 'APPROVER' && !ended))
  const copyList = copies.data?.copies ?? []
  const shareList = shares.data ?? []
  const access = useMyAccess(!author && copyList.length > 0)
  const receipts = copyList.length > 0 && (author || holds(access.data, PERMISSION.auditRead))
  const unapproved = UNAPPROVED.has(memo.status)
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: listMemoCopiesQueryKey({ path: { id: memo.id } }) }),
      queryClient.invalidateQueries({ queryKey: listMemoSharesQueryKey({ path: { id: memo.id } }) }),
    ])
  const close = () => {
    setDialog(undefined)
  }
  const done = () => {
    setDialog(undefined)
    void refresh()
  }
  const revoke = async (shareId: string) => {
    try {
      await revokeMemoShare({ path: { id: memo.id, shareId }, throwOnError: true })
      await refresh()
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    }
  }
  const you = (person: { id: string; name: string }) =>
    person.id === me ? intl.formatMessage(amv.you, { name: person.name }) : person.name
  const authors = [
    ...(memo.initiator ? [{ person: memo.initiator, role: intl.formatMessage(am.initiator) }] : []),
    ...memo.coauthors.map((person) => ({ person, role: intl.formatMessage(am.coauthor) })),
  ]
  const buttons = sharer || Boolean(copies.data?.canEdit) || Boolean(copies.data?.canAdd) || receipts
  // Nothing to list (an imported memo): say who can read it rather than show an empty card.
  const nobody =
    copies.isSuccess &&
    shares.isSuccess &&
    memo.readingAs !== 'COPY' &&
    authors.length === 0 &&
    copyList.length === 0 &&
    shareList.length === 0 &&
    memo.route.length === 0 &&
    !buttons

  return (
    <AsideCard id="memo-access" title={intl.formatMessage(am.title)}>
      {memo.readingAs === 'COPY' ? (
        <p role="note" className="rounded-md border bg-muted px-3 py-2 text-sm">
          {intl.formatMessage(am.copyNotice)}
        </p>
      ) : null}
      {authors.length > 0 ? (
        <Group title={intl.formatMessage(am.authors)}>
          {authors.map(({ person, role }) => (
            <PersonLine key={person.id} name={you(person)} initialsFrom={person.name} detail={role} />
          ))}
        </Group>
      ) : null}
      {copyList.length > 0 ? (
        <Group title={intl.formatMessage(am.copies)}>
          {copyList.map((c) => (
            <PersonLine
              key={c.id}
              name={c.recipient.name}
              detail={copyLine(intl, c)}
              end={<CopyState copy={c} unapproved={unapproved} />}
            />
          ))}
        </Group>
      ) : null}
      {unapproved && copyList.some((c) => !c.sentAt) ? (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(amv.notSentBecause, { status: memo.status })}
        </p>
      ) : null}
      {shareList.length > 0 ? (
        <Group title={intl.formatMessage(am.shared)}>
          {shareList.map((s) => (
            <PersonLine
              key={s.id}
              name={s.person.name}
              detail={
                s.expiresAt
                  ? intl.formatMessage(amv.sharedByUntil, {
                      name: s.grantedBy.name,
                      date: intl.formatDate(s.expiresAt, { dateStyle: 'medium' }),
                    })
                  : intl.formatMessage(amv.sharedBy, { name: s.grantedBy.name })
              }
              note={s.reason}
              end={
                s.canRevoke ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={intl.formatMessage(amv.revoke, { name: s.person.name })}
                    onClick={() => {
                      confirm({
                        title: intl.formatMessage(amv.revokeTitle, { name: s.person.name }),
                        description: intl.formatMessage(am.revokeText),
                        confirmLabel: intl.formatMessage(am.revoke),
                        destructive: true,
                        onConfirm: () => void revoke(s.id),
                      })
                    }}
                  >
                    {intl.formatMessage(am.revoke)}
                  </Button>
                ) : null
              }
            />
          ))}
        </Group>
      ) : null}
      {memo.status === 'DISCARDED' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.discardedOnly)}</p>
      ) : memo.route.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(ended ? am.approversReached : am.approversToo)}
        </p>
      ) : null}
      {nobody ? (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(amv.nobodyNamed, { level: memo.classification.name })}
        </p>
      ) : null}
      {memo.status === 'IN_REVIEW' && memo.readingAs === 'INITIATOR' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.copiesAgain)}</p>
      ) : null}
      {buttons ? (
        <div className="flex flex-wrap gap-2">
          {sharer ? (
            <Button
              variant="outline"
              onClick={() => {
                setDialog('share')
              }}
            >
              {intl.formatMessage(am.share)}
            </Button>
          ) : null}
          {copies.data?.canEdit || copies.data?.canAdd ? (
            <Button
              variant="outline"
              onClick={() => {
                setDialog('copy')
              }}
            >
              {intl.formatMessage(am.copyTo)}
            </Button>
          ) : null}
          {receipts ? (
            <Button
              variant="outline"
              onClick={() => {
                setDialog('receipts')
              }}
            >
              {intl.formatMessage(am.receipts)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {dialog === 'share' ? <ShareDialog memoId={memo.id} onClose={close} onDone={done} /> : null}
      {dialog === 'copy' && copies.data ? (
        <CopyToDialog
          memoId={memo.id}
          adding={!copies.data.canEdit}
          // The memo as the page has it now: saving approvers or details moves its version after the copies were read.
          memoVersion={memo.version}
          copies={copyList}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {confirmDialog}
      {dialog === 'receipts' ? <ReceiptsDialog memoId={memo.id} copies={copyList} onClose={close} /> : null}
    </AsideCard>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="flex flex-col divide-y divide-hover">{children}</ul>
    </div>
  )
}

/** "position · 2 people · after approval": what the copy is, how many it reached, and when it goes. */
function copyLine(intl: ReturnType<typeof useIntl>, c: CopyView): string {
  const kind = intl.formatMessage(
    c.recipient.kind === 'POSITION' ? am.kindPosition : c.recipient.kind === 'LIST' ? am.kindList : am.kindPerson,
  )
  const when = intl.formatMessage(c.sendWhen === 'AT_SUBMIT' ? am.atSubmit : am.afterApproval).toLocaleLowerCase()
  return c.recipient.kind !== 'USER' && c.sent > 0
    ? intl.formatMessage(amv.copyLine, { kind, people: c.sent, when })
    : intl.formatMessage(amv.copyLineOne, { kind, when })
}

/** Sent, After approval (still to go), At submit (a draft's) or Not sent (the memo ended without an approval). */
function CopyState({ copy, unapproved }: { copy: CopyView; unapproved: boolean }) {
  const intl = useIntl()
  if (copy.sentAt) return <Badge tone="ok">{intl.formatMessage(am.sent)}</Badge>
  if (unapproved) return <Badge tone="neutral">{intl.formatMessage(am.notSent)}</Badge>
  return (
    <Badge tone="muted">{intl.formatMessage(copy.sendWhen === 'AT_SUBMIT' ? am.atSubmit : am.afterApproval)}</Badge>
  )
}

export function ShareDialog({ memoId, onClose, onDone }: { memoId: string; onClose: () => void; onDone: () => void }) {
  const intl = useIntl()
  const refuse = useMemoRefusal(memoId)
  // A share ends on a day from today to a year ahead (the server's rule).
  const today = orgToday()
  const end = orgTodayDate()
  end.setFullYear(end.getFullYear() + 1)
  const lastDay = isoDay(end)
  // The fields are named as the API names them, so its field errors land under them; any other refusal goes to the
  // "Not done" alert.
  const form = useAppForm({ defaultValues: { userId: undefined as Picked | undefined, reason: '', expiresAt: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.shareTitle)}
      description={intl.formatMessage(am.shareHint)}
      submitLabel={intl.formatMessage(am.share)}
      cancelLabel={intl.formatMessage(am.cancel)}
      problemMessage={(error): Refusal => {
        const problem = isProblem(error) ? error : undefined
        if (problem?.errors?.length)
          return { fields: Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) }
        return refuse(problem)
      }}
      onSubmit={async ({ userId, reason, expiresAt }) => {
        if (!userId) return
        await shareMemo({
          path: { id: memoId },
          body: {
            userId: userId.id,
            reason: reason.trim(),
            expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
          },
          throwOnError: true,
        })
        onDone()
      }}
      onClose={onClose}
    >
      <form.AppField name="userId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(am.person)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                kind="user"
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(REASON_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(am.reason)} required rows={2} />}
      </form.AppField>
      {/* From today to a year ahead, said as the kit says dates (owner feedback 2026-12-19); empty: no end. */}
      <form.AppField name="expiresAt" validators={{ onDynamic: all(notBefore(today), notAfter(lastDay)) }}>
        {(field) => (
          <field.DateField
            label={intl.formatMessage(am.untilLabel)}
            hint={intl.formatMessage(am.untilHint)}
            optional
            min={today}
            max={lastDay}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
