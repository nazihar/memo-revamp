import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Info, TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'
import { useIntl } from 'react-intl'
import {
  getCommitteeTermsOptions,
  listClassificationLevelsOptions,
  listForumNamesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { askCommittee } from '@/api/generated/sdk.gen'
import type { CommitteeTermsResponse, MeetingResponse } from '@/api/generated/types.gen'
import { STATE_BOX } from '@/components/page/state-tones'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { meetingValues, timesBody } from '../form'
import { TimesFields } from '../MeetingFields'
import { refreshMeetings } from '../shared'
import { fm, fmt, fmv } from './messages'
import { formalRefusal, staysBehindWords } from './words'

/**
 * "Make it a committee meeting" before the invitation went out, "Continue in a committee meeting" after it (ADR-0088,
 * board 8): the organiser chooses a committee, reads what changes or chooses what goes along, and asks its secretary. A
 * committee's own secretary asks nobody: it happens at once, and they set the new meeting's date themselves.
 */
export function MakeFormalDialog({ meeting: m, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const draft = m.status === 'DRAFT'
  const committees = useQuery(listForumNamesOptions())
  // Its place and length are the first meeting's; the date of a new one is chosen.
  const form = useAppForm({
    defaultValues: {
      ...meetingValues(m),
      date: '',
      endDate: '',
      otherDay: false,
      forumId: '',
      message: '',
      items: [] as string[],
    },
  })
  const forumId = useSelector(form.store, (s) => s.values.forumId)
  const changes = useQuery({
    ...getCommitteeTermsOptions({ path: { meetingId: m.id }, query: { forumId } }),
    enabled: forumId !== '',
  })
  const known = forumId ? changes.data : undefined
  const items = known?.items
  // Everything that can go along does, until the organiser leaves something out.
  useEffect(() => {
    if (items) {
      form.setFieldValue(
        'items',
        items.filter((i) => !i.staysBehind).map((i) => i.id),
      )
    }
  }, [form, items])
  const title = intl.formatMessage(draft ? fmt.make : fmt.carryOn, terms)
  const behind = staysBehindWords(intl, items ?? [])
  const chosen = useSelector(form.store, (s) => s.values.items)
  const limited = Boolean(items?.some((i) => i.limited && chosen.includes(i.id)))

  return (
    <FormDialog
      form={form}
      title={title}
      submitLabel={known?.yours ? intl.formatMessage(fmt.make, terms) : intl.formatMessage(fm.ask)}
      waiting={forumId !== '' && changes.isPending}
      problemMessage={(problem) => formalRefusal(intl, terms, problem, form.state.values.otherDay)}
      onSubmit={async (values) => {
        const { data } = await askCommittee({
          path: { meetingId: m.id },
          headers: { 'Idempotency-Key': newIdempotencyKey() },
          body: {
            forumId: values.forumId,
            message: values.message.trim() || null,
            itemIds: draft ? [] : values.items,
            times: !draft && known?.yours ? timesBody(values) : null,
          },
          throwOnError: true,
        })
        toast.show(
          data.status === 'ACCEPTED' ? intl.formatMessage(fmt.made, terms) : intl.formatMessage(fm.asked),
          'success',
        )
        onClose()
        await refreshMeetings(queryClient)
        if (data.meetingId && data.meetingId !== m.id) {
          await navigate({ to: '/meetings/$meetingId', params: { meetingId: data.meetingId } })
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="forumId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(fmt.committee, terms)}
            hint={intl.formatMessage(committees.isError ? fmt.loadFailed : fmt.hint, terms)}
            required
            options={(committees.data ?? []).map((f) => ({
              value: f.id,
              label: intl.formatMessage(fmv.nameWithCode, { name: f.name, code: f.code }),
            }))}
            placeholder={intl.formatMessage(fm.choose)}
            searchLabel={intl.formatMessage(fmt.search, terms)}
            emptyText={intl.formatMessage(fmt.searchEmpty, terms)}
          />
        )}
      </form.AppField>
      {known && !known.possible ? (
        <Alert role="note" className={STATE_BOX.warn}>
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-foreground">{intl.formatMessage(fmt.noSecretary, terms)}</AlertDescription>
        </Alert>
      ) : null}
      {known?.possible && draft ? <WhatChanges terms={known} from={m} /> : null}
      {known?.possible && !draft && known.items.length ? (
        <form.AppField name="items">
          {(field) => (
            <field.CheckboxGroupField
              legend={intl.formatMessage(fm.goesAlong)}
              options={known.items.map((i) => ({
                value: i.id,
                disabled: Boolean(i.staysBehind),
                label: (
                  <>
                    {i.title ?? intl.formatMessage(fm.closedMemo)}
                    {i.papers ? (
                      <span className="ms-2 text-muted-foreground">
                        {intl.formatMessage(fmv.papers, { count: i.papers })}
                      </span>
                    ) : null}
                  </>
                ),
              }))}
            />
          )}
        </form.AppField>
      ) : null}
      {behind.length ? (
        <Alert role="note" className={STATE_BOX.warn}>
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-foreground">
            {behind.map((sentence) => (
              <p key={sentence}>{sentence}</p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      {known?.possible && limited ? (
        <Alert role="note" className={STATE_BOX.info}>
          <Info aria-hidden="true" />
          <AlertDescription className="text-foreground">{intl.formatMessage(fmt.limited, terms)}</AlertDescription>
        </Alert>
      ) : null}
      {draft && !known?.yours ? (
        <form.AppField name="message" validators={{ onDynamic: atMost(500) }}>
          {(field) => (
            <field.TextField label={intl.formatMessage(fm.word)} placeholder={intl.formatMessage(fm.optional)} />
          )}
        </form.AppField>
      ) : null}
      {draft ? null : known?.yours ? (
        <TimesFields form={form as never} />
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(fm.secretaryDates)}</p>
      )}
    </FormDialog>
  )
}

/** "What changes", as far as it does for this committee. */
function WhatChanges({ terms: t, from: m }: { terms: CommitteeTermsResponse; from: MeetingResponse }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const level = levels.data?.find((l) => l.id === t.classificationId)?.name
  const lines = [
    intl.formatMessage(fmv.members, { count: t.members }),
    intl.formatMessage(fm.guestsStay),
    t.chairAgrees ? intl.formatMessage(fm.chairAgrees) : undefined,
    level && t.classificationId !== m.classificationId ? intl.formatMessage(fmv.level, { level }) : undefined,
    t.yours ? undefined : intl.formatMessage(fm.secretaryRuns),
  ].filter(Boolean)
  return (
    <Alert role="note" className={STATE_BOX.info}>
      <Info aria-hidden="true" />
      <AlertTitle>{intl.formatMessage(fm.whatChanges)}</AlertTitle>
      <AlertDescription className="text-foreground">
        <ul className="list-disc ps-4">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}
