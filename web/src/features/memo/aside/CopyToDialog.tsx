import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listDistributionListsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { addMemoCopies, replaceMemoCopies } from '@/api/generated/sdk.gen'
import type { CopyView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { required, useAppForm, type FormError, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker } from '@/features/org/PeoplePicker'
import { am, amv } from './access-messages'
import { useMemoRefusal } from '../page/use-memo-view'
import { PersonLine } from './PersonLine'

/** A recipient in the dialog: who, and when they get the copy. */
export interface CopyRow {
  kind: CopyView['recipient']['kind']
  id: string
  name: string
  sendWhen: CopyView['sendWhen']
}

/**
 * Copy to (design §12, the `MemoParts` board, ADR-0050) on the kit's `FormDialog form`: the recipients are one array
 * field. Add a person, a position or a distribution list; each unsent row has "When to send to {name}" (At submit or
 * After approval) while the memo is a draft or returned. After approval (`adding`) recipients can only be added and go
 * at once, so the list starts empty and must have someone. Copies already sent are listed and cannot change. The
 * replacement carries the memo's version (`If-Match`).
 */
export function CopyToDialog({
  memoId,
  adding,
  memoVersion,
  copies,
  onClose,
  onDone,
}: {
  memoId: string
  /** After approval: recipients can only be added, and go at once. */
  adding: boolean
  memoVersion: number
  copies: readonly CopyView[]
  onClose: () => void
  onDone: () => void
}) {
  const intl = useIntl()
  const refuse = useMemoRefusal(memoId)
  const lists = useQuery(listDistributionListsOptions())
  const unsent: CopyRow[] = copies
    .filter((c) => !c.sentAt)
    .map((c) => ({ kind: c.recipient.kind, id: c.recipient.id, name: c.recipient.name, sendWhen: c.sendWhen }))
  const sent = copies.filter((c) => c.sentAt)
  const form = useAppForm({ defaultValues: { copies: adding ? [] : unsent } })
  const kindWord = (kind: CopyRow['kind']) =>
    intl.formatMessage(kind === 'POSITION' ? am.kindPosition : kind === 'LIST' ? am.kindList : am.kindPerson)
  // After approval the list starts empty and must have someone: the kit's "Required." (owner feedback 2026-12-19).
  const atLeastOne = ({ value }: { value: CopyRow[] }): FormError | undefined =>
    adding ? required({ value }) : undefined

  return (
    <FormDialog
      form={form}
      size="list"
      title={intl.formatMessage(am.copyTitle)}
      description={intl.formatMessage(am.copyLead)}
      submitLabel={intl.formatMessage(am.save)}
      cancelLabel={intl.formatMessage(am.cancel)}
      problemMessage={(error): Refusal => {
        const problem = isProblem(error) ? error : undefined
        if (problem?.errors?.length)
          return { fields: Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) }
        return refuse(problem)
      }}
      onSubmit={async (value) => {
        const body = { copies: value.copies.map(({ kind, id, sendWhen }) => ({ kind, id, sendWhen })) }
        if (adding) await addMemoCopies({ path: { id: memoId }, body, throwOnError: true })
        else
          await replaceMemoCopies({
            path: { id: memoId },
            body,
            headers: { 'If-Match': `"${String(memoVersion)}"` },
            throwOnError: true,
          })
        onDone()
      }}
      onClose={onClose}
    >
      <form.AppField name="copies" mode="array" validators={{ onDynamic: atLeastOne }}>
        {(field) => {
          const rows = field.state.value
          const add = (row: Omit<CopyRow, 'sendWhen'>) => {
            if (rows.some((r) => r.kind === row.kind && r.id === row.id)) return
            if (sent.some((c) => c.recipient.kind === row.kind && c.recipient.id === row.id)) return
            field.pushValue({ ...row, sendWhen: 'AFTER_APPROVAL' })
            field.handleBlur()
          }
          return (
            <div className="flex flex-col gap-3">
              <div className="grid gap-2 sm:grid-cols-3">
                {/* The array's own error ("Required.") sits under the first adder. */}
                <field.CustomField label={intl.formatMessage(am.addPerson)} required={adding}>
                  {(p) => (
                    <PeoplePicker
                      id={p.id}
                      describedBy={p['aria-describedby']}
                      invalid={p['aria-invalid']}
                      kind="user"
                      onChange={(picked) => {
                        if (picked) add({ kind: 'USER', id: picked.id, name: picked.label })
                      }}
                    />
                  )}
                </field.CustomField>
                <Field label={intl.formatMessage(am.addPosition)}>
                  {(p) => (
                    <PeoplePicker
                      id={p.id}
                      kind="position"
                      onChange={(picked) => {
                        if (picked) add({ kind: 'POSITION', id: picked.id, name: picked.label })
                      }}
                    />
                  )}
                </Field>
                <Field label={intl.formatMessage(am.addList)}>
                  {(p) => (
                    // The organisation's distribution lists (a Combobox, redesign E02 design §5). Choosing one adds it.
                    <ComboboxSelect
                      {...p}
                      value={null}
                      placeholder={intl.formatMessage(am.chooseList)}
                      onValueChange={(next) => {
                        const list = lists.data?.find((l) => l.id === next)
                        if (list) add({ kind: 'LIST', id: list.id, name: list.name })
                      }}
                      options={(lists.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
                      searchLabel={intl.formatMessage(am.searchLists)}
                      emptyText={intl.formatMessage(am.noLists)}
                    />
                  )}
                </Field>
              </div>
              {rows.length === 0 && sent.length === 0 ? (
                <p className="text-sm text-muted-foreground">{intl.formatMessage(am.noCopiesYet)}</p>
              ) : (
                <ul className="flex flex-col divide-y rounded-md border px-3">
                  {sent.map((c) => (
                    <PersonLine
                      key={c.id}
                      name={c.recipient.name}
                      detail={kindWord(c.recipient.kind)}
                      end={<span className="text-xs text-muted-foreground">{intl.formatMessage(am.sent)}</span>}
                    />
                  ))}
                  {rows.map((row, i) => (
                    <PersonLine
                      key={`${row.kind}-${row.id}`}
                      name={row.name}
                      detail={kindWord(row.kind)}
                      end={
                        <>
                          {adding ? null : (
                            <form.AppField name={`copies[${i}].sendWhen`}>
                              {(when) => (
                                <when.SelectField<CopyRow['sendWhen']>
                                  label={
                                    <span className="sr-only">
                                      {intl.formatMessage(amv.sendWhen, { name: row.name })}
                                    </span>
                                  }
                                  className="gap-0"
                                  options={[
                                    { value: 'AT_SUBMIT', label: intl.formatMessage(am.atSubmit) },
                                    { value: 'AFTER_APPROVAL', label: intl.formatMessage(am.afterApproval) },
                                  ]}
                                />
                              )}
                            </form.AppField>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={intl.formatMessage(amv.remove, { name: row.name })}
                            onClick={() => {
                              field.removeValue(i)
                            }}
                          >
                            <X aria-hidden="true" />
                          </Button>
                        </>
                      }
                    />
                  ))}
                </ul>
              )}
            </div>
          )
        }}
      </form.AppField>
    </FormDialog>
  )
}
