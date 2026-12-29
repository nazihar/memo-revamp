import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { FigureRow } from './FigureRow'
import { TodoList } from './TodoList'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

describe('the overview pages’ shared parts', () => {
  it('names a figure’s link by its label, figure and line, and leaves one without a link as text', () => {
    render(
      <FigureRow
        label="Your figures"
        figures={[
          { key: 'a', label: 'Waiting for you', value: '16', sub: '2 overdue', tone: 'danger', link: { to: '/inbox' } },
          { key: 'b', label: 'Decisions usually take', value: '3 days' },
        ]}
      />,
    )
    const row = screen.getByRole('list', { name: 'Your figures' })
    expect(within(row).getByRole('link', { name: 'Waiting for you 16 2 overdue' })).toHaveAttribute('href', '/inbox')
    expect(within(row).getAllByRole('link')).toHaveLength(1)
    expect(within(row).getAllByRole('listitem')[1]).toHaveTextContent('Decisions usually take3 days')
  })

  it('lists what to do, on what and when, with no link where the reader may not open it', () => {
    render(
      <>
        <h2 id="w">Waiting for you</h2>
        <TodoList
          labelledBy="w"
          items={[
            {
              key: 'a',
              action: 'Approve',
              title: 'Office lease',
              when: { text: 'Overdue 2 days', tone: 'overdue' },
              link: { to: '/inbox' },
            },
            { key: 'b', action: 'Answer', title: 'Restricted memo', when: { text: 'Yesterday', tone: 'plain' } },
          ]}
        />
      </>,
    )
    const rows = within(screen.getByRole('list', { name: 'Waiting for you' })).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('ApproveOffice leaseOverdue 2 days')
    expect(within(rows[0]!).getByRole('link', { name: 'Office lease' })).toHaveAttribute('href', '/inbox')
    expect(within(rows[0]!).getByText('Overdue 2 days')).toHaveAttribute('data-tone', 'overdue')
    expect(within(rows[1]!).queryByRole('link')).toBeNull()
    expect(within(rows[1]!).getByText('Yesterday')).not.toHaveAttribute('data-tone')
  })
})
