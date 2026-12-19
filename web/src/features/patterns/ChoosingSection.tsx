import { useEffect, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { ComboboxSelect, type ComboboxOption } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { InputOTP } from '@/components/ui/input-otp'
import { SimpleSelect } from '@/components/ui/select'
import { TimeInput } from '@/components/ui/time-input'

const m = defineMessages({
  title: { id: 'patterns.choosing', defaultMessage: 'Choosing' },
  lead: {
    id: 'patterns.choosing.lead',
    defaultMessage:
      'A Select for a short fixed list, a Combobox for a long or growing one, the directory search, the code boxes and the date picker.',
  },
  priority: { id: 'patterns.choosing.priority', defaultMessage: 'Priority' },
  low: { id: 'patterns.choosing.priority.low', defaultMessage: 'Low' },
  normal: { id: 'patterns.choosing.priority.normal', defaultMessage: 'Normal' },
  high: { id: 'patterns.choosing.priority.high', defaultMessage: 'High' },
  unit: { id: 'patterns.choosing.unit', defaultMessage: 'Unit' },
  searchUnits: { id: 'patterns.choosing.unit.search', defaultMessage: 'Search units' },
  noUnits: { id: 'patterns.choosing.unit.none', defaultMessage: 'No units found.' },
  person: { id: 'patterns.choosing.person', defaultMessage: 'Person' },
  personHint: {
    id: 'patterns.choosing.person.hint',
    defaultMessage: 'Searches the directory as you type (synthetic people here).',
  },
  searchPeople: { id: 'patterns.choosing.person.search', defaultMessage: 'Search people' },
  typeMore: { id: 'patterns.choosing.person.typeMore', defaultMessage: 'Type at least two letters of a name.' },
  searching: { id: 'patterns.choosing.person.searching', defaultMessage: 'Searching…' },
  nobody: { id: 'patterns.choosing.person.none', defaultMessage: 'Nobody found.' },
  code: { id: 'patterns.choosing.code', defaultMessage: 'Verification code' },
  codeHint: { id: 'patterns.choosing.code.hint', defaultMessage: 'The 6-digit code from your authenticator app.' },
  due: { id: 'patterns.choosing.due', defaultMessage: 'Due date' },
  dueHint: { id: 'patterns.choosing.due.hint', defaultMessage: 'Type it or choose it in the calendar.' },
  starts: { id: 'patterns.choosing.starts', defaultMessage: 'Starts at' },
  startsHint: { id: 'patterns.choosing.starts.hint', defaultMessage: 'On a 24-hour clock, such as 14:30.' },
})

const pm = defineMessages<{ chosen: { value: string } }>({
  chosen: { id: 'patterns.choosing.chosen', defaultMessage: 'Value: {value}' },
})

/** Synthetic org units (data, not UI text): more than ten, so a Combobox. */
const UNITS: ComboboxOption[] = [
  'Board Secretariat',
  'Compliance',
  'Corporate Banking',
  'Credit Administration',
  'Credit Risk',
  'Finance',
  'Human Resources',
  'Information Technology',
  'Internal Audit',
  'Legal',
  'Operations',
  'Retail Credit',
  'SME Banking',
  'Treasury',
].map((name) => ({ value: name.toLowerCase().replace(/\s+/g, '-'), label: name }))

/** Synthetic people (data, not UI text) for the directory search demo. */
const PEOPLE: ComboboxOption[] = [
  ['Amina Rahman', 'Head of Credit Risk · Credit Risk'],
  ['Daniel Okafor', 'Credit Officer · Retail Credit'],
  ['Farah Begum', 'Company Secretary · Board Secretariat'],
  ['Kenji Watanabe', 'Treasurer · Treasury'],
  ['Leila Haddad', 'Legal Counsel · Legal'],
  ['Omar Siddiq', 'Internal Auditor · Internal Audit'],
  ['Sofia Martins', 'Finance Manager · Finance'],
].map(([label, detail], i) => ({ value: `p${String(i + 1)}`, label: label ?? '', detail }))

/** The directory picker's behaviour on synthetic data: a pause, then an answer; an answer typed past is dropped. */
function useSyntheticSearch(text: string) {
  const [answer, setAnswer] = useState<{ term: string; people: ComboboxOption[] }>({ term: '', people: [] })
  const term = text.trim()
  useEffect(() => {
    if (term.length < 2) return
    const timer = setTimeout(() => {
      const q = term.toLocaleLowerCase()
      setAnswer({ term, people: PEOPLE.filter((p) => p.label.toLocaleLowerCase().includes(q)) })
    }, 300)
    return () => {
      clearTimeout(timer)
    }
  }, [term])
  return { term, ready: term.length >= 2 && answer.term === term, people: answer.term === term ? answer.people : [] }
}

/** The choosing controls of the kit (redesign E02 T3) with synthetic data, for the e2e primitives and density specs. */
export function ChoosingSection() {
  const intl = useIntl()
  const t = (d: (typeof m)[keyof typeof m]) => intl.formatMessage(d)
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal')
  const [unit, setUnit] = useState<string | null>('credit-risk')
  const [person, setPerson] = useState<ComboboxOption | null>(null)
  const [text, setText] = useState('')
  const search = useSyntheticSearch(text)
  const [code, setCode] = useState('')
  const [due, setDue] = useState('2026-11-28')
  const [starts, setStarts] = useState('10:00')

  return (
    <section aria-labelledby="patterns-choosing" className="flex flex-col gap-3">
      <h2 id="patterns-choosing" className="text-base font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>
      <div className="grid max-w-3xl gap-x-6 gap-y-4 sm:grid-cols-2">
        <Field label={t(m.priority)}>
          {(p) => (
            <SimpleSelect
              {...p}
              value={priority}
              onValueChange={setPriority}
              options={[
                { value: 'low', label: t(m.low) },
                { value: 'normal', label: t(m.normal) },
                { value: 'high', label: t(m.high) },
              ]}
            />
          )}
        </Field>
        <Field label={t(m.unit)}>
          {(p) => (
            <ComboboxSelect
              {...p}
              value={unit}
              onValueChange={setUnit}
              options={UNITS}
              searchLabel={t(m.searchUnits)}
              emptyText={t(m.noUnits)}
            />
          )}
        </Field>
        <Field label={t(m.person)} hint={t(m.personHint)}>
          {(p) => (
            <ComboboxSelect
              {...p}
              value={person?.value ?? null}
              selected={person ?? undefined}
              onValueChange={(_, option) => {
                setPerson(option)
                setText('')
              }}
              options={search.people}
              searchLabel={t(m.searchPeople)}
              search={{
                inputValue: text,
                onInputValueChange: setText,
                status:
                  search.term.length < 2
                    ? t(m.typeMore)
                    : !search.ready
                      ? t(m.searching)
                      : search.people.length === 0
                        ? t(m.nobody)
                        : undefined,
              }}
              clearable
            />
          )}
        </Field>
        <Field label={t(m.code)} hint={t(m.codeHint)}>
          {(p) => <InputOTP {...p} value={code} onValueChange={setCode} />}
        </Field>
        <Field label={t(m.due)} hint={t(m.dueHint)}>
          {(p) => <DatePicker {...p} value={due} onChange={setDue} />}
        </Field>
        <p className="self-end text-sm text-muted-foreground" data-testid="choosing-due-value">
          {intl.formatMessage(pm.chosen, { value: due || '—' })}
        </p>
        <Field label={t(m.starts)} hint={t(m.startsHint)}>
          {(p) => <TimeInput {...p} value={starts} onChange={setStarts} />}
        </Field>
        <p className="self-end text-sm text-muted-foreground" data-testid="choosing-time-value">
          {intl.formatMessage(pm.chosen, { value: starts || '—' })}
        </p>
      </div>
    </section>
  )
}
