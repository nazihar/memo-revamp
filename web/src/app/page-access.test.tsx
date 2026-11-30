import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { renderRoute } from '@/test/render'
import { navigation, type Viewer } from './navigation'
import { guardedEntry, mayOpen } from './page-access'

const viewer = (permissions: string[]): Viewer => ({ signedIn: true, permissions })

describe('which pages the shell refuses', () => {
  it('an administration page needs its entry’s audience; its deeper pages too', () => {
    const auditor = viewer(['audit.read'])
    expect(mayOpen(auditor, '/admin')).toBe(true)
    expect(mayOpen(auditor, '/admin/audit')).toBe(true)
    expect(mayOpen(auditor, '/admin/memo-numbering')).toBe(true)
    expect(mayOpen(auditor, '/admin/users')).toBe(false)
    expect(mayOpen(auditor, '/admin/users/01900000-0000-7000-8000-0000000000aa')).toBe(false)
    expect(mayOpen(auditor, '/admin/workflows/credit-proposal')).toBe(false)
    expect(mayOpen(viewer([]), '/admin')).toBe(false)
  })

  it('the longest address wins, so a page under Workflow is its own entry’s', () => {
    expect(guardedEntry('/admin/workflow/doa')?.id).toBe('doa')
    expect(guardedEntry('/admin/workflows/x')?.id).toBe('workflows')
    expect(guardedEntry('/admin/users/')?.id).toBe('users')
    expect(guardedEntry('/admin')?.id).toBe('admin')
  })

  it('Work pages are left to their own refusals', () => {
    const nobody = viewer([])
    for (const path of [
      '/',
      '/inbox',
      '/dashboards/approvals',
      '/declarations',
      '/decisions',
      '/analytics/committees',
    ]) {
      expect(guardedEntry(path)).toBeUndefined()
      expect(mayOpen(nobody, path)).toBe(true)
    }
  })

  it('whoever may see an administration entry may open its page', () => {
    for (const item of navigation.filter((i) => i.group === 'administration')) {
      const audience = item.audience
      const permissions =
        typeof audience === 'string'
          ? []
          : 'permission' in audience
            ? [audience.permission]
            : 'anyOf' in audience
              ? [audience.anyOf[0] ?? '']
              : [audience.seatOrAnyOf[0] ?? '']
      expect(mayOpen(viewer(permissions), item.to), item.id).toBe(true)
    }
  })
})

describe('the no-access guard', () => {
  const usersRequests = () => {
    const calls: string[] = []
    server.use(
      http.get(`${API_ORIGIN}/api/v1/admin/users`, ({ request }) => {
        calls.push(request.url)
        return HttpResponse.json({ status: 500, title: 'Unavailable' }, { status: 500 })
      }),
    )
    return calls
  }

  it('without identity.users.manage, /admin/users says so and the users list is not requested', async () => {
    server.use(sessionHandler(signedInSession()), accessHandler(['audit.read']))
    const calls = usersRequests()
    renderRoute('/admin/users')
    // The admin route's code loads first, which takes a while on a cold run.
    const title = await screen.findByText('You do not have access to this page.', {}, { timeout: 15_000 })
    expect(title.tagName).toBe('H1')
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toBeInTheDocument()
    // Give the page every chance to ask.
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(calls).toEqual([])
  })

  it('with it, the page opens and asks for its list', async () => {
    server.use(sessionHandler(signedInSession(true)), accessHandler(['identity.users.manage']))
    const calls = usersRequests()
    renderRoute('/admin/users')
    await screen.findByRole('heading', { level: 1, name: 'Users' }, { timeout: 15_000 })
    await expect.poll(() => calls.length).toBeGreaterThan(0)
    expect(screen.queryByText('You do not have access to this page.')).not.toBeInTheDocument()
  })
})
