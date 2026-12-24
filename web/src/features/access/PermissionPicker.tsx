import { useSelector } from '@tanstack/react-form'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import type { PermissionInfo } from '@/api/generated/types.gen'
import { useEditable } from '@/components/admin/read-only-context'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldError } from '@/components/ui/field'
import { formatFormError, useFieldContext } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { am, amv, catalogueLabel } from './access-messages'
import { groupPermissions } from './permission-groups'

/** The permissions as checkboxes in their five groups, with the count chosen, the two tags' key and their errors. */
export function PermissionPicker({ permissions, total }: { permissions: readonly PermissionInfo[]; total: number }) {
  const intl = useIntl()
  const editable = useEditable()
  const field = useFieldContext<string[]>()
  const chosen = useSelector(field.store, (s) => s.value)
  const error = formatFormError(intl, useSelector(field.store, (s): unknown[] => s.meta.errors)[0])
  const base = useId()
  const keyId = `${base}-key`
  const errorId = `${base}-error`
  const describedBy = [keyId, error ? errorId : undefined].filter(Boolean).join(' ')
  const picked = new Set(chosen)
  const tags = (p: PermissionInfo) => (
    <>
      {p.privileged ? <Badge tone="muted">{intl.formatMessage(am.tagAdmin)}</Badge> : null}
      {p.scopable ? <Badge tone="muted">{intl.formatMessage(am.tagPerUnit)}</Badge> : null}
    </>
  )
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="m-0 flex min-w-0 flex-col gap-3 p-0">
      <legend className="mb-1 flex w-full flex-wrap items-baseline gap-x-2 text-sm font-medium">
        <span>{intl.formatMessage(am.permissions)}</span>
        <span className="text-xs font-normal text-muted-foreground">
          {editable
            ? intl.formatMessage(amv.chosenOf, { count: chosen.length, total })
            : intl.formatMessage(amv.permissionCount, { count: permissions.length })}
        </span>
      </legend>
      <p id={keyId} className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <Badge tone="muted">{intl.formatMessage(am.tagAdmin)}</Badge>
          {intl.formatMessage(am.privileged)}
        </span>
        <span className="flex items-center gap-2">
          <Badge tone="muted">{intl.formatMessage(am.tagPerUnit)}</Badge>
          {intl.formatMessage(am.scopable)}
        </span>
      </p>
      <FieldError id={errorId}>{error}</FieldError>
      <div className="columns-1 gap-4 lg:columns-2">
        {groupPermissions(permissions).map((group) => (
          <fieldset key={group.id} className="m-0 mb-4 min-w-0 break-inside-avoid rounded-md border p-0">
            <legend className="ms-3 px-1 text-xs font-medium text-muted-foreground">
              {intl.formatMessage(group.label)}
            </legend>
            <div className="divide-y">
              {group.items.map((p) => (
                <Label key={p.key} className="items-start px-3 py-2 font-normal">
                  <Checkbox
                    checked={picked.has(p.key)}
                    disabled={!editable}
                    aria-describedby={describedBy}
                    aria-invalid={error ? true : undefined}
                    className="mt-0.5"
                    onCheckedChange={(checked) => {
                      const next = new Set(picked)
                      if (checked) next.add(p.key)
                      else next.delete(p.key)
                      field.handleChange([...next])
                      field.handleBlur()
                    }}
                  />
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{catalogueLabel(intl, p.key)}</span>
                    {tags(p)}
                  </span>
                </Label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </fieldset>
  )
}
