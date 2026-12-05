import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { MemoField } from '@/api/generated/types.gen'
import { useEditable } from '@/components/admin/read-only-context'
import { MetadataFields, type MetadataState } from '@/features/memo/MetadataFields'
import { FieldsTab } from './FieldsTab'
import { tm } from './messages'
import { TemplateBlock } from './TemplateBlock'

/**
 * The Form tab (design §4.3, redesign E07 T5): what the author fills in. The fields with their actions and the template
 * (moved here from Settings) on the start side; on the end side a preview of the form as the author sees it, which
 * follows every change before it is saved. Below the large breakpoint the preview comes last.
 */
export function FormTab({
  typeId,
  number,
  revision,
  fields,
  onChange,
  added,
  published,
}: {
  typeId: string
  number: number
  revision: number
  fields: MemoField[]
  onChange: (fields: MemoField[]) => void
  added: ReadonlySet<string>
  published: ReadonlySet<string>
}) {
  const intl = useIntl()
  const editable = useEditable()
  const [preview, setPreview] = useState<MetadataState>({ values: {}, labels: {} })

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-labelledby="fields-title" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex flex-col gap-1">
            <h2 id="fields-title" className="text-base font-semibold">
              {intl.formatMessage(tm.fieldsTitle)}
            </h2>
            <p className="text-sm text-muted-foreground">{intl.formatMessage(tm.fieldsLead)}</p>
          </div>
          <FieldsTab fields={fields} onChange={onChange} added={added} published={published} />
        </section>
        <TemplateBlock typeId={typeId} number={number} revision={revision} draft={editable} />
      </div>
      <section
        aria-labelledby="preview-title"
        className="flex min-w-0 flex-col gap-3 rounded-lg border bg-muted/30 p-4"
      >
        <div className="flex flex-col gap-1">
          <h2 id="preview-title" className="text-base font-semibold">
            {intl.formatMessage(tm.preview)}
          </h2>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(tm.previewLead)}</p>
        </div>
        <MetadataFields
          fields={fields}
          state={preview}
          onChange={(key, value, label) => {
            setPreview((s) => ({
              values: { ...s.values, [key]: value },
              labels: label ? { ...s.labels, [key]: label } : s.labels,
            }))
          }}
        />
      </section>
    </div>
  )
}
