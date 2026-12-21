import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { ForumTypeVersionResponse } from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { BASE, draft, handlers, inReview, published } from './forum-types.fixtures'

describe('the committee type’s Board book section (Phase 5 E03 T6, board B6)', () => {
  it('sets what members may do and the idle minutes, in words and an example, listed among the changes and saved', async () => {
    const user = userEvent.setup()
    const bodies: { book: unknown }[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number])
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    const { container } = renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Meetings' }))
    const book = screen.getByRole('group', { name: 'Board book' })
    expect(book).toHaveAccessibleDescription(
      'Each member reads their own copy of the book, with their name on every page.',
    )
    const members = within(book).getByRole('group', { name: 'What members may do with their copy' })
    const print = within(members).getByRole('radio', { name: 'Print (the usual)' })
    expect(print).toBeChecked()
    expect(print).toHaveAccessibleDescription(
      'They may also print pages of their current copy, at most 300 at a time. Each print is recorded.',
    )
    expect(
      within(book).getByText(/Members may read their copy and print pages of it; each print is recorded\./),
    ).toBeInTheDocument()
    expect(
      within(book).getByText(
        'A member opens the book at 14:00 and leaves the desk at 14:05: the book closes at 14:20.',
      ),
    ).toBeInTheDocument()
    expect(within(book).getByText('What these settings do, and do not do')).toBeInTheDocument()

    await user.click(within(members).getByRole('radio', { name: 'Read only' }))
    const idle = within(book).getByRole('spinbutton', { name: /Close the book after/ })
    expect(idle).toHaveValue(15)
    expect(idle).toHaveAccessibleDescription(
      'From 5 to 60. The organisation’s “Sign out after inactivity” still applies: whichever is shorter closes the book first.',
    )
    await user.clear(idle)
    await user.type(idle, '10')
    expect(
      within(book).getByText('Members may read their copy in memo only. The book closes after 10 minutes without use.'),
    ).toBeInTheDocument()
    expect(within(book).getByText(/the book closes at 14:15\./)).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // The second administrator reads the two lines among the changes.
    await user.click(screen.getByRole('tab', { name: /Changes/ }))
    expect(screen.getByText('Board book: what members may do with their copy')).toBeInTheDocument()
    expect(screen.getByText('Read only')).toBeInTheDocument()
    expect(screen.getByText('Board book: close the book after')).toBeInTheDocument()
    expect(screen.getByText('10 minutes without use')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(bodies[0]?.book).toEqual({ members: 'READ_ONLY', idleMinutes: 10 })
  }, 30_000)

  it('names the idle minutes out of range under the field and in the list, and keeps the words back', async () => {
    const user = userEvent.setup()
    const bodies: unknown[] = []
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json<ForumTypeVersionResponse>({ ...draft, revision: 6 })
      }),
    )
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Meetings' }))
    const book = screen.getByRole('group', { name: 'Board book' })
    const idle = within(book).getByRole('spinbutton', { name: /Close the book after/ })
    await user.clear(idle)
    await user.type(idle, '61')
    expect(within(book).queryByText('In words')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const alert = await screen.findByText('Fix these before saving:')
    const list = alert.closest('[role="alert"]') ?? alert.parentElement!
    expect(list).toHaveTextContent('Board book, Close the book after: Between 5 and 60.')
    expect(idle).toHaveAccessibleDescription(/Between 5 and 60\./)
    expect(bodies).toEqual([])
  }, 30_000)

  it('shows the server’s refusal of minutes past the organisation’s sign-out under the field', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers([draft, published]),
      http.put(`${BASE}/t1/versions/3`, () =>
        HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            errors: [
              {
                field: 'book/idleMinutes',
                message: 'At most 10 minutes: the organisation signs people out after 10 minutes without use.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    )
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Meetings' }))
    const idle = screen.getByRole('spinbutton', { name: /Close the book after/ })
    await user.clear(idle)
    await user.type(idle, '20')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const alert = await screen.findByText('Fix these before saving:')
    const list = alert.closest('[role="alert"]') ?? alert.parentElement!
    expect(list).toHaveTextContent(
      'Board book, Close the book after: At most 10 minutes: the organisation signs people out after 10 minutes without use.',
    )
    expect(idle).toHaveAttribute('aria-invalid', 'true')
    expect(idle).toHaveAccessibleDescription(/organisation signs people out after 10 minutes/)
  }, 30_000)

  it('only reads for a reviewer, who opens on the changes', async () => {
    const user = userEvent.setup()
    const reviewed = { ...inReview, book: { members: 'PRINT_AND_DOWNLOAD' as const, idleMinutes: 30 } }
    server.use(...handlers([reviewed, published], ['forum.types.approve']))
    renderRoute('/admin/committee-types/t1?version=3', { locale: 'ar' })

    expect(await screen.findByText('كتاب المجلس: ما يمكن للأعضاء فعله بنسختهم')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'الاجتماعات' }))
    const radio = screen.getByRole('radio', { name: 'الطباعة والتنزيل' })
    expect(radio).toBeChecked()
    expect(radio).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('spinbutton', { name: /أغلق الكتاب بعد/ })).toBeDisabled()
  }, 30_000)

  it('loads its words with the committee type pages only', () => {
    expect(partsForPath('/admin/committee-types/t1')).toContain('forumBook')
    expect(partsForPath('/committees/c1')).not.toContain('forumBook')
  })
})
