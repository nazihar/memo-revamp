import { Suspense } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import type { AppForm } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { mm } from '../memo-messages'
import { NoteEditorFrame } from '../notes/NoteEditorFrame'
import { NoteEditor } from '../notes/note-editor-lazy'
import { plainText, type NoteDoc } from '../notes/note-doc'
import { DECISION_RULES, REMARK_MAX, type DecisionKind, type DecisionValues } from './decision-kinds'
import { dm, dmv } from './decide-messages'

/** The field's label: an answer and an opinion are what the person writes; a few optional remarks have their own name. */
function labelOf(kind: DecisionKind): MessageDescriptor {
  if (kind === 'answer') return mm.answerText
  if (kind === 'opinion') return mm.opinionText
  if (DECISION_RULES[kind].remark === 'required') return mm.remark
  if (kind === 'withdraw') return dm.reasonOptional
  if (kind === 'submit' || kind === 'resubmit') return dm.coveringNoteOptional
  if (kind === 'close') return dm.closingRemarkOptional
  return mm.remarkOptional
}

/** What a required remark says when it is left empty (the `MemoDialogs` board). */
function missingOf(kind: DecisionKind): MessageDescriptor {
  if (kind === 'answer') return dm.answerRequired
  if (kind === 'opinion') return dm.opinionRequired
  return mm.remarkRequired
}

/** The remarks' placeholders (the `MemoDialogs` board), in the note editor or the plain box. */
const PLACEHOLDERS: Partial<Record<DecisionKind, MessageDescriptor>> = {
  approve: dm.placeholderNoteSheet,
  recommend: dm.placeholderNoteSheet,
  return: dm.placeholderReturn,
  reject: dm.placeholderReject,
  sendBack: dm.placeholderSendBack,
  forward: dm.placeholderForward,
  delegate: dm.placeholderDelegate,
  ask: dm.placeholderAsk,
  refer: dm.placeholderRefer,
  answer: dm.placeholderAnswer,
  opinion: dm.placeholderOpinion,
  recuse: dm.placeholderRecuse,
}

/**
 * A decision's remark (design §7): "Remark" with its rule, or "Remark (optional)". The remarks that go on the note sheet
 * (ADR-0049) are written with the note editor, inside the kit's `CustomField`, and say so under the field; the others
 * are a plain text box with its count. Its error goes under the field and takes the focus on submit.
 */
export function RemarkField({
  form,
  kind,
  onDoc,
}: {
  form: AppForm<DecisionValues>
  kind: DecisionKind
  /** A rich remark's note as the editor writes it. */
  onDoc: (doc: NoteDoc) => void
}) {
  const intl = useIntl()
  const rule = DECISION_RULES[kind]
  if (rule.remark === 'none') return null
  const required = rule.remark === 'required'
  const label = intl.formatMessage(labelOf(kind))
  const hint = PLACEHOLDERS[kind]
  const placeholder = hint ? intl.formatMessage(hint) : undefined
  const check = ({ value }: { value: string }) => {
    const text = value.trim()
    if (required && !text) return intl.formatMessage(missingOf(kind))
    if (text.length > REMARK_MAX) return intl.formatMessage(dmv.tooLong, { max: REMARK_MAX })
    return undefined
  }
  return (
    <form.AppField name="remark" validators={{ onDynamic: check }}>
      {(field) => (
        <field.CustomField
          label={label}
          required={required}
          hint={rule.rich ? intl.formatMessage(dm.remarkHint) : undefined}
        >
          {(p) =>
            rule.rich ? (
              <Suspense fallback={<NoteEditorFrame />}>
                <NoteEditor
                  label={label}
                  placeholder={placeholder}
                  control={{
                    describedBy: p['aria-describedby'],
                    invalid: p['aria-invalid'],
                    required: p['aria-required'],
                  }}
                  onChange={(doc) => {
                    onDoc(doc)
                    field.handleChange(plainText(doc))
                  }}
                />
              </Suspense>
            ) : (
              <div className="flex flex-col gap-1">
                <Textarea
                  {...p}
                  name={field.name}
                  rows={4}
                  maxLength={REMARK_MAX}
                  placeholder={placeholder}
                  value={field.state.value}
                  onBlur={() => {
                    field.handleBlur()
                  }}
                  onChange={(e) => {
                    field.handleChange(e.target.value)
                  }}
                />
                <p className="text-end text-xs text-muted-foreground">
                  {intl.formatMessage(dmv.count, { count: field.state.value.length, max: REMARK_MAX })}
                </p>
              </div>
            )
          }
        </field.CustomField>
      )}
    </form.AppField>
  )
}
