import { Link } from '@tanstack/react-router'
import { Link2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { linkMemo, unlinkMemo } from '@/api/generated/sdk.gen'
import type { FoundMemoView, LinkRequest, MemoLinkView, MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatFormError, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { fdm, fdmv } from './find/find-messages'
import { FindMemo, FoundMemo } from './find/FindMemo'
import { referenceOf } from './memo-fields'
import { mm, statusLabels } from './memo-messages'
import { statusIcon, statusTone } from './memo-status'
import { LINK_ORDER } from './page/tab-summaries'
import { linkKinds, tm } from './parts-messages'

type LinkKind = NonNullable<LinkRequest['kind']>

const lm = defineMessages({
  links: { id: 'memo.links', defaultMessage: 'Linked memos' },
  linkedFrom: { id: 'memo.links.from', defaultMessage: 'Linked from' },
  chooseFirst: { id: 'memo.links.chooseFirst', defaultMessage: 'Choose the memo to link.' },
  kind: { id: 'memo.links.kind', defaultMessage: 'How it relates' },
  add: { id: 'memo.links.add', defaultMessage: 'Link' },
  added: { id: 'memo.links.added', defaultMessage: 'Linked.' },
  removed: { id: 'memo.links.removed', defaultMessage: 'Link removed.' },
})

/** How the linking memo reads from the other side. */
const fromLabels = defineMessages({
  REFERS_TO: { id: 'memo.links.from.refersTo', defaultMessage: 'Refers to this memo' },
  SUPERSEDES: { id: 'memo.links.from.supersedes', defaultMessage: 'Supersedes this memo' },
  FOLLOWS_UP: { id: 'memo.links.from.followsUp', defaultMessage: 'Follows up this memo' },
})

const removeLabel = defineMessages<{ remove: { reference: string } }>({
  remove: { id: 'memo.links.remove', defaultMessage: 'Remove the link to {reference}' },
})

const KINDS: LinkKind[] = ['REFERS_TO', 'SUPERSEDES', 'FOLLOWS_UP']

/**
 * The Linked memos tab (ADR-0044 §links; redesign E05 T17, design §12, the `MemoParts` board): the memos this one
 * follows up, refers to or supersedes, each with its subject, number and status, removable by whoever added it while the
 * memo is a draft or returned; then "Linked from", the memos that link to it. Only memos the reader may open are
 * listed. "Link a memo" (`canLink`) opens a dialog: the search for it (`find/FindMemo`), and how it
 * relates. With none, it says what will appear.
 */
export function MemoLinks({
  memo,
  onChanged,
  onProblem,
  onDone,
}: {
  memo: MemoView
  onChanged: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  onDone: (message: string) => void
}) {
  const intl = useIntl()
  const [busy, setBusy] = useState(false)
  const [linking, setLinking] = useState(false)
  const links = [...memo.links].sort((a, b) => LINK_ORDER[a.kind] - LINK_ORDER[b.kind])
  const empty = links.length === 0 && memo.linkedFrom.length === 0

  const remove = async (link: MemoLinkView) => {
    setBusy(true)
    try {
      const next = await unlinkMemo({ path: { id: memo.id, linkId: link.id }, throwOnError: true })
      onChanged(next.data)
      onDone(intl.formatMessage(lm.removed))
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label={intl.formatMessage(lm.links)}
      className="flex flex-col rounded-lg border bg-card text-card-foreground"
    >
      {empty ? <p className="px-4 py-4 text-meta text-muted-foreground">{intl.formatMessage(tm.linksEmpty)}</p> : null}
      {links.length > 0 ? (
        <LinkList
          links={links}
          kindLabel={(l) => intl.formatMessage(linkKinds[l.kind])}
          onRemove={(l) => void remove(l)}
          busy={busy}
        />
      ) : null}
      {memo.linkedFrom.length > 0 ? (
        <section aria-labelledby="memo-linked-from" className={links.length > 0 ? 'border-t' : undefined}>
          <h3 id="memo-linked-from" className="px-4 pt-3 pb-1 text-xs font-semibold text-muted-foreground">
            {intl.formatMessage(lm.linkedFrom)}
          </h3>
          <LinkList links={memo.linkedFrom} kindLabel={(l) => intl.formatMessage(fromLabels[l.kind])} />
        </section>
      ) : null}
      {memo.canLink ? (
        <div className="border-t px-4 py-2.5">
          <Button
            variant="outline"
            onClick={() => {
              setLinking(true)
            }}
          >
            <Link2 aria-hidden="true" />
            {intl.formatMessage(tm.linkMemo)}
          </Button>
        </div>
      ) : null}
      {linking ? (
        <LinkDialog
          memo={memo}
          onClose={() => {
            setLinking(false)
          }}
          onLinked={(next) => {
            setLinking(false)
            onChanged(next)
            onDone(intl.formatMessage(lm.added))
          }}
        />
      ) : null}
    </section>
  )
}

/** "Link a memo" (owner's update 28): find it, then how this memo relates to it. */
function LinkDialog({
  memo,
  onClose,
  onLinked,
}: {
  memo: MemoView
  onClose: () => void
  onLinked: (next: MemoView) => void
}) {
  const intl = useIntl()
  // One key per opening: a retry after a lost answer is the same link.
  const [key] = useState(() => newIdempotencyKey())
  const [found, setFound] = useState<FoundMemoView>()
  const [changing, setChanging] = useState(false)
  const defaultValues: { target: string; kind: LinkKind } = { target: '', kind: 'REFERS_TO' }
  const form = useAppForm({ defaultValues })
  // A memo the server refuses goes under the search; anything else into the dialog's "Not done" alert.
  const refusal = (problem: unknown): Refusal => {
    if (!isProblem(problem)) return intl.formatMessage(mm.failed)
    const field = problem.errors?.find((e) => e.field === 'targetReference' || e.field === 'kind')
    if (field) return { fields: { [field.field === 'kind' ? 'kind' : 'target']: field.message } }
    return problem.detail ?? intl.formatMessage(mm.failed)
  }
  return (
    <FormDialog
      form={form}
      size="list"
      title={intl.formatMessage(tm.linkMemo)}
      submitLabel={intl.formatMessage(lm.add)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={refusal}
      onSubmit={async ({ target, kind }) => {
        const next = await linkMemo({
          path: { id: memo.id },
          headers: { 'Idempotency-Key': key },
          body: { targetId: target, kind },
          throwOnError: true,
        })
        onLinked(next.data)
      }}
      onClose={onClose}
    >
      <form.AppField name="target" validators={{ onDynamic: ({ value }) => (value ? undefined : lm.chooseFirst) }}>
        {(field) => {
          const error =
            field.state.meta.errors.length > 0 ? formatFormError(intl, field.state.meta.errors[0]) : undefined
          return found ? (
            <ChosenMemo
              memo={found}
              error={error}
              onChange={() => {
                setFound(undefined)
                setChanging(true)
                field.handleChange('')
              }}
            />
          ) : (
            <FindMemo
              linkFrom={memo.id}
              error={error}
              focused={changing}
              action={(m, name) => (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={intl.formatMessage(fdmv.chooseNamed, { name })}
                  onClick={() => {
                    setFound(m)
                    field.handleChange(m.memoId)
                  }}
                >
                  {intl.formatMessage(fdm.choose)}
                </Button>
              )}
            />
          )
        }}
      </form.AppField>
      <form.AppField name="kind">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(lm.kind)}
            options={KINDS.map((k) => ({ value: k, label: intl.formatMessage(linkKinds[k]) }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** The memo found, in place of the search, with Change, which takes the focus so the keyboard keeps its place. */
function ChosenMemo({
  memo,
  error,
  onChange,
}: {
  memo: FoundMemoView
  error: string | undefined
  onChange: () => void
}) {
  const intl = useIntl()
  const change = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    change.current?.focus()
  }, [])
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{intl.formatMessage(fdm.chosen)}</span>
      <div className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2">
        <FoundMemo memo={memo} />
        <Button ref={change} variant="outline" size="sm" onClick={onChange}>
          {intl.formatMessage(fdm.change)}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function LinkList({
  links,
  kindLabel,
  onRemove,
  busy,
}: {
  links: MemoLinkView[]
  kindLabel: (link: MemoLinkView) => string
  onRemove?: (link: MemoLinkView) => void
  busy?: boolean
}) {
  const intl = useIntl()
  return (
    <ul>
      {links.map((link) => (
        <li
          key={link.id}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-hover px-4 py-2.5 text-sm last:border-b-0"
        >
          <span className="w-full shrink-0 text-xs text-muted-foreground sm:w-28">{kindLabel(link)}</span>
          <Link
            to="/memos/$memoId"
            params={{ memoId: link.memoId }}
            className="flex min-w-0 flex-1 flex-col rounded-sm hover:underline"
          >
            <span className="truncate font-medium">{link.subject}</span>
            <span className="font-mono text-xs text-muted-foreground">{referenceOf(intl, link.reference)}</span>
          </Link>
          <Badge tone={statusTone[link.status]} icon={statusIcon[link.status]}>
            {intl.formatMessage(statusLabels[link.status])}
          </Badge>
          {onRemove && link.removable ? (
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={intl.formatMessage(removeLabel.remove, { reference: referenceOf(intl, link.reference) })}
              onClick={() => {
                onRemove(link)
              }}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
