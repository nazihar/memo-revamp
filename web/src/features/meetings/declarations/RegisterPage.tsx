import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listDeclarationsInfiniteOptions,
  listForumMembersOptions,
  listForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { exportDeclarations } from '@/api/generated/sdk.gen'
import type { DeclarationRegisterRowResponse, ListDeclarationsData } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { useShowMore } from '@/components/page/use-show-more'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { useAppForm } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { holds, useMyAccess } from '@/features/access/access'
import { usePhone } from '@/lib/use-media-query'
import { om, omv } from './officer-messages'
import { itemLabel, originWords, rulingWords, stateWords } from './officers'
import { gm, gmv } from './register-messages'

type State = DeclarationRegisterRowResponse['state']
type Query = NonNullable<ListDeclarationsData['query']>

const STATES: State[] = ['RECUSED', 'AWAITING_RULING', 'TAKING_PART', 'WITHDRAWN']
const OFFICER_SEATS = new Set(['SECRETARY', 'CHAIR', 'VICE_CHAIR'])
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The meeting's day (a local date of the meeting's zone), as the reader's locale writes it. */
const dayOf = (locale: string, day: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  )

/**
 * `/declarations` (Phase 4 E04 T8, flow U): the register of declarations of interest across committees, for auditors
 * with oversight access, administrators, and each committee's secretaries and chairs (the server decides; anyone else
 * reads why). Filters by committee, dates, member and state; 50 rows a batch with Show more (keyset); each row's
 * details say how it was made and decided; "Export to Excel" downloads the rows under the filters (rate-limited and
 * audited by the server). Titles and interests the reader may not see read "Restricted item" and "(restricted item)".
 * The filters are a FormPage (redesign E02 T6c): they apply with Search, as in the decision register. On phones each
 * row is a card titled "{member} · {state}" with the meeting and item, the interest, how it was made and the decision
 * as lines (redesign E09 T11, E09-D11); Search and Show more stay.
 */
export function RegisterPage({ forumId: initialForum }: { forumId?: string | undefined }) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const access = useMyAccess()
  const forums = useQuery(listForumsOptions())
  const start = { forumId: initialForum ?? '', from: '', to: '', userId: '', state: '' as State | '' }
  const form = useAppForm({ defaultValues: start })
  // The filters the list shows: the form's, once searched.
  const [applied, setApplied] = useState(start)
  const chosenForum = useSelector(form.store, (s) => s.values.forumId)
  const [exporting, setExporting] = useState(false)
  const members = useQuery({
    ...listForumMembersOptions({ path: { forumId: chosenForum }, query: { history: true } }),
    enabled: chosenForum !== '',
  })

  const overseer = holds(access.data, 'forum.read') || holds(access.data, 'forums.manage')
  const committees = (forums.data ?? [])
    .filter((f) => overseer || (f.myRole !== undefined && OFFICER_SEATS.has(f.myRole)) || f.id === chosenForum)
    .sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const people = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of members.data ?? []) if (m.person) map.set(m.person.id, m.person.name)
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], intl.locale))
  }, [members.data, intl.locale])

  const { forumId, from, to, userId, state } = applied
  const query: Query = {
    ...(forumId ? { forumId } : {}),
    ...(DAY.test(from) ? { from } : {}),
    ...(DAY.test(to) ? { to } : {}),
    ...(userId ? { userId } : {}),
    ...(state ? { state } : {}),
  }
  // The register takes no batch size: the server sends 50 rows a batch.
  const register = useShowMore(
    () => listDeclarationsInfiniteOptions({ query }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const refused = register.query.isError && isProblem(register.query.error) ? register.query.error.status : undefined

  const download = async () => {
    setExporting(true)
    try {
      const { data } = await exportDeclarations({ query, parseAs: 'blob', throwOnError: true })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `declarations-${new Date().toISOString().slice(0, 10)}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
      toast.show(intl.formatMessage(gm.exported), 'success')
    } catch (problem) {
      const limited = problemType(problem) === PROBLEM.rateLimited || (isProblem(problem) && problem.status === 429)
      const forbidden = isProblem(problem) && problem.status === 403
      toast.show(intl.formatMessage(limited ? gm.tooMany : forbidden ? gm.forbidden : gm.exportFailed), 'error')
    } finally {
      setExporting(false)
    }
  }

  const meetingOf = (r: DeclarationRegisterRowResponse) =>
    r.meetingLabel ?? intl.formatMessage(gmv.meetingOf, { committee: r.committee })
  const columns: DataTableColumn<DeclarationRegisterRowResponse>[] = [
    {
      id: 'meeting',
      header: intl.formatMessage(gm.colMeeting),
      cell: ({ row: { original: r } }) => (
        <span className="flex flex-col">
          <span className="font-medium">{meetingOf(r)}</span>
          <span className="text-muted-foreground">{dayOf(intl.locale, r.meetingDate)}</span>
        </span>
      ),
    },
    {
      id: 'item',
      phone: 'title',
      header: intl.formatMessage(gm.colItem),
      cell: ({ row: { original: r } }) => <span dir="auto">{itemLabel(intl, r.itemNumber, r.itemTitle)}</span>,
    },
    {
      id: 'member',
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) => (
        <span className="flex flex-col">
          <span className="font-medium">{r.user.name}</span>
          <span className="text-muted-foreground">{originWords(intl, r)}</span>
        </span>
      ),
    },
    { id: 'what', header: intl.formatMessage(gm.colWhat), cell: ({ row }) => stateWords(intl, row.original.state) },
    {
      id: 'interest',
      header: intl.formatMessage(gm.colInterest),
      cell: ({ row: { original: r } }) =>
        r.nature ? (
          <span dir="auto" className="line-clamp-3 whitespace-pre-line">
            {r.nature}
          </span>
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(gm.restrictedInterest)}</span>
        ),
    },
    {
      id: 'decision',
      header: intl.formatMessage(gm.colDecision),
      cell: ({ row: { original: r } }) => (
        <span className="flex flex-col gap-1">
          <span>{r.ruling ? rulingWords(intl, r.ruling) : intl.formatMessage(gm.noDecision)}</span>
          <Details row={r} />
        </span>
      ),
    },
  ]

  // The phone card (the DeclarationsPhone board): the person and the state as its title, then one line each.
  const cards: DataTableColumn<DeclarationRegisterRowResponse>[] = [
    {
      id: 'card',
      phone: 'title',
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) =>
        intl.formatMessage(gmv.cardTitle, { member: r.user.name, state: stateWords(intl, r.state) }),
    },
    {
      id: 'meeting',
      phone: { line: 1 },
      header: intl.formatMessage(gm.colMeeting),
      cell: ({ row: { original: r } }) =>
        intl.formatMessage(gmv.cardMeeting, { meeting: meetingOf(r), date: dayOf(intl.locale, r.meetingDate) }),
    },
    {
      id: 'item',
      phone: { line: 1 },
      header: intl.formatMessage(gm.colItem),
      cell: ({ row: { original: r } }) => (
        <span dir="auto">{intl.formatMessage(gmv.cardItem, { item: itemLabel(intl, r.itemNumber, r.itemTitle) })}</span>
      ),
    },
    {
      id: 'interest',
      phone: { line: 2 },
      header: intl.formatMessage(gm.colInterest),
      cell: ({ row: { original: r } }) => (
        <span dir="auto" className="whitespace-pre-line text-[13px] text-foreground">
          {r.nature ?? intl.formatMessage(gm.restrictedInterest)}
        </span>
      ),
    },
    {
      id: 'origin',
      phone: { line: 3 },
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) => originWords(intl, r),
    },
    {
      id: 'decision',
      phone: { line: 4 },
      header: intl.formatMessage(gm.colDecision),
      cell: ({ row: { original: r } }) =>
        r.ruling ? (
          <span className="text-[13px] text-foreground">
            {rulingWords(intl, r.ruling)}
            {r.ruling.note ? <> {intl.formatMessage(omv.rulingNote, { note: r.ruling.note })}</> : null}
          </span>
        ) : null,
    },
  ]

  return (
    <section aria-labelledby="declarations-register-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="declarations-register-title">{intl.formatMessage(gm.title)}</span>}
        description={intl.formatMessage(gm.lead)}
        actions={
          <Button disabled={exporting || refused === 403} onClick={() => void download()}>
            <FileSpreadsheet aria-hidden="true" />
            {intl.formatMessage(gm.export)}
          </Button>
        }
      />
      <p className="text-sm text-muted-foreground">{intl.formatMessage(gm.exportHint)}</p>
      <div role="search" aria-label={intl.formatMessage(gm.filters)}>
        <FormPage
          form={form}
          submitLabel={intl.formatMessage(gm.search)}
          discard={false}
          guard={false}
          onSubmit={async (value) => {
            setApplied(value)
            return Promise.resolve(undefined)
          }}
        >
          <FormGrid>
            <form.AppField name="forumId">
              {(field) => (
                // The organisation's committees, a list that grows: a Combobox (redesign E02 T6c). None chosen is all
                // of them; Clear goes back to that. Another committee has other members, so the member goes.
                <field.ComboboxField
                  label={intl.formatMessage(gm.committee)}
                  options={committees.map((f) => ({ value: f.id, label: f.name }))}
                  placeholder={intl.formatMessage(gm.allCommittees)}
                  searchLabel={intl.formatMessage(gm.searchCommittees)}
                  emptyText={intl.formatMessage(gm.noCommittees)}
                  clearable
                  onChoose={() => {
                    form.setFieldValue('userId', '')
                  }}
                />
              )}
            </form.AppField>
            <form.AppField name="from">
              {(field) => <field.DateField label={intl.formatMessage(gm.from)} />}
            </form.AppField>
            <form.AppField name="to">{(field) => <field.DateField label={intl.formatMessage(gm.to)} />}</form.AppField>
            <form.AppField name="userId">
              {(field) => (
                // The committee's members: a Combobox. None chosen is any member.
                <field.ComboboxField
                  label={intl.formatMessage(gm.member)}
                  hint={chosenForum ? undefined : intl.formatMessage(gm.memberHint)}
                  disabled={!chosenForum}
                  options={people.map(([id, name]) => ({ value: id, label: name }))}
                  placeholder={intl.formatMessage(gm.anyMember)}
                  searchLabel={intl.formatMessage(gm.searchMembers)}
                  emptyText={intl.formatMessage(gm.noMembers)}
                  clearable
                />
              )}
            </form.AppField>
            <form.AppField name="state">
              {(field) => (
                <field.SelectField<State | ''>
                  label={intl.formatMessage(gm.state)}
                  options={[
                    { value: '', label: intl.formatMessage(gm.anyState) },
                    ...STATES.map((s) => ({ value: s, label: stateWords(intl, s) })),
                  ]}
                />
              )}
            </form.AppField>
          </FormGrid>
        </FormPage>
      </div>
      {refused === 403 ? (
        <p role="alert" className="rounded-md border p-4 text-lg">
          {intl.formatMessage(gm.forbidden)}
        </p>
      ) : refused === 404 ? (
        <p role="alert" className="rounded-md border p-4 text-lg">
          {intl.formatMessage(gm.notFound)}
        </p>
      ) : (
        <DataTable
          caption={intl.formatMessage(gm.caption)}
          columns={phone ? cards : columns}
          getRowId={(r) => r.id}
          {...register.table}
          empty={<p className="p-4 text-muted-foreground">{intl.formatMessage(gm.empty)}</p>}
        />
      )}
    </section>
  )
}

/** A row's history as the register holds it: how it was made, by whom, and the decision with its note (flow U1). */
function Details({ row: r }: { row: DeclarationRegisterRowResponse }) {
  const intl = useIntl()
  return (
    <details>
      <summary
        className="inline-flex cursor-pointer items-center text-primary touch:min-h-11"
        aria-label={intl.formatMessage(gmv.details, {
          member: r.user.name,
          item: itemLabel(intl, r.itemNumber, r.itemTitle),
        })}
      >
        {intl.formatMessage(gm.details)}
      </summary>
      <ul className="mt-1 flex max-w-80 flex-col gap-1 text-sm">
        <li>{originWords(intl, r)}</li>
        {r.atMeeting ? <li>{intl.formatMessage(gm.atMeeting)}</li> : null}
        {r.correction ? <li>{intl.formatMessage(om.correction)}</li> : null}
        <li>{stateWords(intl, r.state)}</li>
        {r.ruling ? (
          <li>
            {rulingWords(intl, r.ruling)}
            {r.ruling.note ? <> {intl.formatMessage(omv.rulingNote, { note: r.ruling.note })}</> : null}
          </li>
        ) : null}
      </ul>
    </details>
  )
}
