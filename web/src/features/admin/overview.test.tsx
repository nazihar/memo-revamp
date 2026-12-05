import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { AdminTaskPage, MailLogPage, MemoType, UserCountsResponse } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const tasks = (blocked: number): AdminTaskPage => ({ items: [], total: blocked + 3, blocked, overdue: 1 })
const mail = (failed: number): MailLogPage => ({ entries: [], total: failed })
const counts = (locked: number): UserCountsResponse => ({ invited: 1, active: 12, locked, deactivated: 0 })
const creditProposal = {
  id: 't1',
  name: 'Credit proposal',
  code: 'CRP',
  active: true,
  publishedVersion: 4,
  version: 4,
  pending: { number: 5, state: 'IN_REVIEW', submittedBy: { id: 'u-shirin', name: 'Shirin Akter' } },
} as unknown as MemoType

function handlers(options: { blocked: number; failed: number; locked: number; types: MemoType[] }) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler([
      'workflow.tasks.reassign',
      'notification.settings.manage',
      'identity.users.manage',
      'memo.types.approve',
      'tenant.settings.manage',
      'audit.read',
    ]),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/tasks`, () =>
      HttpResponse.json<AdminTaskPage>(tasks(options.blocked)),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/mail-log`, ({ request }) => {
      // Only the failed ones are counted.
      expect(new URL(request.url).searchParams.get('status')).toBe('FAILED')
      return HttpResponse.json<MailLogPage>(mail(options.failed))
    }),
    http.get(`${API_ORIGIN}/api/v1/admin/users/counts`, () =>
      HttpResponse.json<UserCountsResponse>(counts(options.locked)),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-types`, () => HttpResponse.json<MemoType[]>(options.types)),
  ]
}

describe('administration overview', () => {
  it('shows only the areas the viewer may use, grouped by section, Audit under Records (D1)', async () => {
    server.use(sessionHandler(signedInSession(true)), accessHandler(['tenant.settings.manage', 'audit.read']))
    const { container } = renderRoute('/admin')

    expect(await screen.findByRole('heading', { level: 1, name: 'Administration' })).toBeInTheDocument()
    const settings = await screen.findByRole('region', { name: 'Organisation-wide settings' })
    expect(within(settings).getByRole('link', { name: /Two-step sign-in, session length/ })).toBeInTheDocument()
    const records = screen.getByRole('region', { name: 'Records' })
    expect(within(records).getByRole('link', { name: /a verifiable export/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Invite people/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'People and access' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('lists what is waiting: tasks to reassign, a version to review, a failed email; each entry gets its chip', async () => {
    server.use(...handlers({ blocked: 2, failed: 1, locked: 0, types: [creditProposal] }))
    const { container } = renderRoute('/admin')

    const waiting = await screen.findByRole('region', { name: 'Waiting for you' })
    expect(await within(waiting).findByRole('link', { name: '2 tasks are waiting for reassignment.' })).toHaveAttribute(
      'href',
      '/admin/workflow/tasks',
    )
    expect(
      await within(waiting).findByRole('link', { name: 'Credit proposal version 5 is waiting for your review.' }),
    ).toHaveAttribute('href', '/admin/memo-types/t1?version=5')
    expect(await within(waiting).findByRole('link', { name: '1 email could not be delivered.' })).toHaveAttribute(
      'href',
      '/admin/email',
    )
    // Nobody is locked out: no line for it.
    expect(within(waiting).queryByText(/locked out/)).not.toBeInTheDocument()
    expect(within(waiting).getAllByRole('listitem')).toHaveLength(3)

    expect(screen.getByRole('link', { name: /^Open tasks 2 waiting Give/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Memo types 1 to review Forms/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Email 1 failed Your/ })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('leaves out a version the viewer submitted (four eyes), and says when nothing is waiting', async () => {
    const own = {
      ...creditProposal,
      pending: { number: 5, state: 'IN_REVIEW', submittedBy: { id: signedInSession().user?.id, name: 'Nadia Karim' } },
    } as unknown as MemoType
    server.use(...handlers({ blocked: 0, failed: 0, locked: 0, types: [own] }))
    renderRoute('/admin')

    const waiting = await screen.findByRole('region', { name: 'Waiting for you' })
    expect(within(waiting).getByText('Nothing is waiting for you.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Memo types Forms/ })).toBeInTheDocument()
  })

  it('counts locked accounts', async () => {
    server.use(...handlers({ blocked: 0, failed: 0, locked: 3, types: [] }))
    renderRoute('/admin')

    const waiting = await screen.findByRole('region', { name: 'Waiting for you' })
    expect(await within(waiting).findByRole('link', { name: '3 people are locked out.' })).toHaveAttribute(
      'href',
      '/admin/users',
    )
    expect(screen.getByRole('link', { name: /^Users 3 locked/ })).toBeInTheDocument()
  })
})
