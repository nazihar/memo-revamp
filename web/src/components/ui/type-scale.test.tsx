import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageHeader } from '@/components/page/PageHeader'
import { cn } from '@/lib/utils'
import { Count } from './count'
import { Initials, initialsOf } from './initials'

// The type scale (owner feedback 2026-12-19, index.css): every text size is a named step, every page title is
// PageTitle, a count is a Count and a person's initials are Initials.
const sources = import.meta.glob<string>(
  ['/src/**/*.tsx', '/src/**/*.ts', '!/src/**/*.test.tsx', '!/src/**/*.test.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)

function offending(pattern: RegExp, allowed: string[] = []): string[] {
  return Object.entries(sources)
    .filter(([path]) => !allowed.some((a) => path.endsWith(a)))
    .flatMap(([path, source]) => [...source.matchAll(pattern)].map((m) => `${path}: ${m[0]}`))
}

describe('the type scale', () => {
  it('has no text size set by hand, and none off the scale', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(offending(/(?<![\w-])text-\[(?:\d|calc|clamp|var)[^\]]*\]/g)).toEqual([])
    expect(offending(/(?<![\w-])text-(?:xl|3xl|4xl|5xl)(?![\w-])/g)).toEqual([])
  })

  it('draws every page title with PageTitle', () => {
    // The bars of the full-window editors and of the memo reader name the document: a toolbar, not a page header.
    expect(
      offending(/<h1\b/g, [
        '/components/page/PageHeader.tsx',
        '/components/page/EditorFrame.tsx',
        '/memo/reader/MemoReader.tsx',
      ]),
    ).toEqual([])
  })

  it('keeps a named size beside a text colour', () => {
    expect(cn('text-sm text-muted-foreground', 'text-meta')).toBe('text-muted-foreground text-meta')
    expect(cn('text-title', 'text-status-danger-fg')).toBe('text-title text-status-danger-fg')
    expect(cn('text-base', 'text-figure')).toBe('text-figure')
  })

  it('gives the page title 22 px through PageHeader', () => {
    render(<PageHeader title="Committees" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Committees' })).toHaveClass('text-title', 'font-semibold')
  })
})

describe('Count and Initials', () => {
  it('a count is one 20 px pill with 12 px figures', () => {
    render(<Count aria-hidden="true">8</Count>)
    const count = screen.getByText('8')
    expect(count).toHaveAttribute('data-slot', 'count')
    expect(count).toHaveClass('h-5', 'min-w-5', 'text-xs', 'tabular-nums')
  })

  it('initials are hidden from screen readers, 24 px by default and 32 px for md', () => {
    render(
      <>
        <Initials name="Farhana Rahman" />
        <Initials name="Nadia binte Karim" size="md" />
      </>,
    )
    expect(screen.getByText('FR')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('FR')).toHaveClass('size-6', 'text-xs')
    expect(screen.getByText('NK')).toHaveClass('size-8', 'text-xs')
    expect(initialsOf('سارة أحمد')).toBe('سأ')
  })
})
