import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import {
  listClassificationLevelsOptions,
  listForumsOptions,
  listForumTypesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { cloneForum, createForum, dissolveForum, updateForum } from '@/api/generated/sdk.gen'
import type { ForumRequest, ForumResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { all, atMost, required, useAppForm, type AppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { fm, fmt, fmv } from './messages'
import { forumRefusal, refreshForums, suggestKey, today } from './shared'

/** The values of the new, edit and clone dialogs (redesign E02 T6c: the kit's forms). */
interface ForumValues {
  typeId: string
  name: string
  shortName: string
  code: string
  key: string
  parentId: string
  classificationId: string
  withMembers: boolean
  startsOn: string
}

function blank(overrides: Partial<ForumValues> = {}): ForumValues {
  return {
    typeId: '',
    name: '',
    shortName: '',
    code: '',
    key: '',
    parentId: '',
    classificationId: '',
    withMembers: true,
    startsOn: today(),
    ...overrides,
  }
}

/** Name, short name, code and (for a new committee) the workflow key, suggested from the name until it is typed. */
/** The server's rules for a committee's code and workflow key (`ForumTypeChecks.CODE`, `Forums.KEY`). */
const CODE = /^[A-Z0-9][A-Z0-9-]{0,9}$/
const KEY = /^[a-z][a-z0-9-]*$/

function NameFields({ form, withKey }: { form: AppForm<ForumValues>; withKey: boolean }) {
  const intl = useIntl()
  const terms = useTerms()
  const keyTyped = useRef(false)
  // A code or key the server would refuse is said at its field before sending (owner feedback 2026-12-19).
  const format =
    (pattern: RegExp, words: MessageDescriptor) =>
    ({ value }: { value: unknown }) =>
      typeof value === 'string' && value.trim() && !pattern.test(value.trim()) ? intl.formatMessage(words) : undefined
  return (
    <>
      <form.AppField
        name="name"
        validators={{ onDynamic: all(required, atMost(200)) }}
        listeners={{
          onChange: ({ value }) => {
            if (withKey && !keyTyped.current) form.setFieldValue('key', suggestKey(value), { dontUpdateMeta: true })
          },
        }}
      >
        {(field) => <field.TextField label={intl.formatMessage(fm.name)} required />}
      </form.AppField>
      <form.AppField name="shortName" validators={{ onDynamic: all(required, atMost(40)) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(fm.shortName)}
            hint={intl.formatMessage(fm.shortNameHint)}
            required
          />
        )}
      </form.AppField>
      <form.AppField name="code" validators={{ onDynamic: all(required, format(CODE, fm.codeFormat)) }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(fm.code)} hint={intl.formatMessage(fm.codeHint)} required>
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                className="w-40 uppercase"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.toUpperCase())
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      {withKey ? (
        <form.AppField name="key" validators={{ onDynamic: all(required, atMost(100), format(KEY, fm.keyFormat)) }}>
          {(field) => (
            <field.CustomField
              label={intl.formatMessage(fm.key)}
              hint={intl.formatMessage(fmt.keyHint, terms)}
              required
            >
              {(p) => (
                <Input
                  {...p}
                  dir="ltr"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    keyTyped.current = true
                    field.handleChange(e.target.value.toLowerCase())
                  }}
                />
              )}
            </field.CustomField>
          )}
        </form.AppField>
      ) : null}
    </>
  )
}

/** Reports to (another committee, optional) and classification (the type's default unless chosen). */
function PlacementFields({ form, self }: { form: AppForm<ForumValues>; self?: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const forums = useQuery(listForumsOptions())
  const levels = useQuery(listClassificationLevelsOptions())
  // The organisation's committees and classification levels, growing lists: Comboboxes (redesign E02 T3, design §5).
  // "No one" and "As the type says" stay the first choice of each, as on the native selects.
  return (
    <>
      <form.AppField name="parentId">
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(fm.reportsTo)}
            optional
            options={[
              { value: '', label: intl.formatMessage(fm.reportsToNone) },
              ...(forums.data ?? [])
                .filter((f) => f.id !== self && f.status === 'ACTIVE')
                .map((f) => ({
                  value: f.id,
                  label: intl.formatMessage(fmv.nameWithCode, { name: f.name, code: f.code }),
                })),
            ]}
            searchLabel={intl.formatMessage(fmt.search, terms)}
            emptyText={intl.formatMessage(fmt.searchEmpty, terms)}
          />
        )}
      </form.AppField>
      <form.AppField name="classificationId">
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(fm.classification)}
            options={[
              { value: '', label: intl.formatMessage(fm.classificationDefault) },
              ...(levels.data ?? []).map((l) => ({ value: l.id, label: l.name })),
            ]}
            searchLabel={intl.formatMessage(fm.searchClassifications)}
            emptyText={intl.formatMessage(fm.noClassifications)}
          />
        )}
      </form.AppField>
    </>
  )
}

/** The names and placement a create or an edit sends. */
function namesBody(v: ForumValues) {
  return {
    name: v.name.trim(),
    shortName: v.shortName.trim(),
    code: v.code.trim(),
    ...(v.parentId ? { parentId: v.parentId } : {}),
    ...(v.classificationId ? { classificationId: v.classificationId } : {}),
  }
}

/**
 * "New committee" (flow K1), a side sheet (a long form, redesign E09 design §3.2): type, name, short name, code,
 * workflow key, reports to and classification.
 */
export function NewForumDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const types = useQuery(listForumTypesOptions())
  const form = useAppForm({ defaultValues: blank() })
  const [idempotencyKey] = useState(newIdempotencyKey)
  const usable = (types.data ?? []).filter((t) => t.active && t.publishedVersion != null)

  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(fmt.add, terms)}
      submitLabel={intl.formatMessage(fm.create)}
      onSubmit={async (v) => {
        const body: ForumRequest = { typeId: v.typeId, key: v.key.trim(), ...namesBody(v) }
        try {
          const created = await createForum({
            headers: { 'Idempotency-Key': idempotencyKey },
            body,
            throwOnError: true,
          })
          await refreshForums(queryClient)
          await navigate({ to: '/committees/$forumId', params: { forumId: created.data.id } })
          return undefined
        } catch (problem) {
          return forumRefusal(intl, terms, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="typeId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(fm.type)}
            required
            options={usable.map((t) => ({ value: t.id, label: t.name }))}
            placeholder={intl.formatMessage(fm.chooseType)}
            searchLabel={intl.formatMessage(fm.searchTypes)}
            emptyText={intl.formatMessage(fm.noTypes)}
          />
        )}
      </form.AppField>
      <NameFields form={form} withKey />
      <PlacementFields form={form} />
    </FormDialog>
  )
}

/** "Edit" (K2 menu), a side sheet: names, code, reports to and classification; the key and type never change. */
export function EditForumDialog({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useAppForm({
    defaultValues: blank({
      name: forum.name,
      shortName: forum.shortName,
      code: forum.code,
      key: forum.key,
      parentId: forum.parentId ?? '',
      classificationId: forum.classificationId ?? '',
    }),
  })

  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(fmv.editForumTitle, { name: forum.name })}
      submitLabel={intl.formatMessage(fm.save)}
      onSubmit={async (v) => {
        try {
          await updateForum({
            path: { forumId: forum.id },
            headers: { 'If-Match': `"${String(forum.version)}"` },
            body: { key: forum.key, typeId: forum.typeId, ...namesBody(v) },
            throwOnError: true,
          })
          await refreshForums(queryClient)
          toast.show(intl.formatMessage(fm.saved), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && problem.status === 412) await refreshForums(queryClient)
          return forumRefusal(intl, terms, problem)
        }
      }}
      onClose={onClose}
    >
      <NameFields form={form} withKey={false} />
      <PlacementFields form={form} self={forum.id} />
      <p className="text-sm text-muted-foreground" dir="auto">
        {intl.formatMessage(fmv.fixedValues, { key: forum.key, type: forum.typeName })}
      </p>
    </FormDialog>
  )
}

/**
 * "Clone" (flow K5), a side sheet: a new name, short name, code and key; optionally the current members from a date.
 */
export function CloneForumDialog({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: blank() })
  const withMembers = useSelector(form.store, (s) => s.values.withMembers)
  const [idempotencyKey] = useState(newIdempotencyKey)

  return (
    <FormDialog
      form={form}
      side
      title={intl.formatMessage(fmv.cloneTitle, { name: forum.name })}
      description={intl.formatMessage(fmt.cloneLead, terms)}
      submitLabel={intl.formatMessage(fm.cloneSubmit)}
      onSubmit={async (v) => {
        try {
          const created = await cloneForum({
            path: { forumId: forum.id },
            headers: { 'Idempotency-Key': idempotencyKey },
            body: {
              name: v.name.trim(),
              shortName: v.shortName.trim(),
              code: v.code.trim(),
              key: v.key.trim(),
              withMembers: v.withMembers,
              ...(v.withMembers && v.startsOn ? { startsOn: v.startsOn } : {}),
            },
            throwOnError: true,
          })
          await refreshForums(queryClient)
          onClose()
          await navigate({ to: '/committees/$forumId', params: { forumId: created.data.id } })
          return undefined
        } catch (problem) {
          return forumRefusal(intl, terms, problem)
        }
      }}
      onClose={onClose}
    >
      <NameFields form={form} withKey />
      <form.AppField name="withMembers">
        {(field) => <field.CheckboxField label={intl.formatMessage(fm.copyMembers)} />}
      </form.AppField>
      {withMembers ? (
        <form.AppField name="startsOn">
          {(field) => (
            <field.DateField label={intl.formatMessage(fm.copyFrom)} hint={intl.formatMessage(fm.copyHint)} optional />
          )}
        </form.AppField>
      ) : null}
    </FormDialog>
  )
}

/** "Dissolve" (K2 menu): the date and a reason; the history stays and there is no way back. */
export function DissolveForumDialog({ forum, onClose }: { forum: ForumResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { dissolvedOn: today(), reason: '' } })

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fmv.dissolveTitle, { name: forum.name })}
      description={intl.formatMessage(fmt.dissolveLead, terms)}
      submitLabel={intl.formatMessage(fm.dissolveSubmit)}
      destructive
      onSubmit={async ({ dissolvedOn, reason }) => {
        try {
          await dissolveForum({
            path: { forumId: forum.id },
            headers: { 'If-Match': `"${String(forum.version)}"` },
            body: { reason: reason.trim(), ...(dissolvedOn ? { dissolvedOn } : {}) },
            throwOnError: true,
          })
          await refreshForums(queryClient)
          toast.show(intl.formatMessage(fm.saved), 'success')
          onClose()
          return undefined
        } catch (problem) {
          if (isProblem(problem) && problem.status === 412) await refreshForums(queryClient)
          return forumRefusal(intl, terms, problem)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="dissolvedOn">
        {(field) => <field.DateField label={intl.formatMessage(fm.dissolvedOn)} optional />}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(500)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(fm.dissolveReason)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}
