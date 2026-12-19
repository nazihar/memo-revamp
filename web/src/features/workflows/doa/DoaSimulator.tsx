// "Who approves this?" (redesign E07 T8, design §4.6, the Doa boards): a memo tried against a version, and who would
// have to approve it today, group by group: each position or role the rule names, who holds it and who acts for them
// under a substitution in force, to its last day (X6).
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { simulateDoa } from '@/api/generated/sdk.gen'
import type { DoaSimulationMember, DoaSimulationResponse, DoaVersionResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { all, FormRefusal, required, useAppForm, useFormSubmit, type FormError } from '@/components/ui/form'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { formatIsoDay } from '@/lib/day'
import { cn } from '@/lib/utils'
import { dm, dmv } from '../doa-messages'
import { useDoaNames } from '../doa-names'

/** The member's holder today, and who acts for them: "Nusrat Jahan, acting for Arif Rahman until 25 Nov 2026". */
function holderLine(intl: ReturnType<typeof useIntl>, member: DoaSimulationMember): string | undefined {
  const holder = member.holder?.name
  const substitute = member.substitute
  if (holder && substitute) {
    return substitute.until
      ? intl.formatMessage(dmv.acting, {
          substitute: substitute.person.name,
          holder,
          date: formatIsoDay(intl.locale, substitute.until),
        })
      : intl.formatMessage(dmv.actingOpenEnded, { substitute: substitute.person.name, holder })
  }
  if (holder) return holder
  return member.kind === 'POSITION' ? intl.formatMessage(dm.vacant) : undefined
}

/** A classification rank: a whole number, 0 or more (ranks count from 0). An empty value is `required`'s. */
function wholeRank({ value }: { value: unknown }): FormError | undefined {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' || /^\d+$/.test(text) ? undefined : dm.rankWhole
}

/**
 * The simulator's form (owner feedback 2026-12-19: the kit's rhythm): checked when Simulate is pressed, then as the
 * fields change; a run that fails says "Not done" above the button and keeps the answers.
 */
export function DoaSimulator({ versions, className }: { versions: readonly DoaVersionResponse[]; className?: string }) {
  const intl = useIntl()
  const names = useDoaNames({})
  const form = useAppForm({
    defaultValues: { memoType: '', initiator: null as Picked | null, rank: '0', version: '' },
  })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const [result, setResult] = useState<DoaSimulationResponse>()

  const simulate = async (values: typeof form.state.values): Promise<string | undefined> => {
    if (!values.initiator) return undefined
    try {
      const answer = await simulateDoa({
        body: {
          subjectType: 'memo',
          initiatorId: values.initiator.id,
          version: values.version ? Number(values.version) : undefined,
          attributes: {
            ...(values.memoType ? { memoTypeId: values.memoType } : {}),
            classificationRank: Number(values.rank),
          },
        },
        throwOnError: true,
      })
      setResult(answer.data)
      return undefined
    } catch {
      setResult(undefined)
      return intl.formatMessage(dm.failed)
    }
  }

  return (
    <section
      aria-labelledby="doa-simulator-title"
      className={cn('flex flex-col gap-3 rounded-lg border bg-card p-4', className)}
    >
      <div className="flex flex-col gap-1">
        <h2 id="doa-simulator-title" className="text-base font-semibold">
          {intl.formatMessage(dm.simulator)}
        </h2>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.simulatorLead)}</p>
      </div>
      <form
        ref={ref}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(simulate)
        }}
      >
        <form.AppField name="memoType">
          {(field) => (
            // The organisation's memo types, a growing list: a Combobox (redesign E02 T6b, design §5).
            <field.ComboboxField
              label={intl.formatMessage(dm.memoType)}
              options={[
                { value: '', label: intl.formatMessage(dm.anyMemoType) },
                ...names.types.map((t) => ({ value: t.id, label: t.name })),
              ]}
              searchLabel={intl.formatMessage(dm.searchMemoTypes)}
              emptyText={intl.formatMessage(dm.noMemoTypes)}
            />
          )}
        </form.AppField>
        <form.AppField name="initiator" validators={{ onDynamic: required }}>
          {(field) => (
            <field.CustomField label={intl.formatMessage(dm.initiator)} required>
              {(p) => (
                <PeoplePicker
                  id={p.id}
                  {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
                  {...(p['aria-invalid'] ? { invalid: true } : {})}
                  kind="user"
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <form.AppField name="rank" validators={{ onDynamic: all(required, wholeRank) }}>
            {(field) => (
              <field.TextField
                label={intl.formatMessage(dm.classificationRank)}
                required
                type="number"
                inputMode="numeric"
              />
            )}
          </form.AppField>
          <form.AppField name="version">
            {(field) => (
              // Versions grow with every revision: a Combobox (redesign E02 T6b, design §5).
              <field.ComboboxField
                label={intl.formatMessage(dm.version)}
                options={[
                  { value: '', label: intl.formatMessage(dm.inForce) },
                  ...versions.map((v) => ({
                    value: String(v.number),
                    label: intl.formatMessage(dmv.version, { number: v.number }),
                  })),
                ]}
                searchLabel={intl.formatMessage(dm.searchVersions)}
                emptyText={intl.formatMessage(dm.noVersions)}
              />
            )}
          </form.AppField>
        </div>
        <FormRefusal sentences={notDone} />
        <div>
          <Button type="submit" variant="outline" disabled={busy}>
            {intl.formatMessage(dm.simulate)}
          </Button>
        </div>
      </form>

      <div role="status" className="flex flex-col gap-2 text-sm empty:hidden">
        {result ? (
          <>
            {result.reason === 'NO_DOA' ? <p>{intl.formatMessage(dm.noDoa)}</p> : null}
            {result.reason === 'NO_RULE' ? <p>{intl.formatMessage(dm.noRule)}</p> : null}
            {result.version != null && result.ruleName ? (
              <p className="border-t pt-3 font-semibold">
                {intl.formatMessage(dmv.result, { version: result.version, rule: result.ruleName })}
              </p>
            ) : null}
            {result.groups.length > 0 ? (
              <ol className="flex flex-col gap-1.5">
                {result.groups.map((g, i) => {
                  const titles = g.members.length > 0 ? g.members.map((m) => m.title) : g.people.map((p) => p.name)
                  const lines = g.members.flatMap((m) => {
                    const line = holderLine(intl, m)
                    return line ? [{ key: `${m.kind}-${m.id}`, line }] : []
                  })
                  return (
                    <li key={i} className="rounded-md border px-2.5 py-2">
                      <span className="font-medium">
                        {intl.formatMessage(dmv.groupNeeds, {
                          number: i + 1,
                          needed: g.needed,
                          names: titles.join(', '),
                        })}
                      </span>
                      {lines.map((l) => (
                        <span key={l.key} className="block text-muted-foreground">
                          {l.line}
                        </span>
                      ))}
                      {g.people.length === 0 ? (
                        <span className="block text-status-warn-fg">{intl.formatMessage(dm.nobody)}</span>
                      ) : null}
                    </li>
                  )
                })}
              </ol>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  )
}
