import { Suspense } from 'react'
import { defineMessage, useIntl, type MessageDescriptor } from 'react-intl'
import { all, atMost, required, type AppForm } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { mm } from '../memo-messages'
import { NoteEditorFrame } from '../notes/NoteEditorFrame'
import { NoteEditor } from '../notes/note-editor-lazy'
import { plainText, type NoteDoc } from '../notes/note-doc'
import { DECISION_RULES, REMARK_MAX, type DecisionKind, type DecisionValues } from './decision-kinds'
import { dm, dmv } from './decide-messages'

/**
 * The field's label: an answer and an opinion are what the person writes; a few optional remarks have their own name.
 * An optional one gets the kit's "(optional)" after it (owner feedback 2026-12-19), not in its words.
 */
function labelOf(kind: DecisionKind): MessageDescriptor {
  if (kind === 'answer') return mm.answerText
  if (kind === 'opinion') return mm.opinionText
  if (DECISION_RULES[kind].remark === 'required') return mm.remark
  if (kind === 'withdraw') return dm.reason
  if (kind === 'submit' || kind === 'resubmit') return dm.coveringNote
  if (kind === 'close') return dm.closingRemark
  return mm.remark
}

/** The kit's "(optional)" (ui/field), for the name the note editor is read out by: it has no <label> of its own. */
const optionalWords = defineMessage({ id: 'form.optional', defaultMessage: '(optional)' })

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
 * A decision's remark (design §7): "Remark" with its rule, or "Remark (optional)" (the kit's marker). The remarks that go on the note sheet
 * (ADR-0049) are written with the note editor, inside the kit's `CustomField`, and say so under the field; the others
 * are a plain text box with its count. Its error goes under the field and takes the focus on submit.
 */
export function RemarkField({
  form,
  kind,
  initial,
  onDoc,
}: {
  form: AppForm<DecisionValues>
  kind: DecisionKind
  /** A rich remark's note kept from the last time the dialog was open. */
  initial?: NoteDoc
  /** A rich remark's note as the editor writes it. */
  onDoc: (doc: NoteDoc) => void
}) {
  const intl = useIntl()
  const rule = DECISION_RULES[kind]
  if (rule.remark === 'none') return null
  const needed = rule.remark === 'required'
  const label = intl.formatMessage(labelOf(kind))
  const hint = PLACEHOLDERS[kind]
  const placeholder = hint ? intl.formatMessage(hint) : undefined
  // The kit's words: "Required." and "At most 4,000 characters." (owner feedback 2026-12-19).
  const check = needed ? all(required, atMost(REMARK_MAX)) : atMost(REMARK_MAX)
  return (
    <form.AppField name="remark" validators={{ onDynamic: check }}>
      {(field) => (
        <field.CustomField
          label={label}
          required={needed}
          optional={!needed}
          hint={rule.rich ? intl.formatMessage(dm.remarkHint) : undefined}
        >
          {(p) =>
            rule.rich ? (
              <Suspense fallback={<NoteEditorFrame />}>
                <NoteEditor
                  {...(initial ? { initial } : {})}
                  label={needed ? label : `${label} ${intl.formatMessage(optionalWords)}`}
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
