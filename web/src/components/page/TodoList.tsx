import { Link, type LinkProps } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { SECTION_BOX, SECTION_ROW } from './PageSection'

/** One thing to do: what to do ("Approve"), on what, and by when. */
export interface Todo {
  key: string
  /** The verb: "Approve", "Publish the agenda", "Give to someone else". */
  action: string
  /** On what: the link's words, bold. */
  title: ReactNode
  /** A smaller line under the title: a remark, who it is for. */
  sub?: ReactNode
  /** By when, or since when: red once overdue, amber when soon, plain words otherwise. */
  when?: { text: string; tone: 'overdue' | 'warn' | 'plain' } | undefined
  /** Where it is done; the whole row opens it. Left out when the reader may not open it. */
  link?: LinkProps | undefined
}

/**
 * "What to do", one line each (feature updates, items 37 and 38: Home and the admin overview's Waiting for you): the
 * verb, the subject as a link that covers the row, and when. The caller gives the lines in order, most urgent first.
 * On phones the verb and the date share the first line, and the subject has the second to itself.
 */
export function TodoList({ items, labelledBy, id }: { items: Todo[]; labelledBy: string; id?: string }) {
  return (
    <ul id={id} aria-labelledby={labelledBy} className={SECTION_BOX}>
      {items.map((item) => (
        <Row key={item.key} item={item} />
      ))}
    </ul>
  )
}

function Row({ item }: { item: Todo }) {
  return (
    <li
      className={cn(
        SECTION_ROW,
        'relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5',
        'sm:min-h-12 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]',
        item.link && 'hover:bg-accent',
      )}
    >
      <span className="text-meta text-muted-foreground">{item.action}</span>
      <span className="flex min-w-0 flex-col gap-0.5 max-sm:col-span-2 max-sm:row-start-2">
        {item.link ? (
          <Link
            {...item.link}
            // The link's own box is the row (its `::after`), so a tap anywhere on the row opens it.
            className="text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring sm:truncate"
          >
            {/* The title keeps its own direction and the link the page's: a Latin title stays on its side in Arabic. */}
            <bdi>{item.title}</bdi>
          </Link>
        ) : (
          <span className="text-sm font-medium">
            <bdi>{item.title}</bdi>
          </span>
        )}
        {item.sub ? <span className="line-clamp-2 text-xs text-muted-foreground">{item.sub}</span> : null}
      </span>
      {item.when ? (
        <span className="flex justify-self-end max-sm:col-start-2 max-sm:row-start-1">
          {item.when.tone === 'plain' ? (
            <span className="text-xs text-muted-foreground">{item.when.text}</span>
          ) : (
            <Badge tone={item.when.tone} className="whitespace-nowrap">
              {item.when.text}
            </Badge>
          )}
        </span>
      ) : null}
    </li>
  )
}
