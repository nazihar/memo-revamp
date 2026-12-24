// Invite a user, with what they start with (feature updates, item 23): a role and where it applies, the clearance and a
// position, all optional and each shown only to an administrator who may give it. The server gives everything in the one
// step that makes the account, so an invitation never arrives half set up.
import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listClassificationLevelsOptions,
  listOrgUnitsOptions,
  listPermissionsOptions,
  listRolesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { inviteUser } from '@/api/generated/sdk.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import { all, email as emailAddress, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { am, roleName } from '@/features/access/access-messages'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { newIdempotencyKey } from '@/lib/idempotency'
import { um, umv } from './users-messages'

/** The lowest clearance, which everyone starts with: choosing it asks for nothing. */
const LOWEST = 'lowest'

/** The field a refusal of the server belongs to, by its reason. */
const REFUSED = {
  ROLE_GONE: 'roleId',
  NOT_SCOPABLE: 'roleUnitId',
  CLEARANCE_GONE: 'clearanceLevelId',
  POSITION_GONE: 'position',
  OVERLAP: 'position',
} as const

const isRefused = (reason: string | undefined): reason is keyof typeof REFUSED =>
  reason !== undefined && Object.hasOwn(REFUSED, reason)

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const access = useMyAccess()
  const canGrant = holds(access.data, PERMISSION.rolesManage)
  const canClear = holds(access.data, PERMISSION.classificationsManage)
  const canPlace = holds(access.data, PERMISSION.orgManage)
  const roles = useQuery({ ...listRolesOptions(), enabled: canGrant })
  const permissions = useQuery({ ...listPermissionsOptions(), enabled: canGrant })
  const units = useQuery({ ...listOrgUnitsOptions(), enabled: canGrant })
  const levels = useQuery({ ...listClassificationLevelsOptions(), enabled: canClear })
  const form = useAppForm({
    defaultValues: {
      email: '',
      displayName: '',
      tenantAdmin: false,
      roleId: '',
      roleUnitId: '',
      clearanceLevelId: LOWEST,
      position: null as Picked | null,
    },
  })
  // One key per invitation: a double click or a retry after a lost response creates the user once.
  const [key] = useState(() => newIdempotencyKey())
  const roleId = useSelector(form.store, (s) => s.values.roleId)
  const role = roles.data?.find((r) => r.id === roleId)
  const perUnit = new Set((permissions.data ?? []).filter((p) => p.scopable).map((p) => p.key))
  const scopable = role?.permissions.some((p) => perUnit.has(p)) ?? false

  const refusal = (error: unknown): Refusal => {
    if (problemType(error) === PROBLEM.stepUpRequired) return {}
    if (!isProblem(error)) return intl.formatMessage(um.failed)
    if (error.errors?.some((f) => f.field === 'email')) {
      return { fields: { email: intl.formatMessage(formMessages.taken) } }
    }
    if (isRefused(error.reason)) {
      // What was chosen is gone or taken: read the lists again, so the next choice is a current one.
      void queryClient.invalidateQueries()
      return { fields: { [REFUSED[error.reason]]: intl.formatMessage(um[error.reason]) } }
    }
    return intl.formatMessage(um.failed)
  }

  return (
    <FormDialog
      form={form}
      size="list"
      title={intl.formatMessage(um.inviteTitle)}
      description={intl.formatMessage(um.inviteLead)}
      submitLabel={intl.formatMessage(um.send)}
      cancelLabel={intl.formatMessage(um.cancel)}
      problemMessage={refusal}
      onSubmit={async (value) => {
        const email = value.email.trim()
        await withStepUp(() =>
          inviteUser({
            body: {
              email,
              displayName: value.displayName.trim(),
              tenantAdmin: value.tenantAdmin,
              ...(value.roleId ? { roleId: value.roleId } : {}),
              ...(value.roleId && scopable && value.roleUnitId ? { roleUnitId: value.roleUnitId } : {}),
              ...(value.clearanceLevelId !== LOWEST ? { clearanceLevelId: value.clearanceLevelId } : {}),
              ...(value.position ? { positionId: value.position.id } : {}),
            },
            headers: { 'Idempotency-Key': key },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(umv.sent, { email }))
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <form.AppField name="email" validators={{ onDynamic: all(required, emailAddress) }}>
        {(field) => <field.TextField label={intl.formatMessage(um.email)} required type="email" autoComplete="off" />}
      </form.AppField>
      <form.AppField name="displayName" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label={intl.formatMessage(um.name)} required autoComplete="off" />}
      </form.AppField>
      <form.AppField name="tenantAdmin">
        {(field) => (
          <field.CheckboxField label={intl.formatMessage(um.makeAdmin)} hint={intl.formatMessage(um.makeAdminHint)} />
        )}
      </form.AppField>
      {canGrant || canClear || canPlace ? (
        <section aria-labelledby="invite-starts-with" className="flex flex-col gap-4 border-t pt-4">
          <div>
            <h3 id="invite-starts-with" className="text-sm font-semibold">
              {intl.formatMessage(um.startsWith)}
            </h3>
            <p className="text-sm text-muted-foreground">{intl.formatMessage(um.startsWithLead)}</p>
          </div>
          {canPlace ? (
            <form.AppField name="position">
              {(field) => (
                <field.CustomField label={intl.formatMessage(um.position)} optional>
                  {(p) => (
                    <PeoplePicker
                      id={p.id}
                      kind="position"
                      {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
                      {...(p['aria-invalid'] ? { invalid: true } : {})}
                      {...(field.state.value ? { value: field.state.value } : {})}
                      onChange={(next) => {
                        field.handleChange(next ?? null)
                        field.handleBlur()
                      }}
                    />
                  )}
                </field.CustomField>
              )}
            </form.AppField>
          ) : null}
          {canGrant ? (
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <form.AppField name="roleId">
                {(field) => (
                  <field.ComboboxField
                    label={intl.formatMessage(am.role)}
                    options={[
                      { value: '', label: intl.formatMessage(um.noRole) },
                      // Everyone holds the User role already: it is not offered.
                      ...(roles.data ?? [])
                        .filter((r) => r.builtIn !== 'user')
                        .map((r) => ({ value: r.id, label: roleName(intl, r) })),
                    ]}
                    searchLabel={intl.formatMessage(am.searchRoles)}
                    emptyText={intl.formatMessage(am.noRolesFound)}
                  />
                )}
              </form.AppField>
              {role ? (
                <form.AppField name="roleUnitId">
                  {(field) => (
                    <field.ComboboxField
                      label={intl.formatMessage(am.scope)}
                      hint={intl.formatMessage(scopable ? am.scopeHint : am.wholeOrganisationOnly)}
                      disabled={!scopable}
                      options={[
                        { value: '', label: intl.formatMessage(am.wholeOrganisation) },
                        ...(units.data ?? []).map((u) => ({ value: u.id, label: u.name })),
                      ]}
                      searchLabel={intl.formatMessage(am.searchUnits)}
                      emptyText={intl.formatMessage(am.noUnitsFound)}
                    />
                  )}
                </form.AppField>
              ) : null}
            </div>
          ) : null}
          {canClear && levels.data?.length ? (
            <form.AppField name="clearanceLevelId">
              {(field) => (
                <field.SelectField
                  label={intl.formatMessage(am.clearance)}
                  hint={intl.formatMessage(am.clearanceLead)}
                  options={levels.data.map((l, i) => ({ value: i === 0 ? LOWEST : l.id, label: l.name }))}
                />
              )}
            </form.AppField>
          ) : null}
        </section>
      ) : null}
    </FormDialog>
  )
}
