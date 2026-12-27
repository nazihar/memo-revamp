import { useSelector } from '@tanstack/react-form'
import { FileText, Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { FindMemo } from '@/features/memo/find/FindMemo'
import { im } from '../memo/messages'
import { PURPOSES } from '../agenda/draft'
import { purposeLabels } from '../agenda/messages'
import type { ScheduleForm } from './form'
import { sm, smv } from './messages'

/** The longest title an agenda item takes (AgendaLimits.MAX_ITEM_TITLE). */
const MAX_TITLE = 300

/**
 * The first agenda items of a meeting without a committee (board 2): a title and what it is for, in the order typed.
 * "Add a memo" finds one the organiser reads (ADR-0086).
 * Enter adds the one being typed and leaves the field open for the next; one still in the field goes with the form.
 */
export function FirstItems({ form }: { form: ScheduleForm }) {
  const intl = useIntl()
  const items = useSelector(form.store, (s) => s.values.items)
  const typing = useSelector(form.store, (s) => s.values.typing)
  const field = useRef<HTMLInputElement>(null)
  const count = useRef(0)
  const [finding, setFinding] = useState(false)
  const add = () => {
    if (!typing?.title.trim()) return
    count.current += 1
    form.setFieldValue('items', [
      ...items,
      { key: String(count.current), title: typing.title.trim(), purpose: typing.purpose },
    ])
    form.setFieldValue('typing', { title: '', purpose: typing.purpose })
    field.current?.focus()
  }
  return (
    <>
      {items.length ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-2 rounded-md border py-1 ps-3 pe-1 text-sm">
              <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span dir="auto" className="min-w-0 break-words">
                  {item.title}
                </span>
                {item.memoId ? (
                  <span className="text-xs text-muted-foreground">{intl.formatMessage(im.memo)}</span>
                ) : null}
                <span className="text-xs text-muted-foreground">{intl.formatMessage(purposeLabels[item.purpose])}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(smv.removeItem, { title: item.title })}
                onClick={() => {
                  form.setFieldValue(
                    'items',
                    items.filter((x) => x.key !== item.key),
                  )
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {typing ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={intl.formatMessage(sm.itemTitle)} className="min-w-48 flex-1">
            {(p) => (
              <Input
                {...p}
                ref={field}
                dir="auto"
                maxLength={MAX_TITLE}
                value={typing.title}
                // The field opens on "Add an item": the title is what comes next.
                autoFocus
                onChange={(e) => {
                  form.setFieldValue('typing', { ...typing, title: e.target.value })
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  // Never the form's submit: an unfinished form would be sent from the agenda.
                  e.preventDefault()
                  add()
                }}
              />
            )}
          </Field>
          <Field label={intl.formatMessage(sm.itemPurpose)}>
            {(p) => (
              <SimpleSelect
                {...p}
                value={typing.purpose}
                onValueChange={(purpose) => {
                  form.setFieldValue('typing', { ...typing, purpose })
                }}
                options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
              />
            )}
          </Field>
          <Button type="button" variant="outline" onClick={add}>
            {intl.formatMessage(sm.addThis)}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              form.setFieldValue('typing', { title: '', purpose: 'DISCUSSION' })
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(sm.addItem)}
          </Button>
          <Button
            type="button"
            variant="outline"
            aria-expanded={finding}
            onClick={() => {
              setFinding(!finding)
            }}
          >
            <FileText aria-hidden="true" />
            {intl.formatMessage(sm.addMemo)}
          </Button>
        </div>
      )}
      {finding && !typing ? (
        <div className="rounded-md border p-3">
          <FindMemo
            focused
            exclude={items.flatMap((i) => (i.memoId ? [i.memoId] : []))}
            action={(memo, name) => (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-sm:min-h-11"
                aria-label={intl.formatMessage(smv.addNamed, { name })}
                onClick={() => {
                  form.setFieldValue('items', [
                    ...items,
                    { key: memo.memoId, title: memo.subject, purpose: 'DISCUSSION', memoId: memo.memoId },
                  ])
                  setFinding(false)
                }}
              >
                {intl.formatMessage(sm.addThis)}
              </Button>
            )}
          />
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(sm.agendaHint)}</p>
    </>
  )
}
