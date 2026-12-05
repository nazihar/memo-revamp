// "Who approves this?" (redesign E07 T8, design §4.6, the Doa boards): a memo tried against a version, and who would
// have to approve it today, group by group: each position or role the rule names, who holds it and who acts for them
// under a substitution in force, to its last day (X6).
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { simulateDoa } from '@/api/generated/sdk.gen'
import type { DoaSimulationMember, DoaSimulationResponse, DoaVersionResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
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

export function DoaSimulator({ versions, className }: { versions: readonly DoaVersionResponse[]; className?: string }) {
  const intl = useIntl()
  const names = useDoaNames({})
  const [initiator, setInitiator] = useState<Picked>()
  const [memoType, setMemoType] = useState('')
  const [rank, setRank] = useState('0')
  const [version, setVersion] = useState('')
  const [result, setResult] = useState<DoaSimulationResponse>()
  const [error, setError] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const simulate = async () => {
    if (!initiator) {
      setError(intl.formatMessage(dm.chooseInitiator))
      return
    }
    setBusy(true)
    setError(undefined)
    setFailed(false)
    try {
      const answer = await simulateDoa({
        body: {
          subjectType: 'memo',
          initiatorId: initiator.id,
          version: version ? Number(version) : undefined,
          attributes: { ...(memoType ? { memoTypeId: memoType } : {}), classificationRank: Number(rank) || 0 },
        },
        throwOnError: true,
      })
      setResult(answer.data)
    } catch {
      setResult(undefined)
      setFailed(true)
    } finally {
      setBusy(false)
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
      <Field label={intl.formatMessage(dm.memoType)}>
        {(p) => (
          // The organisation's memo types, a growing list: a Combobox (redesign E02 T6b, design §5).
          <ComboboxSelect
            {...p}
            value={memoType}
            onValueChange={(next) => {
              setMemoType(next ?? '')
            }}
            options={[
              { value: '', label: intl.formatMessage(dm.anyMemoType) },
              ...names.types.map((t) => ({ value: t.id, label: t.name })),
            ]}
            searchLabel={intl.formatMessage(dm.searchMemoTypes)}
            emptyText={intl.formatMessage(dm.noMemoTypes)}
          />
        )}
      </Field>
      <Field label={intl.formatMessage(dm.initiator)} required error={error}>
        {(p) => (
          <PeoplePicker
            id={p.id}
            describedBy={p['aria-describedby']}
            invalid={p['aria-invalid']}
            kind="user"
            value={initiator}
            onChange={(next) => {
              setInitiator(next)
              if (next) setError(undefined)
            }}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <Field label={intl.formatMessage(dm.classificationRank)}>
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              value={rank}
              onChange={(e) => {
                setRank(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(dm.version)}>
          {(p) => (
            // Versions grow with every revision: a Combobox (redesign E02 T6b, design §5).
            <ComboboxSelect
              {...p}
              value={version}
              onValueChange={(next) => {
                setVersion(next ?? '')
              }}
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
        </Field>
      </div>
      <div>
        <Button variant="outline" disabled={busy} onClick={() => void simulate()}>
          {intl.formatMessage(dm.simulate)}
        </Button>
      </div>
      <div role="status" className="flex flex-col gap-2 text-sm empty:hidden">
        {failed ? <p className="text-destructive">{intl.formatMessage(dm.failed)}</p> : null}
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
