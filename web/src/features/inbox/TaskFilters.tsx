import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useState } from 'react'
import { useIntl } from 'react-intl'
import type { MemoTypeOption } from '@/api/generated/types.gen'
import { FilterButton } from '@/components/page/FilterButton'
import { SortButton } from '@/components/page/SortButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioField } from '@/components/ui/radio-field'
import { usePhone } from '@/lib/use-media-query'
import { MAX_TYPES, MAX_WORDS, type DueFilter, type TaskSort } from './inbox-params'
import { km, kmv } from './my-tasks-messages'
import type { TaskQueue } from './queue'

/** How long the words rest before the list asks the server (design §4.3). */
const DEBOUNCE_MS = 300

/** What a filter change sets; the words change on their own (`onWords`). */
export interface TaskFilterChange {
  types?: string[]
  due?: DueFilter | undefined
  sort?: TaskSort
}

export interface TaskFiltersProps {
  /** The view shown: its sort, memo types, Due and words. */
  queue: TaskQueue
  /** The organisation's published memo types; none while they load. */
  memoTypes: readonly MemoTypeOption[]
  /** The server's count of the tasks the filters find, for "Show {n} tasks". */
  total: number | undefined
  onChange: (change: TaskFilterChange) => void
  /** The words, after they rest for 300 ms (empty: none). */
  onWords: (q: string) => void
}

/**
 * My tasks' toolbar (design §4.3; Rules: filters above the list): "Filter tasks…" (240 px, its words in the fragment),
 * the Memo type and Due filter buttons, and the sort. On phones the field has its own row, then "Filters" (a bottom
 * sheet with Memo type and Due, "Show {n} tasks" and "Clear filters") and the sort; the list's own Select follows.
 */
export function TaskFilters({ queue, memoTypes, total, onChange, onWords }: TaskFiltersProps) {
  const intl = useIntl()
  const phone = usePhone()
  const typeNames = queue.types
    .map((id) => memoTypes.find((t) => t.id === id)?.name)
    .filter((name): name is string => name !== undefined)
  const dueName = queue.due ? intl.formatMessage(DUE_LABEL[queue.due]) : undefined

  const sort = (
    <SortButton<TaskSort>
      value={queue.sort}
      onValueChange={(next) => {
        onChange({ sort: next })
      }}
      options={[
        { value: 'due', label: intl.formatMessage(km.sortDue) },
        { value: 'newest', label: intl.formatMessage(km.sortNewest) },
        { value: 'oldest', label: intl.formatMessage(km.sortOldest) },
      ]}
    />
  )

  if (phone) {
    return (
      <div className="flex flex-col gap-2">
        <WordsField words={queue.q ?? ''} onWords={onWords} />
        <div className="flex flex-wrap items-center gap-2">
          <PhoneFilters
            queue={queue}
            memoTypes={memoTypes}
            total={total}
            onChange={onChange}
            count={(queue.types.length > 0 ? 1 : 0) + (queue.due ? 1 : 0)}
          />
          {sort}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <WordsField words={queue.q ?? ''} onWords={onWords} />
      <FilterButton
        label={intl.formatMessage(km.filterType)}
        value={typeNames}
        onClear={() => {
          onChange({ types: [] })
        }}
        className="w-72"
      >
        <TypeChoices
          chosen={queue.types}
          memoTypes={memoTypes}
          onChange={(types) => {
            onChange({ types })
          }}
        />
      </FilterButton>
      <FilterButton
        label={intl.formatMessage(km.filterDue)}
        value={dueName}
        onClear={() => {
          onChange({ due: undefined })
        }}
      >
        {(close) => (
          <DueChoices
            value={queue.due}
            onChange={(due) => {
              onChange({ due })
              close()
            }}
          />
        )}
      </FilterButton>
      {sort}
    </div>
  )
}

const DUE_LABEL = {
  overdue: km.dueOverdue,
  soon: km.dueSoon,
  later: km.dueLater,
  none: km.dueNone,
} as const

/**
 * "Filter tasks…": the words the list filters by, sent once they rest for 300 ms. Words set from outside (back and
 * forward, a link, Clear filters) replace what the field holds.
 */
function WordsField({ words, onWords }: { words: string; onWords: (q: string) => void }) {
  const intl = useIntl()
  const [text, setText] = useState(words)
  const [seen, setSeen] = useState(words)
  if (words !== seen) {
    setSeen(words)
    if (words !== text.trim()) setText(words)
  }
  const send = useEffectEvent((q: string) => {
    onWords(q)
  })
  useEffect(() => {
    const clean = text.trim()
    if (clean === words) return
    const timer = setTimeout(() => {
      send(clean)
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text, words])
  return (
    <Input
      type="search"
      aria-label={intl.formatMessage(km.words)}
      placeholder={intl.formatMessage(km.wordsPlaceholder)}
      maxLength={MAX_WORDS}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
      }}
      className="w-full sm:w-60"
    />
  )
}

/** The memo types, more than one allowed (at most ten, the query's limit). */
function TypeChoices({
  chosen,
  memoTypes,
  onChange,
}: {
  chosen: readonly string[]
  memoTypes: readonly MemoTypeOption[]
  onChange: (types: string[]) => void
}) {
  const intl = useIntl()
  const legend = useId()
  if (memoTypes.length === 0) {
    return <p className="text-sm text-muted-foreground">{intl.formatMessage(km.noTypes)}</p>
  }
  return (
    <div role="group" aria-labelledby={legend} className="flex flex-col">
      <span id={legend} className="sr-only">
        {intl.formatMessage(km.filterType)}
      </span>
      {memoTypes.map((type) => {
        const on = chosen.includes(type.id)
        return (
          <label key={type.id} className="flex min-h-8 items-center gap-2 text-sm touch:min-h-11">
            <Checkbox
              checked={on}
              disabled={!on && chosen.length >= MAX_TYPES}
              onCheckedChange={(checked) => {
                onChange(checked ? [...chosen, type.id] : chosen.filter((id) => id !== type.id))
              }}
            />
            <span className="min-w-0 break-words">{type.name}</span>
          </label>
        )
      })}
    </div>
  )
}

/** Overdue, Due soon (before the server's `dueSoonBefore`), Later, No due date. */
function DueChoices({
  value,
  onChange,
  label,
}: {
  value: DueFilter | undefined
  onChange: (due: DueFilter) => void
  /** Shown above the choices (the phone sheet); otherwise the popover names them. */
  label?: string
}) {
  const intl = useIntl()
  return (
    <RadioField<DueFilter>
      {...(label ? { label } : { 'aria-label': intl.formatMessage(km.filterDue) })}
      value={value ?? null}
      onValueChange={onChange}
      options={(['overdue', 'soon', 'later', 'none'] as const).map((due) => ({
        value: due,
        label: intl.formatMessage(DUE_LABEL[due]),
      }))}
    />
  )
}

/**
 * Phones: "Filters" (with how many are on) opens a bottom sheet with Memo type and Due. Each choice applies at once, so
 * "Show {n} tasks" counts what the list now finds, and closes the sheet; "Clear filters" clears both (not the words).
 */
function PhoneFilters({
  queue,
  memoTypes,
  total,
  onChange,
  count,
}: Omit<TaskFiltersProps, 'onWords'> & { count: number }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true)
        }}
      >
        <SlidersHorizontal aria-hidden="true" />
        {count > 0 ? intl.formatMessage(kmv.filtersCount, { count }) : intl.formatMessage(km.filters)}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={intl.formatMessage(km.filters)}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                onChange({ types: [], due: undefined })
              }}
            >
              {intl.formatMessage(km.clearFilters)}
            </Button>
            <Button
              onClick={() => {
                setOpen(false)
              }}
            >
              {total === undefined ? intl.formatMessage(km.showTasks) : intl.formatMessage(kmv.show, { count: total })}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{intl.formatMessage(km.filterType)}</span>
            <TypeChoices
              chosen={queue.types}
              memoTypes={memoTypes}
              onChange={(types) => {
                onChange({ types })
              }}
            />
          </div>
          <DueChoices
            label={intl.formatMessage(km.filterDue)}
            value={queue.due}
            onChange={(due) => {
              onChange({ due })
            }}
          />
        </div>
      </Dialog>
    </>
  )
}
