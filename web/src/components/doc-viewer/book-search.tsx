import { Highlighter } from 'lucide-react'
import { useEffect, useRef, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import type { BookSearchResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { NO_SEARCH, type BookSearch } from './book-tools'
import { an } from './annotate/annotate-messages'
import { bs, bsv, bvv } from './book-viewer-messages'

/** Around a result's words: they are cut from the middle of the page's text. */
const ELLIPSIS = '…'

/** The words a search may have (E03 design §3: 2 to 100 characters, trimmed). */
function fits(q: string): boolean {
  // Code points, as the server counts them (a pair of surrogates is one).
  const length = q.trim().replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length
  return length >= 2 && length <= 100
}

/**
 * The Search panel (Phase 5 E03 T6, board B3): "Search this book", the field and Search; then "12 results", "Showing the
 * first 100 results" with "Add words to narrow the search.", or "No results for “…”." with why words may be missed;
 * each result "Page 14 · …snippet…", which moves the pages there. The words go to the server in a POST body (never in
 * the address); only the reader's own copy is searched. A memo's document is searched here in the browser ([ask]). The status line is polite, so the count is read out.
 */
export function SearchPanel({
  ask,
  label,
  noneMore,
  search,
  onSearch,
  onChoose,
  onTrouble,
  input,
  phone,
  onHighlight,
}: {
  /** Looks for the words: refused with a problem (401, 403, 404, 422, 429), as the server's search is. */
  ask: (q: string) => Promise<BookSearchResponse>
  /** What is searched, where it is not the board book: the field's name, and why words may be missed. */
  label?: string | undefined
  noneMore?: string | undefined
  search: BookSearch
  onSearch: (next: (was: BookSearch) => BookSearch) => void
  /** A result chosen: the viewer moves to its page and marks the words. */
  onChoose: (index: number, page: number) => void
  /** The copy is no longer the reader's (404) or the session ended (401). */
  onTrouble: (status: number) => void
  input: RefObject<HTMLInputElement | null>
  phone: boolean
  /** "Highlight this" under the result chosen (E04 T5, board A5), when the copy can be marked. */
  onHighlight?: ((index: number) => void) | undefined
}) {
  const intl = useIntl()
  const asking = useRef(0)
  // An answer that comes after the panel went (another copy, the book closed or idle) is dropped: the viewer keys the
  // panel by its copy, so a late answer never lands on another copy's pages.
  // A search left unanswered when the panel last closed is not waited for again.
  const leftBusy = useRef(search.busy)
  const searchTo = useRef(onSearch)
  useEffect(() => {
    searchTo.current = onSearch
  })
  useEffect(() => {
    if (leftBusy.current) searchTo.current((was) => ({ ...was, busy: false }))
    return () => {
      asking.current += 1
    }
  }, [])

  // The field takes the focus as the panel opens (Search, F or Ctrl+F).
  useEffect(() => {
    input.current?.focus()
  }, [input])

  const run = async () => {
    const q = search.q.trim()
    if (!fits(q)) {
      onSearch((was) => ({ ...was, error: 'length' }))
      input.current?.focus()
      return
    }
    const turn = ++asking.current
    onSearch((was) => ({ ...was, busy: true, error: undefined }))
    try {
      const result = await ask(q)
      if (turn !== asking.current) return
      onSearch((was) => ({ ...was, busy: false, asked: q, result, chosen: undefined }))
    } catch (error) {
      if (turn !== asking.current) return
      const status = isProblem(error) ? error.status : undefined
      if (status === 401 || status === 403 || status === 404) {
        onSearch(() => NO_SEARCH)
        onTrouble(status)
        return
      }
      const code = status === 422 ? 'length' : status === 429 ? 'tooMany' : 'failed'
      onSearch((was) => ({ ...was, busy: false, error: code, asked: undefined, result: undefined, chosen: undefined }))
    }
  }

  const result = search.result
  const hits = result?.hits ?? []
  const line = search.busy
    ? intl.formatMessage(bs.searching)
    : result && search.asked !== undefined
      ? hits.length === 0
        ? intl.formatMessage(bsv.none, { q: search.asked })
        : result.truncated
          ? intl.formatMessage(bsv.first, { count: hits.length })
          : intl.formatMessage(bsv.results, { count: hits.length })
      : search.error === 'tooMany'
        ? intl.formatMessage(bs.tooMany)
        : search.error === 'failed'
          ? intl.formatMessage(bs.failed)
          : ''

  return (
    <div className="flex flex-col gap-2.5 px-1">
      <form
        role="search"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void run()
        }}
      >
        <Field
          label={label ?? intl.formatMessage(bs.label)}
          error={search.error === 'length' ? intl.formatMessage(bs.length) : undefined}
        >
          {(control) => (
            <div className="flex gap-1.5">
              <Input
                {...control}
                ref={input}
                type="search"
                autoComplete="off"
                enterKeyHint="search"
                placeholder={intl.formatMessage(bs.placeholder)}
                value={search.q}
                className={cn('min-w-0 flex-1', phone && 'h-11 text-base')}
                onChange={(event) => {
                  const q = event.target.value
                  onSearch((was) => ({ ...was, q, ...(was.error === 'length' ? { error: undefined } : {}) }))
                }}
              />
              <Button type="submit" size={phone ? 'lg' : 'default'} disabled={search.busy}>
                {intl.formatMessage(bs.go)}
              </Button>
            </div>
          )}
        </Field>
      </form>
      <p role="status" className="text-sm font-medium">
        {line}
      </p>
      {result && !search.busy && result.truncated && hits.length ? (
        <p className="text-meta text-muted-foreground">{intl.formatMessage(bs.narrow)}</p>
      ) : null}
      {result && !search.busy && !hits.length ? (
        <p className="text-meta text-muted-foreground">{noneMore ?? intl.formatMessage(bs.noneMore)}</p>
      ) : null}
      {hits.length ? (
        <ul aria-label={intl.formatMessage(bs.list)} className="-mx-2 flex flex-col gap-0.5">
          {hits.map((hit, index) => {
            const page = hit.page ?? 1
            const chosen = search.chosen === index
            return (
              <li key={`${String(page)}-${String(index)}`}>
                <button
                  type="button"
                  aria-current={chosen ? 'true' : undefined}
                  onClick={() => {
                    onSearch((was) => ({ ...was, chosen: index }))
                    onChoose(index, page)
                  }}
                  className={cn(
                    'flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-start hover:bg-accent',
                    phone && 'min-h-11',
                    chosen && 'bg-active',
                  )}
                >
                  <span className="text-meta font-semibold">{intl.formatMessage(bvv.page, { page })}</span>
                  <span dir="auto" className="text-meta text-text-2">
                    {ELLIPSIS}
                    {hit.before}
                    <mark className="bg-status-warn-bg font-semibold text-foreground">{hit.match}</mark>
                    {hit.after}
                    {ELLIPSIS}
                  </span>
                </button>
                {chosen && onHighlight ? (
                  <span className="flex px-2 pt-0.5 pb-1.5">
                    <Button
                      variant="outline"
                      size={phone ? 'lg' : 'sm'}
                      onClick={() => {
                        onHighlight(index)
                      }}
                    >
                      <Highlighter aria-hidden="true" />
                      {intl.formatMessage(an.highlightThis)}
                    </Button>
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(bs.keys)}</p>
    </div>
  )
}
