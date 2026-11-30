// The search palette (E03 T3, research Q2): Base UI's Autocomplete with its list `inline`, inside the kit's Dialog. No
// popup of its own, so Base UI renders neither an `aria-hidden` page nor its "Dismiss" button; the Dialog traps focus,
// closes on Escape and returns focus to the search button. It loads as its own chunk (SearchButton).
import { Autocomplete } from '@base-ui/react/autocomplete'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { listSavedSearchesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { suggestSearch } from '@/api/generated/sdk.gen'
import { Dialog } from '@/components/ui/dialog'
import { controlClassName } from '@/components/ui/input'
import { useSession } from '@/features/auth/session'
import { cn } from '@/lib/utils'
import { useRecentSearches } from './recent-searches'
import { sbm } from './search-messages'
import { hashOf, locationOf } from './search-params'

/**
 * The kit's option look (`ui/select` `optionClassName`, without its check mark's end padding), written out here: importing
 * it would bring the whole Select and its positioning into this chunk (about 20 KB gzip).
 */
const optionLook =
  "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground touch:min-h-11 touch:text-base [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

/** Suggestions start once the word being typed has this many characters (design E05 §3). */
const MIN_PREFIX = 3
const DEBOUNCE_MS = 300
const MAX_SAVED = 5

interface Option {
  key: string
  label: string
  detail?: string
  run: () => void
}

interface Group {
  key: string
  label?: string
  items: Option[]
}

/** The field and its list: mounted while the palette is open, so each opening starts empty. */
function PaletteSearch({ close }: { close: () => void }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const session = useSession()
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const recent = useRecentSearches(session.data?.user?.id)
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  // The option the arrows are on: Enter opens it (Base UI clicks it), or searches for the words when there is none.
  const highlighted = useRef<Option | undefined>(undefined)

  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(text.trim())
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])

  const lastWord = term.split(/\s+/).pop() ?? ''
  const suggest = useQuery({
    // A POST, so the words never go in a URL; the key holds them in memory only.
    queryKey: ['memoSearchSuggest', term],
    queryFn: async ({ signal }) => {
      const { data } = await suggestSearch({ body: { q: term }, signal, throwOnError: true })
      return data
    },
    enabled: signedIn && lastWord.length >= MIN_PREFIX,
    staleTime: 30_000,
    retry: false,
  })
  const saved = useQuery({ ...listSavedSearchesOptions(), enabled: signedIn, staleTime: 30_000 })

  /** Closes the palette, then goes: focus returns to the button as the next page shows. */
  const go = (to: () => void) => () => {
    close()
    to()
  }
  const searchFor = (q: string) => {
    close()
    void navigate({ to: '/search', search: {}, hash: hashOf(q) })
  }

  const needle = text.trim()
  const lower = needle.toLowerCase()
  const groups: Group[] = []
  if (needle) {
    groups.push({
      key: 'search',
      items: [
        {
          key: 'search',
          label: intl.formatMessage(sbm.searchFor, { text: needle }),
          run: () => {
            searchFor(needle)
          },
        },
      ],
    })
  }
  if (needle && term === needle && lastWord.length >= MIN_PREFIX && suggest.data?.length) {
    groups.push({
      key: 'memos',
      label: intl.formatMessage(sbm.groupMemos),
      items: suggest.data.map((s) => ({
        key: `memo-${s.memoId}`,
        label: s.subject,
        detail: s.number ?? undefined,
        run: go(() => {
          void navigate({ to: '/memos/$memoId', params: { memoId: s.memoId } })
        }),
      })),
    })
  }
  const recentShown = recent.filter((t) => t !== needle && t.toLowerCase().includes(lower))
  if (recentShown.length > 0) {
    groups.push({
      key: 'recent',
      label: intl.formatMessage(sbm.groupRecent),
      items: recentShown.map((t) => ({
        key: `recent-${t}`,
        label: t,
        run: () => {
          searchFor(t)
        },
      })),
    })
  }
  const savedShown = (saved.data ?? []).filter((s) => s.name.toLowerCase().includes(lower)).slice(0, MAX_SAVED)
  if (savedShown.length > 0 || (!needle && saved.isSuccess)) {
    groups.push({
      key: 'saved',
      label: intl.formatMessage(sbm.groupSaved),
      items: [
        ...savedShown.map((s) => ({
          key: `saved-${s.id}`,
          label: s.name,
          run: go(() => {
            void navigate({ to: '/search', ...locationOf(s.criteria) })
          }),
        })),
        {
          key: 'all-saved',
          label: intl.formatMessage(sbm.allSaved),
          run: go(() => {
            void navigate({ to: '/search/saved' })
          }),
        },
      ],
    })
  }
  const count = groups.reduce((n, g) => n + g.items.length, 0)

  return (
    <form
      noValidate
      role="search"
      aria-label={intl.formatMessage(sbm.label)}
      onSubmit={(e) => {
        e.preventDefault()
      }}
    >
      <Autocomplete.Root
        inline
        open
        mode="none"
        items={groups}
        value={text}
        onValueChange={(value) => {
          setText(value)
        }}
        itemToStringValue={(option: Option) => option.label}
        onItemHighlighted={(option: Option | undefined) => {
          highlighted.current = option
        }}
      >
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Autocomplete.Input
            aria-label={intl.formatMessage(sbm.label)}
            placeholder={intl.formatMessage(sbm.placeholder)}
            enterKeyHint="search"
            onKeyDown={(e) => {
              // Base UI leaves Enter with no option highlighted to the page (an inline list has no form of its own).
              if (e.key !== 'Enter' || e.nativeEvent.isComposing || highlighted.current) return
              e.preventDefault()
              if (needle) searchFor(needle)
            }}
            // The field, not the Dialog's Close button, has the focus when the palette opens (WAI-ARIA dialog pattern).
            autoFocus
            className={cn(controlClassName, 'min-h-9 ps-9')}
          />
        </div>
        <Autocomplete.List className="mt-2 flex flex-col gap-1 data-empty:mt-0">
          {(group: Group) => (
            <Autocomplete.Group key={group.key} items={group.items}>
              {group.label ? (
                <Autocomplete.GroupLabel className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                  {group.label}
                </Autocomplete.GroupLabel>
              ) : null}
              <Autocomplete.Collection>
                {(option: Option) => (
                  <Autocomplete.Item key={option.key} value={option} onClick={option.run} className={optionLook}>
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.detail ? (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{option.detail}</span>
                    ) : null}
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
        <Autocomplete.Status className="sr-only">
          {count > 0 ? intl.formatMessage(sbm.options, { count }) : null}
        </Autocomplete.Status>
      </Autocomplete.Root>
    </form>
  )
}

/** The kit's Dialog near the top of the window (Rules §6, the list width), with the search inside. */
export default function SearchPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const intl = useIntl()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={intl.formatMessage(sbm.label)}
      size="list"
      className="mt-[8dvh] max-h-[84dvh] self-start"
    >
      <PaletteSearch
        close={() => {
          onOpenChange(false)
        }}
      />
    </Dialog>
  )
}
