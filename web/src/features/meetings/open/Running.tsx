import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, CircleCheck, FileText, Plus } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getAgendaDraftOptions, getAgendaDraftQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { addAgendaItem, publishAgenda } from '@/api/generated/sdk.gen'
import type { MeetingResponse, MemberAgendaResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { all, atMost, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { useGivenActions } from '@/features/actions/open/given'
import { MeetingItemActions } from '@/features/actions/open/MeetingItemActions'
import { cn } from '@/lib/utils'
import { allItems, draftIfMatch, type Draft, type Item } from '../agenda/draft'
import { purposeLabels } from '../agenda/messages'
import { BuilderContext, useUnsaved, type BuilderContextValue } from '../agenda/useBuilder'
import { lm } from '../page/layout-messages'
import { PaperViewer } from '../page/PaperViewer'
import { agendaQuery, useOpenPaper } from '../page/reading'
import { MemoCard } from '../memo/MemoCard'
import { im } from '../memo/messages'
import { AgreedField, ShowOnMemo } from './Agreed'
import { om, omv } from './messages'
import { useAgreed, useWriteAgreed } from './use-agreed'
import { useOpenAgenda } from './use-open-agenda'
import { useStep } from './use-step'

/** What a phone's foot bar shows while the meeting runs: the way to the item before and after the open one. */
export interface Pager {
  previous: (() => void) | undefined
  next: (() => void) | undefined
}

/**
 * The organiser's page while the meeting runs (board 5): the items at the start, each saying whether something is written
 * on it, and beside them the open item with its papers and "What was agreed", which saves by itself. On a phone one item
 * fills the page, and [onPager] gives the page's foot bar Previous and Next.
 */
export function Running({ meeting: m, onPager }: { meeting: MeetingResponse; onPager: (pager: Pager) => void }) {
  const draft = useQuery(getAgendaDraftOptions({ path: { meetingId: m.id } }))
  const agenda = useOpenAgenda(m)
  const agreed = useAgreed(m.id, true)
  if (draft.isPending || agreed.isPending) return <LoadingState rows={4} />
  if (draft.isError || agreed.isError) {
    return (
      <ErrorState
        error={draft.error ?? agreed.error}
        onRetry={() => void Promise.all([draft.refetch(), agreed.refetch()])}
      />
    )
  }
  return <Items meeting={m} draft={draft.data} agenda={agenda.data} agreed={agreed.byItem} onPager={onPager} />
}

/** The item [id] of the published agenda, for its papers. */
function published(agenda: MemberAgendaResponse | undefined, id: string): MemberItemResponse | undefined {
  const walk = (i: MemberItemResponse): MemberItemResponse | undefined =>
    i.id === id ? i : i.subItems.map(walk).find(Boolean)
  return (agenda?.sections ?? []).flatMap((s) => s.items.map(walk)).find(Boolean)
}

function Items({
  meeting: m,
  draft,
  agenda,
  agreed,
  onPager,
}: {
  meeting: MeetingResponse
  draft: Draft
  agenda: MemberAgendaResponse | undefined
  agreed: ReturnType<typeof useAgreed>['byItem']
  onPager: (pager: Pager) => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const headingId = useId()
  const items = allItems(draft).filter((i) => i.kind !== 'BREAK')
  const [chosen, setChosen] = useState<string>()
  const [adding, setAdding] = useState(false)
  const at = Math.max(
    0,
    items.findIndex((i) => i.id === chosen),
  )
  const item = items[at]
  const before = items[at - 1]?.id
  const after = items[at + 1]?.id
  useEffect(() => {
    const to = (id: string | undefined) =>
      id === undefined
        ? undefined
        : () => {
            setChosen(id)
          }
    onPager({ previous: to(before), next: to(after) })
  }, [onPager, before, after])

  const list = (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col rounded-lg border bg-card">
      <h2 id={headingId} className="rounded-t-lg border-b bg-sidebar px-4 py-3 text-base font-semibold">
        {intl.formatMessage(om.items)}
      </h2>
      {items.length ? (
        <ol className="flex flex-col">
          {items.map((i) => (
            <li key={i.id} className="border-t border-hover first:border-t-0">
              <ItemButton
                item={i}
                current={i.id === item?.id}
                written={Boolean(agreed.get(i.id)?.text)}
                onOpen={() => {
                  setChosen(i.id)
                }}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{intl.formatMessage(om.noItems)}</p>
      )}
      <div className="border-t p-3">
        <Button
          variant="outline"
          className="max-sm:min-h-11 max-sm:w-full"
          onClick={() => {
            setAdding(true)
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(om.addItem)}
        </Button>
      </div>
    </section>
  )
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      {phone ? null : list}
      {item ? (
        <OpenItem
          key={item.id}
          meeting={m}
          item={item}
          place={{ number: at + 1, count: items.length }}
          agenda={agenda}
          agreed={agreed.get(item.id)}
          previous={
            before
              ? () => {
                  setChosen(before)
                }
              : undefined
          }
          next={
            after
              ? () => {
                  setChosen(after)
                }
              : undefined
          }
        />
      ) : null}
      {/* On a phone the open item comes first; the list to pick another is under it. */}
      {phone ? list : null}
      {adding ? (
        <AddItemDialog
          meeting={m}
          draft={draft}
          onAdded={setChosen}
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
    </div>
  )
}

/** An item's title; a memo the organiser may not read has none of its own (ADR-0086). */
const titleOf = (intl: IntlShape, item: Item) => item.title || intl.formatMessage(im.aMemo)

function ItemButton({
  item,
  current,
  written,
  onOpen,
}: {
  item: Item
  current: boolean
  written: boolean
  onOpen: () => void
}) {
  const intl = useIntl()
  const title = titleOf(intl, item)
  const facts = [
    item.minutes ? intl.formatMessage(omv.minutes, { minutes: item.minutes }) : undefined,
    item.papers.length ? intl.formatMessage(omv.papers, { count: item.papers.length }) : undefined,
  ].filter(Boolean)
  return (
    <button
      type="button"
      aria-current={current ? 'true' : undefined}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 border-s-2 border-transparent px-4 py-3 text-start text-sm hover:bg-hover focus-visible:-outline-offset-2',
        current && 'border-submit bg-info-bg hover:bg-info-bg',
      )}
      onClick={onOpen}
    >
      {item.number ? <span className="min-w-5 font-medium tabular-nums">{item.number}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span dir="auto" className="font-medium">
          {title}
        </span>
        {written || facts.length ? (
          <span className="text-xs text-muted-foreground">
            {written ? intl.formatMessage(om.written) : facts.join(' · ')}
          </span>
        ) : null}
      </span>
      {written ? <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-status-ok-fg" /> : null}
    </button>
  )
}

function OpenItem({
  meeting: m,
  item,
  place,
  agenda,
  agreed,
  previous,
  next,
}: {
  meeting: MeetingResponse
  item: Item
  place: { number: number; count: number }
  agenda: MemberAgendaResponse | undefined
  agreed: Parameters<typeof AgreedField>[0]['agreed']
  previous: (() => void) | undefined
  next: (() => void) | undefined
}) {
  const intl = useIntl()
  const phone = usePhone()
  const title = titleOf(intl, item)
  const titleId = useId()
  const write = useWriteAgreed(m.id)
  const given = useGivenActions(m.id, true)
  const viewer = useOpenPaper(m.id, agenda)
  const papers = published(agenda, item.id)?.papers ?? []
  const purpose = item.purpose ? intl.formatMessage(purposeLabels[item.purpose]) : undefined
  const who = item.presenters.map((p) => p.name).join(', ')
  const facts = [phone ? intl.formatMessage(omv.itemOf, place) : undefined, purpose, who || undefined].filter(Boolean)
  const revision = agenda?.revision
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <h2 id={titleId} dir="auto" className="text-base font-semibold">
            {item.number ? intl.formatMessage(omv.numbered, { number: item.number, title }) : title}
          </h2>
          {facts.length ? <p className="text-meta text-muted-foreground">{facts.join(' · ')}</p> : null}
        </div>
        {phone ? null : <PagerButtons previous={previous} next={next} />}
      </div>
      {item.description ? (
        <p dir="auto" className="text-sm whitespace-pre-line text-text-2">
          {item.description}
        </p>
      ) : null}
      {item.memo && item.title ? <MemoCard meeting={m} item={item} memo={item.memo} /> : null}
      {papers.length ? (
        <ul className="flex flex-wrap gap-2">
          {papers.map((p) => (
            <li key={p.id}>
              <Button
                variant="outline"
                data-paper-id={p.id}
                className="h-auto min-h-8 text-start whitespace-normal"
                onClick={() => {
                  viewer.open(p)
                }}
              >
                <FileText aria-hidden="true" />
                <span dir="auto">{p.title}</span>
                {p.pages ? (
                  <span className="text-xs text-muted-foreground">
                    {intl.formatMessage(lm.pages, { pages: p.pages })}
                  </span>
                ) : null}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <SavingHere>
        <AgreedField
          agreed={agreed}
          hint={intl.formatMessage(phone ? om.agreedHintPhone : om.agreedHint)}
          onSave={(text) => write(item.id, { text })}
        />
      </SavingHere>
      <MeetingItemActions key={item.id} meeting={m} item={item} given={given} adding />
      {item.memo && item.title ? (
        <ShowOnMemo agreed={agreed} onSave={(showOnMemo) => write(item.id, { showOnMemo })} />
      ) : null}
      {viewer.paper && revision != null ? (
        <PaperViewer
          key={viewer.paper.id}
          meetingId={m.id}
          revision={revision}
          paper={viewer.paper}
          onOpened={() => {
            if (viewer.paper) viewer.markOpened(viewer.paper.id)
          }}
          onClose={viewer.close}
        />
      ) : null}
    </section>
  )
}

export function PagerButtons({ previous, next, phone = false }: Pager & { phone?: boolean }) {
  const intl = useIntl()
  const size: 'room' | 'default' = phone ? 'room' : 'default'
  const button = (go: (() => void) | undefined, main = false) => ({
    variant: main ? ('default' as const) : ('outline' as const),
    size,
    // Still focusable at the first and the last item, so the focus is not dropped.
    'aria-disabled': go ? undefined : true,
    className: cn(
      phone && 'flex-1 px-2',
      !go && (main ? 'cursor-default opacity-60' : 'cursor-default opacity-60 hover:bg-card'),
    ),
    onClick: () => go?.(),
  })
  return (
    <div className={cn('flex gap-2', phone && 'flex-1')}>
      <Button {...button(previous)}>
        {phone ? null : <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />}
        {intl.formatMessage(om.previous)}
      </Button>
      <Button {...button(next, phone)}>
        {intl.formatMessage(om.next)}
        {phone ? null : <ArrowRight aria-hidden="true" className="rtl:rotate-180" />}
      </Button>
    </div>
  )
}

const nothing = () => undefined

/** What the agenda builder's self-saving text needs around it, on a page that has no builder: leaving over it asks first. */
export function SavingHere({ children }: { children: ReactNode }) {
  const { setUnsaved, unsaved } = useUnsaved()
  const value = useMemo<BuilderContextValue>(
    () => ({
      openId: undefined,
      freshId: undefined,
      setFresh: nothing,
      saving: 'saved',
      undo: undefined,
      setUnsaved,
    }),
    [setUnsaved],
  )
  return (
    <BuilderContext.Provider value={value}>
      {children}
      <UnsavedChangesGuard when={unsaved} />
    </BuilderContext.Provider>
  )
}

/** Something that came up at the meeting: added at the end of the agenda and shown to everyone at once. */
function AddItemDialog({
  meeting: m,
  draft,
  onAdded,
  onClose,
}: {
  meeting: MeetingResponse
  draft: Draft
  onAdded: (itemId: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const { run } = useStep()
  const form = useAppForm({ defaultValues: { title: '' } })
  const key = getAgendaDraftQueryKey({ path: { meetingId: m.id } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(om.addItem)}
      description={intl.formatMessage(om.addItemText)}
      submitLabel={intl.formatMessage(om.addItem)}
      onSubmit={async ({ title }) => {
        const name = title.trim()
        const refused = await run(async () => {
          const known = new Set(allItems(draft).map((i) => i.id))
          const added = await addAgendaItem({
            path: { meetingId: m.id },
            headers: { ...draftIfMatch(draft), 'Idempotency-Key': newIdempotencyKey() },
            body: { kind: 'ITEM', title: name, sectionId: draft.sections.at(-1)?.id ?? null },
            throwOnError: true,
          })
          queryClient.setQueryData(key, added.data)
          const item = allItems(added.data).find((i) => !known.has(i.id))
          if (item) onAdded(item.id)
          const shown = await publishAgenda({
            path: { meetingId: m.id },
            headers: { ...draftIfMatch(added.data), 'Idempotency-Key': newIdempotencyKey() },
            body: { note: intl.formatMessage(omv.addedNote, { title: name }), notify: false },
            throwOnError: true,
          })
          queryClient.setQueryData(key, shown.data)
          await queryClient.invalidateQueries({ predicate: (q) => agendaQuery(q.queryKey, m.id) })
        }, intl.formatMessage(om.itemAdded))
        if (refused === undefined) onClose()
        else await queryClient.invalidateQueries({ queryKey: key })
        return refused
      }}
      onClose={onClose}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(300)) }}>
        {(field) => <field.TextField label={intl.formatMessage(om.itemTitle)} required dir="auto" />}
      </form.AppField>
    </FormDialog>
  )
}
