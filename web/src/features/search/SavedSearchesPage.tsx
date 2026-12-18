import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Bookmark, Pencil, Search, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactElement } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listSavedSearchesOptions, listSavedSearchesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { deleteSavedSearch, replaceSavedSearch } from '@/api/generated/sdk.gen'
import type { SavedSearchView } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ListFilters } from '@/features/inbox/ListFilters'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { NameDialog } from './SaveSearchDialog'
import { newestFirst, savedLine } from './saved-lines'
import { sm, smv } from './search-messages'
import { locationOf } from './search-params'
import { saveProblem } from './search-problems'

/** How many searches a person may keep (backend `SavedSearches.MAX_PER_PERSON`). */
const MAX_SAVED = 50

/** The criteria line's parts, with a "·" between them drawn by CSS. */
const LINE = "[&>*+*]:before:mx-1 [&>*+*]:before:content-['·']"

const ROW_LINK =
  'font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

/** Whether every word typed is in the saved search's name or in the words it searches for (case aside). */
function matches(s: SavedSearchView, words: string[]): boolean {
  const text = `${s.name} ${s.criteria.q ?? ''}`.toLocaleLowerCase()
  return words.every((w) => text.includes(w))
}

/**
 * `/search/saved` (flow H3; the Saved boards redrawn in the list kit 2026-12-17): the person's own saved searches,
 * newest first. The toolbar's words field (a name or the searches' words), the list's line ("12 of 50 saved · newest
 * first"), then the kit table: the name, the row's link, over its words and what differs from a plain search; the day
 * it was saved; Rename and Delete as icon buttons with tooltips (a ⋯ menu with Open on phones). The table's footer says
 * what a saved search keeps.
 */
export function SavedSearchesPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const phone = usePhone()
  const saved = useQuery(listSavedSearchesOptions())
  const [renaming, setRenaming] = useState<SavedSearchView>()
  const [deleting, setDeleting] = useState<SavedSearchView>()
  const [find, setFind] = useState('')
  const all = newestFirst(saved.data ?? [])
  const words = find.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const items = words.length ? all.filter((s) => matches(s, words)) : all
  const day = (iso: string) => intl.formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })
  const open = (s: SavedSearchView) => {
    const target = locationOf(s.criteria)
    void navigate({ to: '/search', search: target.search, hash: target.hash })
  }
  const actions = { open, rename: setRenaming, remove: setDeleting }

  return (
    <section aria-labelledby="saved-searches-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="saved-searches-title">{intl.formatMessage(sm.savedTitle)}</span>}
        description={intl.formatMessage(sm.savedLead)}
        actions={
          <Button render={<Link to="/search" />}>
            <Search aria-hidden="true" />
            {intl.formatMessage(sm.newSearch)}
          </Button>
        }
      />
      {saved.isPending ? (
        <LoadingState />
      ) : saved.isError ? (
        <ErrorState error={saved.error} onRetry={() => void saved.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={intl.formatMessage(sm.savedEmpty)}
          description={intl.formatMessage(sm.savedEmptyHint)}
        />
      ) : (
        <>
          <ListFilters
            label={intl.formatMessage(sm.listLabel)}
            words={find}
            wordsLabel={intl.formatMessage(sm.wordsLabel)}
            placeholder={intl.formatMessage(sm.wordsLabel)}
            onWords={setFind}
            filters={[]}
            showLabel=""
            onClear={() => {
              setFind('')
            }}
          />
          <p aria-live="polite" className="text-[0.8125rem] text-muted-foreground">
            {words.length
              ? intl.formatMessage(smv.matchLine, { shown: items.length, count: all.length })
              : intl.formatMessage(smv.savedLine, { count: all.length, max: MAX_SAVED })}
          </p>
          <DataTable
            caption={intl.formatMessage(sm.savedTitle)}
            columns={phone ? phoneColumns(intl, day, actions) : tableColumns(intl, day, actions)}
            rows={items}
            getRowId={(s) => s.id}
            note={intl.formatMessage(sm.savedFoot)}
            empty={
              <EmptyState
                title={intl.formatMessage(smv.noMatch, { q: find.trim() })}
                description={intl.formatMessage(sm.noMatchHint)}
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFind('')
                    }}
                  >
                    {intl.formatMessage(sm.clear)}
                  </Button>
                }
              />
            }
          />
        </>
      )}
      {renaming ? (
        <RenameDialog
          saved={renaming}
          onClose={() => {
            setRenaming(undefined)
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteDialog
          saved={deleting}
          onClose={() => {
            setDeleting(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

type Column = DataTableColumn<SavedSearchView>
interface Actions {
  open: (s: SavedSearchView) => void
  rename: (s: SavedSearchView) => void
  remove: (s: SavedSearchView) => void
}

/** The name as the row's link, to the search it keeps. */
function NameLink({ saved: s }: { saved: SavedSearchView }) {
  const target = locationOf(s.criteria)
  return (
    <Link to="/search" search={target.search} hash={target.hash} dir="auto" className={ROW_LINK}>
      {s.name}
    </Link>
  )
}

/** The words in quotes, then only what differs from a plain search. */
function Criteria({ saved: s }: { saved: SavedSearchView }) {
  const intl = useIntl()
  const line = savedLine(intl, s)
  return (
    <span className={cn(LINE, 'text-xs text-muted-foreground')}>
      <span dir="auto" className="font-semibold text-foreground/80">
        {line.words}
      </span>
      {line.rest.map((part) => (
        <span key={part}>{part}</span>
      ))}
    </span>
  )
}

function tableColumns(intl: IntlShape, day: (iso: string) => string, act: Actions): Column[] {
  return [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      grow: true,
      header: intl.formatMessage(sm.colName),
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col gap-0.5">
          <NameLink saved={row.original} />
          <Criteria saved={row.original} />
        </span>
      ),
    },
    {
      id: 'saved',
      header: intl.formatMessage(sm.colSaved),
      cell: ({ row }) => <span className="whitespace-nowrap">{day(row.original.createdAt)}</span>,
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(sm.colActions)}</span>,
      cell: ({ row }) => (
        <span className="flex items-center justify-end gap-0.5">
          <Tip tip={intl.formatMessage(sm.rename)}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-haspopup="dialog"
              aria-label={intl.formatMessage(smv.renameFor, { name: row.original.name })}
              onClick={() => {
                act.rename(row.original)
              }}
            >
              <Pencil aria-hidden="true" />
            </Button>
          </Tip>
          <Tip tip={intl.formatMessage(sm.delete)}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-haspopup="dialog"
              aria-label={intl.formatMessage(smv.deleteFor, { name: row.original.name })}
              onClick={() => {
                act.remove(row.original)
              }}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </Tip>
        </span>
      ),
    },
  ]
}

/** Phones: a card per saved search: the name; the day it was saved; the criteria; ⋯ for Open, Rename and Delete. */
function phoneColumns(intl: IntlShape, day: (iso: string) => string, act: Actions): Column[] {
  return [
    { id: 'name', phone: 'title', header: '', cell: ({ row }) => <NameLink saved={row.original} /> },
    {
      id: 'saved',
      phone: 'meta',
      header: '',
      cell: ({ row }) => intl.formatMessage(smv.savedOn, { created: day(row.original.createdAt) }),
    },
    { id: 'criteria', phone: { line: 1 }, header: '', cell: ({ row }) => <Criteria saved={row.original} /> },
    {
      id: 'actions',
      phone: 'actions',
      header: '',
      cell: ({ row }) => (
        <ResponsiveMenu label={intl.formatMessage(smv.actionsFor, { name: row.original.name })}>
          <ResponsiveMenuItem
            onSelect={() => {
              act.open(row.original)
            }}
          >
            {intl.formatMessage(sm.open)}
          </ResponsiveMenuItem>
          <ResponsiveMenuItem
            onSelect={() => {
              act.rename(row.original)
            }}
          >
            {intl.formatMessage(sm.rename)}
          </ResponsiveMenuItem>
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              act.remove(row.original)
            }}
          >
            {intl.formatMessage(sm.delete)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      ),
    },
  ]
}

/** A tooltip that only repeats the button's own name (Base UI's tooltip is visual only, ADR-0071). */
function Tip({ tip, children }: { tip: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  )
}

/** Rename (design §4.1): only the name changes, with the version read, so a change elsewhere is caught (412). */
function RenameDialog({ saved, onClose }: { saved: SavedSearchView; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  return (
    <NameDialog
      title={intl.formatMessage(sm.renameTitle)}
      description={intl.formatMessage(sm.renameLead)}
      initial={saved.name}
      submitLabel={intl.formatMessage(sm.save)}
      onSave={async (name) => {
        await replaceSavedSearch({
          path: { id: saved.id },
          headers: { 'If-Match': `"${String(saved.version)}"` },
          body: { name, criteria: saved.criteria },
          throwOnError: true,
        })
        toast.show(intl.formatMessage(sm.renamed))
        await queryClient.invalidateQueries({ queryKey: listSavedSearchesQueryKey() })
        return undefined
      }}
      onClose={onClose}
    />
  )
}

function DeleteDialog({ saved, onClose }: { saved: SavedSearchView; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const confirmed = useRef(false)
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !confirmed.current) onClose()
      }}
      title={intl.formatMessage(smv.deleteTitle, { name: saved.name })}
      description={intl.formatMessage(sm.deleteLead)}
      confirmLabel={intl.formatMessage(sm.delete)}
      cancelLabel={intl.formatMessage(sm.keep)}
      destructive
      onConfirm={() => {
        confirmed.current = true
        deleteSavedSearch({
          path: { id: saved.id },
          headers: { 'If-Match': `"${String(saved.version)}"` },
          throwOnError: true,
        })
          .then(async () => {
            toast.show(intl.formatMessage(sm.deleted))
            await queryClient.invalidateQueries({ queryKey: listSavedSearchesQueryKey() })
          })
          .catch((error: unknown) => {
            toast.show(intl.formatMessage(saveProblem(error)), 'error')
          })
          .finally(onClose)
      }}
    />
  )
}
