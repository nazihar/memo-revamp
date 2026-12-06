import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Bookmark, Pencil, Search, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listSavedSearchesOptions, listSavedSearchesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { deleteSavedSearch, replaceSavedSearch } from '@/api/generated/sdk.gen'
import type { SavedSearchView } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { useToast } from '@/components/ui/toast-context'
import { usePhone } from '@/lib/use-media-query'
import { NameDialog, SummaryChips } from './SaveSearchDialog'
import { summaryOf, type NameOf } from './search-chips'
import { sm, smv } from './search-messages'
import { locationOf } from './search-params'
import { saveProblem } from './search-problems'

/** Newest first (design §4.1): by when each was saved, in the browser. */
function newestFirst(items: readonly SavedSearchView[]): SavedSearchView[] {
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** The names of a saved search's types and units as they are now (E06-d); one no longer known says so. */
function namesOf(intl: IntlShape, saved: SavedSearchView): NameOf {
  const types = new Map(saved.labels.types.map((l) => [l.id, l.name]))
  const units = new Map(saved.labels.units.map((l) => [l.id, l.name]))
  return (facet, id) =>
    facet === 'type'
      ? (types.get(id) ?? intl.formatMessage(sm.typeGone))
      : (units.get(id) ?? intl.formatMessage(sm.unitGone))
}

function savedLine(intl: IntlShape, saved: SavedSearchView): string {
  const day = (iso: string) => intl.formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })
  const created = day(saved.createdAt)
  const updated = day(saved.updatedAt)
  return updated === created
    ? intl.formatMessage(smv.savedOn, { created })
    : intl.formatMessage(smv.savedChanged, { created, updated })
}

/**
 * `/search/saved` (flow H3, redesign E06 §4.1): the person's own saved searches, newest first, each with what it looks
 * for in words (types and units by name), when it was saved, and Open, Rename and Delete; on phones those three are in
 * a ⋯ sheet.
 */
export function SavedSearchesPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const phone = usePhone()
  const saved = useQuery(listSavedSearchesOptions())
  const [renaming, setRenaming] = useState<SavedSearchView>()
  const [deleting, setDeleting] = useState<SavedSearchView>()
  const items = newestFirst(saved.data ?? [])

  return (
    <section aria-labelledby="saved-searches-title" className="flex flex-col gap-4">
      <PageHeader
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
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={intl.formatMessage(sm.savedEmpty)}
          description={intl.formatMessage(sm.savedEmptyHint)}
          action={<Button render={<Link to="/search" />}>{intl.formatMessage(sm.goToSearch)}</Button>}
        />
      ) : (
        <>
          <ul className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0">
            {items.map((s) => {
              const target = locationOf(s.criteria)
              const open = () => void navigate({ to: '/search', search: target.search, hash: target.hash })
              return (
                <li key={s.id} className="flex items-start gap-3 py-3.5 ps-4 pe-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground max-sm:hidden"
                  >
                    <Bookmark className="size-4" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Link
                      to="/search"
                      search={target.search}
                      hash={target.hash}
                      dir="auto"
                      className="w-fit max-w-full font-medium break-words underline-offset-4 hover:underline [text-align:match-parent]"
                    >
                      {s.name}
                    </Link>
                    <SummaryChips parts={summaryOf(intl, target.search, s.criteria.q ?? '', namesOf(intl, s))} />
                    <span className="text-xs text-muted-foreground">{savedLine(intl, s)}</span>
                  </div>
                  {phone ? (
                    <ResponsiveMenu label={intl.formatMessage(smv.actionsFor, { name: s.name })}>
                      <ResponsiveMenuItem onSelect={open}>{intl.formatMessage(sm.open)}</ResponsiveMenuItem>
                      <ResponsiveMenuItem
                        onSelect={() => {
                          setRenaming(s)
                        }}
                      >
                        {intl.formatMessage(sm.rename)}
                      </ResponsiveMenuItem>
                      <ResponsiveMenuItem
                        destructive
                        onSelect={() => {
                          setDeleting(s)
                        }}
                      >
                        {intl.formatMessage(sm.delete)}
                      </ResponsiveMenuItem>
                    </ResponsiveMenu>
                  ) : (
                    <span className="flex shrink-0 items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={intl.formatMessage(smv.openFor, { name: s.name })}
                        render={<Link to="/search" search={target.search} hash={target.hash} />}
                      >
                        {intl.formatMessage(sm.open)}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-haspopup="dialog"
                        aria-label={intl.formatMessage(smv.renameFor, { name: s.name })}
                        title={intl.formatMessage(sm.rename)}
                        onClick={() => {
                          setRenaming(s)
                        }}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-haspopup="dialog"
                        aria-label={intl.formatMessage(smv.deleteFor, { name: s.name })}
                        title={intl.formatMessage(sm.delete)}
                        onClick={() => {
                          setDeleting(s)
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-muted-foreground">{intl.formatMessage(sm.savedFoot)}</p>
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
